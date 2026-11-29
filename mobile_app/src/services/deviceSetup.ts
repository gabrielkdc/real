import type { AppSettings } from '../types/app';

/** Use the existing backend contracts; bot credentials stay on the server. */
export async function prepareDevice(settings: AppSettings): Promise<void> {
  const base = settings.backendUrl.trim().replace(/\/+$/, '');
  const user = encodeURIComponent(settings.userId);
  const existing = await fetch(`${base}/api/v1/users/${user}`);
  if (existing.status === 404) {
    const created = await fetch(`${base}/api/v1/users/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: settings.userId, alias: 'ChromaTap', role: settings.role === 'guardian' ? 'GUARDIAN' : 'PROTECTED' }),
    });
    if (!created.ok) throw new Error(`Registro: HTTP ${created.status}`);
  } else if (!existing.ok) throw new Error(`Dispositivo: HTTP ${existing.status}`);

  const response = await fetch(`${base}/api/v1/users/${user}/contacts`);
  if (!response.ok) throw new Error(`Contactos: HTTP ${response.status}`);
  const contacts = await response.json() as { telegram_chat_id?: string }[];
  for (const contact of settings.contacts) {
    const chat = contact.telegramChatId?.trim();
    if (!chat || contacts.some(item => item.telegram_chat_id === chat)) continue;
    const added = await fetch(`${base}/api/v1/users/${user}/contacts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: contact.name, phone: contact.phone || null, telegram_chat_id: chat }),
    });
    if (!added.ok) throw new Error(`Contacto: HTTP ${added.status}`);
    contacts.push({ telegram_chat_id: chat });
  }
}
