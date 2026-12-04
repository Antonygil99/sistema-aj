import 'server-only';

export function whatsappEnabled() {
  return process.env.WHATSAPP_ENABLED === 'true';
}

export function pausedWhatsAppResponse() {
  if (whatsappEnabled()) return null;
  return Response.json({ error: 'WA_PAUSED' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
}
