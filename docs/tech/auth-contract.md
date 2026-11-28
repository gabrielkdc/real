# Contrato de identidad y autorización

Identidad por dispositivo, sin email ni contraseña y **sin recuperación de cuenta**: reinstalar la app crea un usuario nuevo.

## 1. Modo de transición

`AUTH_MODE=optional` (inicial): las rutas existentes aceptan llamadas sin credencial, para no romper a los clientes actuales. `AUTH_MODE=required` (corte): se exige todo lo de este documento.

En **ambos** modos:
- Una credencial presente pero inválida responde `401`.
- Los contactos e invitaciones de un usuario con token exigen su token.
- Las rutas nuevas (`/guardian-invites`, `/central/*` salvo login) y `/telegram/setup-webhook` exigen credencial.

## 2. Credenciales

| Quién | Credencial | Cómo se envía |
| :--- | :--- | :--- |
| Dispositivo (protegido o guardián) | `device_token` opaco | `Authorization: Bearer <device_token>` |
| Central | Clave `CENTRAL_API_KEY`, que se cambia por una cookie de 12 h | Cookie `aegis_central` (`HttpOnly`, `Secure`, `SameSite=Strict`) |
| Vista `/live/{token}` | `ephemeral_token` | En la URL; expira 30 min después de cerrar la emergencia |

- El servidor guarda solo el SHA-256 del `device_token`. Se entrega **una única vez**.
- Nunca poner `device_token` en URLs ni logs.
- Con cookie, las peticiones que modifican datos y los WebSockets exigen `Origin` igual a `PUBLIC_BASE_URL` (o en `CORS_ORIGINS`).

### `POST /api/v1/users/register`

Sin `Authorization`: crea un usuario. No enviar `id`; lo asigna el servidor.

```json
{ "alias": "Ana", "role": "PROTECTED" }
```
```json
{ "id": "usr_8f2c…", "alias": "Ana", "role": "PROTECTED", "neighborhood_zone_id": "cuadra_chihuahua_01", "created_at": "…", "device_token": "dev_…" }
```

Con `Authorization`: actualiza alias y rol del propio usuario; `device_token` vuelve como `null`. Enviar el `id` de otro usuario responde `403`. Máximo 30 registros por hora e IP (`429`).

### Central

- `POST /api/v1/central/login` `{ "key": "…" }` → `204` + cookie. `401` si es incorrecta; `429` tras 5 fallos por minuto e IP.
- `GET /api/v1/central/session` → `200 { "expires_at": "…" }` o `401`.
- `POST /api/v1/central/logout` → `204`.

## 3. Contactos e invitaciones

Los contactos entran **solo por invitación aceptada**.

| Ruta | Quién | Notas |
| :--- | :--- | :--- |
| `GET /users/{id}/contacts` | Dueño | Devuelve `id`, `name`, `kind` (`TELEGRAM` \| `GUARDIAN` \| `PHONE`), `created_at`. En modo requerido no expone `chat_id`, teléfono ni ID del guardián |
| `POST /users/{id}/contacts` | Dueño | En modo requerido, solo `name` + `phone`; `telegram_chat_id` y `guardian_user_id` → `422` |
| `DELETE /users/{id}/contacts/{contact_id}` | Dueño | Deja de recibir alertas de inmediato |
| `POST /telegram/invites` | Dueño | `user_id` opcional. `max_uses` por defecto **1** |
| `GET /telegram/invites/{user_id}` | Dueño | |
| `POST /guardian-invites` | Dueño | → `201 { "code": "grd_…", "expires_at": "…" }`. Un uso, 24 h |
| `POST /guardian-invites/accept` | Guardián | `{ "code": "grd_…" }` → `200 { "protected_alias": "Ana" }`. `404` inexistente, `410` usado o vencido, `409` propio |

En Telegram, `/stop` desvincula el chat de todos los usuarios. Máximo 10 contactos activos por usuario (`409`).

## 4. Permisos (modo requerido)

| Acción | Dispositivo dueño | Guardián vinculado | Central |
| :--- | :---: | :---: | :---: |
| `POST /emergencies/trigger` | ✅ (`user_id` opcional) | – | – |
| `POST …/telemetry`, `POST …/audio-chunks` | ✅ | – | – |
| `POST …/resolve` con `is_duress: true` | ✅ | – | – |
| `POST …/resolve` real | ✅ | – | ✅ |
| `POST …/acknowledge` | – | ✅ | ✅ |
| `GET /emergencies/active` | – | ✅ solo las suyas | ✅ todas |
| `GET /emergencies/{id}` | **–** | ✅ | ✅ |
| `GET …/audio-chunks/{seq}` | – | con `ephemeral_token` | cookie o `ephemeral_token` |
| `GET /iot/{zone}` | ✅ | ✅ | ✅ |
| `POST /iot/{zone}/command` | – | ✅ con emergencia abierta en esa zona | ✅ |
| `POST /telegram/setup-webhook` | – | – | ✅ |

El dueño **no** puede leer el detalle: un agresor con el teléfono podría comprobar si la cancelación fue real. `acknowledged_by` se toma de la credencial, no del cuerpo.

Errores: `401` sin credencial o inválida; `403` credencial válida sin permiso; `404` si la emergencia no existe; `410` si el `ephemeral_token` expiró. En modo requerido, `TELEGRAM_DEFAULT_CHAT_ID` se ignora: cada alerta llega solo a los contactos de esa persona. Máximo 5 disparos por minuto y usuario (`429`).

## 5. WebSockets

| Canal | Credencial |
| :--- | :--- |
| `/ws/monitor` | Cookie de la Central en el handshake |
| `/ws/guardian/{user_id}` | Primer mensaje, dentro de 5 s |
| `/ws/live/{token}` | El token de la URL, vigente |

```json
{ "type": "auth", "token": "dev_…" }
```
```json
{ "event": "auth.ok", "data": {} }
```

Hasta recibir `auth.ok` no llega ningún evento. Cierres: `4401` credencial ausente o inválida, `4403` sin permiso, `4410` enlace expirado. **No reintentar** ante `4401`, `4403` ni `4410`. Al reconectar, recuperar el estado con `GET /emergencies/active`.

Cada guardián recibe solo eventos de las personas que lo vincularon; vivir en la misma zona ya no alcanza.

## 6. Retención

30 minutos después de cerrar la emergencia, el `ephemeral_token` responde `410` y se borran los archivos y registros de audio. Los de una emergencia abierta los limita `AUDIO_RETENTION_MINUTES`.

## 7. Límites conocidos

- Sin recuperación de cuenta.
- Una sola clave de Central para todas las zonas.
- Quien tenga el teléfono y el token puede distinguir una cancelación falsa por la respuesta a subidas posteriores.
- La respuesta de `trigger` incluye el `ephemeral_token`; la app no debe guardarlo ni mostrarlo en el teléfono de la persona protegida.
