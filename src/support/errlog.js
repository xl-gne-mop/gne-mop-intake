// The last few app errors on this phone, for the problem report (Settings → Something not working?).
// Kept in localStorage so a crash that reloads the app is still in the next report. Only the message and where in
// the app's code it happened: no stack contents, no request data, never sent anywhere by the app.
const KEY = 'mop.errors', MAX = 10;
export const scrub = s => String(s || '')
  .replace(/ya29\.[A-Za-z0-9_\-.]+/g, '[token]')
  .replace(/Bearer\s+\S+/gi, 'Bearer [token]')
  .replace(/(access_token|refresh_token|code)=[^&\s]+/gi, '$1=[hidden]')
  .slice(0, 300);
export function readErrors() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
export function logError(message, where = '') {
  try { const l = readErrors(); l.push({ at: new Date().toISOString(), message: scrub(message), where: scrub(where).slice(0, 120) }); localStorage.setItem(KEY, JSON.stringify(l.slice(-MAX))); } catch { /* storage off */ }
}
export function clearErrors() { try { localStorage.removeItem(KEY); } catch { /* storage off */ } }
const file = u => String(u || '').split('/').slice(-2).join('/');
export function captureErrors(win = window) {
  win.addEventListener('error', e => logError(e.message || 'error', e.filename ? `${file(e.filename)}:${e.lineno || 0}` : ''));
  win.addEventListener('unhandledrejection', e => { const r = e.reason; logError((r && (r.message || r.name)) || String(r), r && r.where ? r.where : 'promise'); });
}
