// "Problem report": a short plain-text summary a foreman can text or email to JK when something isn't working.
// What it holds: app build, phone and browser, sign-in / sync state, storage, config versions, every waiting sync
// item with its last error, and the last app errors. What it never holds: tokens, request contents, photos.
import { S, mopLabel } from '../core/state.js';
import { SYNC } from '../sync/status.js';
import { listOutbox } from '../store/outbox.js';
import { storageEstimate } from '../pwa/persist.js';
import { isIOS, isStandalone } from '../pwa/installGate.js';
import { readErrors, scrub } from './errlog.js';

const p2 = n => String(n).padStart(2, '0');
export const stamp = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const h = d.getHours(); return `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${String(d.getFullYear()).slice(2)} ${h % 12 || 12}:${p2(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`; };

async function buildName() {
  try { const k = (await caches.keys()).find(x => x.startsWith('mop-shell-')); return k ? k.slice(10) : 'not installed'; } catch { return 'unknown'; }
}

/** d (tests): { now, outbox, storage, build, errors, nav, win } – the browser values by default. */
export async function buildReport(d = {}) {
  const nav = d.nav || navigator, win = d.win || window;
  const ops = d.outbox || await listOutbox().catch(() => []);
  const est = d.storage !== undefined ? d.storage : await storageEstimate().catch(() => null);
  const errors = d.errors || readErrors();
  const lib = S.libraryFile || {}, tpl = S.tpl || {};
  const L = [];
  L.push('MOP Intake – problem report', `Made: ${stamp((d.now || new Date()).toISOString())}`, '');
  L.push(`Signed in as: ${S.uid || 'not signed in'}${S.canEdit ? ' (editor)' : ''}`);
  L.push(`App build: ${d.build || await buildName()}`);
  L.push(`Phone: ${isIOS(nav) ? 'iPhone/iPad' : /Android/.test(nav.userAgent || '') ? 'Android' : 'other'}${isStandalone(win) ? ', from Home Screen' : ', in the browser'}${nav.onLine === false ? ', OFFLINE' : ''}`);
  L.push(`Browser: ${scrub(nav.userAgent).slice(0, 200)}`);
  if (est && est.quota) L.push(`Storage used: ${Math.round(est.usage / 1048576)} MB of ${Math.round(est.quota / 1048576)} MB (${Math.round(est.usage / est.quota * 100)}%)`);
  L.push(`Sync: ${SYNC.state}${SYNC.message ? ' – ' + scrub(SYNC.message) : ''}`);
  L.push(`Smartsheet: ${SYNC.ssConnected ? 'connected' : 'not connected'}${SYNC.smartsheet ? ' – ' + scrub(SYNC.smartsheet) : ''}`);
  L.push(`Config: library v${lib.libraryVersion || '?'}, MOP template ${tpl.mop ? 'loaded' : 'MISSING'}${S.tplOld ? ' (OUT OF DATE)' : ''}, ${(S.cfg && S.cfg.projects || []).length} projects${S.configMsg ? ' – ' + scrub(S.configMsg) : ''}`);
  L.push(`Requests on this phone: ${Object.keys(S.reqs || {}).length}; open editor choices: ${(S.conflicts || []).length}`);
  L.push('', `Waiting to sync: ${ops.length}`);
  for (const op of ops.slice(0, 25)) {
    const q = (S.reqs || {})[op.requestId], who = op.requestId === 'library' ? 'library' : q ? `${q.project || '?'} ${mopLabel(q)}` : 'deleted request';
    const bits = [op.kind, op.attempts ? `${op.attempts} tries` : 'not tried yet'];
    if (op.needsAction) bits.push(op.needsAction === 'action' ? 'NEEDS YOU' : 'GAVE UP');
    if (op.lastWhere || op.lastStatus) bits.push(`${op.lastWhere || '?'} ${op.lastStatus || ''}`.trim());
    if (op.nextAt) bits.push(`next try ${stamp(op.nextAt)}`);
    L.push(`- ${who}: ${bits.join(', ')}${op.lastError ? `\n    ${scrub(op.lastError)}` : ''}`);
  }
  if (ops.length > 25) L.push(`- …and ${ops.length - 25} more`);
  L.push('', `Recent app errors: ${errors.length || 'none'}`);
  for (const e of errors.slice(-10)) L.push(`- ${stamp(e.at)} ${e.message}${e.where ? ` (${e.where})` : ''}`);
  return L.join('\n');
}
