# Despliegue público en DigitalOcean

Un único droplet Ubuntu con Docker Compose: **Caddy** (TLS automático) enruta `/api/*` y `/ws/*` a `backend:8000` y el resto a `web_dashboard:3000`. Solo Caddy (y el broker MQTT opcional) publican puertos.

## Camino rápido

1. Provisiona el droplet (sección 1) y apunta un dominio a su IP (sección 2).
2. Crea `.env` (sección 3).
3. `docker compose up -d --build`
4. Verifica desde datos móviles (sección 6).

## 1. Provisionar Ubuntu

```bash
# Docker desde el repositorio apt oficial
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Los comandos `docker` de esta guía se ejecutan como `root` (usuario por defecto del droplet); con otro usuario, antepón `sudo`.


- Si `apt-get update` falla con 404 para tu release, Docker aún no publica esa versión: sustituye `$VERSION_CODENAME` por el codename LTS anterior (p. ej. `noble`).
- Firewall local: `sudo ufw allow 22,80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable` (pide confirmación). Si SSH usa otro puerto, permítelo **antes** de `enable`.
- **Los puertos publicados por Docker saltan `ufw`.** Para restringir de verdad usa el *Cloud Firewall* de DigitalOcean (entrada: 22, 80, 443 y, solo con `iot`, 1883).
- Droplet de 1-2 GB: crea swap para el build de Next.js.

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. Dominio

Let's Encrypt necesita un nombre, no una IP.

| Opción | `DOMAIN` | Nota |
|--------|----------|------|
| Dominio propio | `aegis.example.com` | Registro A hacia la IP del droplet. |
| DuckDNS | `miapp.duckdns.org` | Gratis; apúntalo a la IP. |
| nip.io | `203-0-113-10.nip.io` | IP con guiones; sin registro. Comparte el límite de emisión de Let's Encrypt con todos los usuarios de nip.io: puede fallar. |

## 3. Configuración

```bash
git clone <repo> && cd <repo>/deploy
cp .env.example .env && chmod 600 .env
openssl rand -hex 32   # genera uno para JWT_SECRET y otro para TELEGRAM_WEBHOOK_SECRET
```

`DOMAIN`, `JWT_SECRET` y `TELEGRAM_WEBHOOK_SECRET` son obligatorios: Compose se niega a arrancar sin ellos. `.env` está en `.gitignore`; no lo subas.

## 4. Despliegue

```bash
docker compose up -d --build     # primer despliegue
git pull --ff-only && docker compose up -d --build && docker compose restart caddy   # redespliegue
```

- **Nunca uses `docker compose down -v`**: borra la base SQLite y los certificados.
- `git pull` reemplaza el inodo del `Caddyfile` montado: usa `restart`, porque `caddy reload` leería el archivo viejo. Si cambia `mosquitto.conf` o `mosquitto.acl`: `docker compose restart mosquitto`.
- Servicios opcionales vía `COMPOSE_PROFILES` en `.env` (por defecto vacío: solo `caddy`, `backend` y `audio_janitor`):

| Perfil | Servicio | Cuándo |
|--------|----------|--------|
| `web` | `web_dashboard` | Cuando exista `../web_dashboard`. Ej.: `COMPOSE_PROFILES=web` |
| `iot` | `mosquitto` | Hardware ESP32. Exige `MQTT_DEVICE_PASSWORD`. Ej.: `COMPOSE_PROFILES=web,iot` |

## 5. Contrato de las imágenes

**Backend** (`../backend/Dockerfile`)
- Escucha en `0.0.0.0:8000`, con `GET /api/v1/health`; la imagen incluye `python` (el healthcheck usa `urllib`, no `curl`).
- Arranca `uvicorn` por CLI (así lee `WEB_CONCURRENCY=1`, `UVICORN_ACCESS_LOG=false` y `UVICORN_LOG_LEVEL=warning`). **Un solo worker**: el hub WebSocket vive en memoria y SQLite admite un solo escritor a la vez.
- No registra tokens: `httpx`/`httpcore` quedan en WARNING (su INFO incluye la URL de Telegram con el token del bot) y los logs del backend omiten el texto de las excepciones. `UVICORN_LOG_LEVEL=warning` evita que `uvicorn.error` registre `/ws/live/{token}` en INFO (`UVICORN_ACCESS_LOG` no lo cubre).
- Datos en `/data` (`aegis.db`) y `/tmp/audio_chunks`. Si la imagen corre sin root, debe crear ambos directorios y hacer `chown` al usuario en el Dockerfile (los volúmenes nuevos heredan ese dueño).
- Variables recibidas: `PUBLIC_BASE_URL` (= `https://$DOMAIN`), `JWT_SECRET`, `TELEGRAM_*`, `TWILIO_*`, `MQTT_BROKER_HOST/PORT`, `AUDIO_RETENTION_MINUTES`.

**Web** (`../web_dashboard/Dockerfile`)
- Escucha en `0.0.0.0:3000`. Con Next.js standalone se requiere `HOSTNAME=0.0.0.0` (ya lo fija Compose).
- El navegador debe usar rutas relativas del mismo origen (`/api/...`, `wss` a `/ws/...`), no URLs absolutas.

## 6. Verificación (desde el móvil con datos, no WiFi)

- `https://<DOMAIN>/api/v1/health` responde `200`.
- WebSocket: `wscat -c wss://<DOMAIN>/ws/monitor` conecta (`/ws/monitor` lo entrega el issue #3).
- `https://<DOMAIN>/` carga el panel (con perfil `web`).

## 7. Operación

**Backup SQLite** (copia consistente en caliente):

```bash
docker compose exec backend python -c "import sqlite3; s=sqlite3.connect('/data/aegis.db'); d=sqlite3.connect('/data/backup.db'); s.backup(d)"
docker compose cp backend:/data/backup.db ./backup.db
docker compose exec backend rm /data/backup.db
chmod 600 backup.db
```

**Limpieza de audio:** el backend borra los bloques al expirar la emergencia; `audio_janitor` es solo una red de seguridad (cada hora borra lo anterior a `AUDIO_RETENTION_MINUTES`, 1440 por defecto).

**Logs:** Caddy no registra accesos, y sus logs de error omiten la URI y las cabeceras, porque las URLs llevan tokens efímeros (`/live/{token}`, `?token=`).

## 8. Problemas frecuentes

| Síntoma | Causa probable |
|---------|----------------|
| `required variable DOMAIN is missing` | Falta `DOMAIN` o `JWT_SECRET` en `.env`. |
| Certificado no emitido | DNS aún sin propagar, puertos 80/443 cerrados en el Cloud Firewall, o límite de Let's Encrypt (nip.io). Mira `docker compose logs caddy`. |
| `502` en `/` | `web_dashboard` no está activo: añade el perfil `web`. |
| `502` en `/api` | Backend caído o sin `python`/health: `docker compose ps`, `docker compose logs backend`. |
| `mosquitto` reinicia en bucle | `MQTT_DEVICE_PASSWORD` vacío con el perfil `iot` activo. |
| Build de Next.js muere (OOM) | Falta swap (sección 1). |

## MQTT

El puerto público `1883` (listener autenticado interno `1884`) es **texto plano**: solo para la demo. El dispositivo tiene permiso de solo lectura sobre `aegis/zone/+/alarm`. El listener anónimo `1883` solo es accesible dentro de la red de Compose (backend).
