// App start and render (r4:332-335, 775-792 adapted): everything loads from the phone first.
import { R, S, $, esc, render as _render, PENDING_IMG } from '../core/state.js';
import { normReq } from '../core/record.js';
import { vBoard } from './board.js';
import { vEdit } from './screens.js';
import { vDetail } from './detail.js';
import { vLogs } from './logs.js';
import { vSettings } from './settings.js';
import { renderBackup } from './backupBox.js';
import { route, wireEvents } from './events.js';
import { wireAutocomplete } from './autocomplete.js';
import { wireAutosize } from './autosize.js';
import { refreshWaiting, refreshNet } from './header.js';
import { loadSyncInfo, refreshSyncPanel } from './syncPanel.js';
import { wireTabs, warnLowSpace } from './tabs.js';
import { rebuildSigs } from '../approve/signatures.js';
import { initMarkup } from '../attach/markup.js';
import { loadLib } from '../library/local.js';
import { openStore } from '../store/db.js';
import { blobOf } from '../store/attachments.js';
import { listRequests } from '../store/requests.js';
import { getSetting } from '../store/settings.js';
import { getIdentity } from '../auth/identity.js';
import { isEditor } from '../auth/roles.js';
import { idbCache, loadAllConfig } from '../config/loaders.js';
import { cfgFromLists } from '../config/lists.js';
import { tplFromTemplateJson, isTemplateV2 } from '../config/templates.js';
import { libraryEntries } from '../config/library.js';
import { speechShim } from '../dictation/speech.js';
import { loadSuggestions } from '../library/suggest.js';
import { loadPilot, startPilotClock } from '../pilot/log.js';
import { vHelp } from './help.js';
import { vImport, drawWhere } from './importAny.js';
import { showBanner, hideBanner } from './banner.js';
import { createSession } from '../sync/status.js';
import { renderSyncBar, wireSyncBar } from './syncbar.js';
import { createDrain, listConflicts, createRemote } from '../sync/wire.js';
import { askBackgroundSync, onBackgroundSync } from '../pwa/register.js';
import { countOcrReloads } from '../import/anymop/pilot.js';

const C = globalThis.MOP_CONFIG || {};

function render() {
  syncBlobs();
  const v = S.view === 'edit' && !S.reqs[S.draft?.id] ? 'new' : S.view;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  $('#who').textContent = (S.meName || S.uid || '') + (S.canEdit ? ' · editor' : '');
  const note = (S.configMsg ? `<div class="note info">${esc(S.configMsg)}</div>` : '') + (S.note ? `<div class="note">${esc(S.note)}</div>` : '');
  document.body.classList.toggle('big', !!S.pilotOn);
  if (S.pilotOn) showBanner('pilot', 'PILOT – requests sync to the pilot tracker and sheet', null, 'warn'); else hideBanner('pilot');
  $('#app').innerHTML = note + ({ board: vBoard, edit: vEdit, detail: vDetail, logs: vLogs, settings: vSettings, help: vHelp, import: vImport }[S.view] || vBoard)();
  if (S.view === 'import' && S.imp && S.imp.where) drawWhere();
  const bb = $('#backupbox'); if (bb) renderBackup(bb);
}

/** Load the cached Drive config (library, template, lists). getToken comes from sign-in (phase 5). */
export async function applyConfig({ getToken = () => null, fetch = globalThis.fetch } = {}) {
  const r = await loadAllConfig({ ids: C.CONFIG_FILES || {}, getToken, fetch, cache: idbCache(openStore) });
  const folderUrl = C.DRIVE_ROOT_FOLDER_ID ? `https://drive.google.com/drive/folders/${C.DRIVE_ROOT_FOLDER_ID}` : '';
  if (r.lists) S.cfg = cfgFromLists(r.lists.data, { defaultRules: R.DEFAULT_SETTINGS, folderUrl });
  if (r.template) { S.tpl = tplFromTemplateJson(r.template.data); S.tplOld = !isTemplateV2(r.template.data); }
  if (r.library) { S.libraryFile = r.library.data; S.library = libraryEntries(r.library.data); }
  const missing = !r.lists || !r.template || !r.library;
  S.configMsg = missing ? 'Sign in to load the library and MOP template. You can still start requests and take photos.' : [...r.messages, ...(S.tplOld ? ['MOP template out of date – sync to update'] : [])].join(' · ');
  // The header shows the official XL logo file (icons/XL_LOGO_HORIZONTAL_3C_REV.svg); the template's logo stays in the MOP Word file only.
  return r;
}

// Photos and PDFs: only the open request's files are in memory (object URLs for its thumbnails). Reading every
// attachment at start made opening the app slower, and used more memory, with every photo the pilot added.
const blobsLoaded = new Set(); let blobsFor = null, blobsLoading = null;
export async function ensureBlobs(requestId) {
  if (!requestId || blobsLoaded.has(requestId)) return false;
  const db = await openStore(); let n = 0;
  for (const a of await db.getAllFromIndex('attachments', 'requestId', requestId)) { n++;
    const b = blobOf(a); if (!b) continue;
    S.blobs[a.id] = b; S.blobReq[a.id] = requestId; if (!S.blobUrls[a.id]) S.blobUrls[a.id] = URL.createObjectURL(b);
  }
  blobsLoaded.add(requestId); return n > 0;
}
/** Let go of every request's files except `keep` (revokes their object URLs). */
export function releaseBlobs(keep) {
  for (const id of Object.keys(S.blobs)) if (S.blobReq[id] !== keep) { if (S.blobUrls[id]) URL.revokeObjectURL(S.blobUrls[id]); delete S.blobUrls[id]; delete S.blobs[id]; delete S.blobReq[id]; }
  for (const r of [...blobsLoaded]) if (r !== keep) blobsLoaded.delete(r);
}
/** Put the loaded object URLs into the placeholders on screen (fileUrl's tagged GIF), without a redraw. */
function showLoadedBlobs() {
  for (const el of document.querySelectorAll(`#app [src^="${PENDING_IMG}#"], #app [href^="${PENDING_IMG}#"]`)) {
    const attr = el.hasAttribute('src') && el.getAttribute('src').startsWith(PENDING_IMG) ? 'src' : 'href', id = el.getAttribute(attr).split('#')[1];
    if (S.blobUrls[id]) el.setAttribute(attr, S.blobUrls[id]);
  }
}
/** The request whose files the current screen shows, or null. */
const shownRequest = () => S.view === 'edit' ? S.draft && S.draft.id : S.view === 'detail' ? S.id : S.view === 'import' ? S.imp && S.imp.draftId : null;
function syncBlobs() {
  const need = shownRequest() || null;
  if (need !== blobsFor) { releaseBlobs(need); blobsFor = need; }
  if (need && !blobsLoaded.has(need) && blobsLoading !== need) {
    blobsLoading = need;
    ensureBlobs(need).then(got => { blobsLoading = null; if (got && blobsFor === need) showLoadedBlobs(); }).catch(() => { blobsLoading = null; });
  }
}

export async function loadRequests() {
  // A reload (backup restored, another tab): forget the files in memory; the open request's come back on render.
  releaseBlobs(null); blobsFor = null;
  S.reqs = {}; for (const q of await listRequests()) S.reqs[q.id] = normReq(q);
  rebuildSigs();
}

/** Save typing that is still waiting for the 0.9 s save timer (the app is going to the background or closing). */
export function flushDraft() { try { if (S.dirty && S.hooks.saveDraft) S.hooks.saveDraft(); } catch { /* the next save tries again */ } }

export async function startApp() {
  countOcrReloads(); // Import Any MOP pilot (U6): a reload while the scan reader was running
  S.hooks.render = render;
  S.hooks.loadBlob = async id => { const a = await (await openStore()).get('attachments', id); return blobOf(a); };
  S.hooks.reloadData = async () => { await loadRequests(); await loadLib(); };
  // Rebuild 4 re-rendered on every shared-store change (soft()); here every local save does the same.
  // Field saves on the detail screen set S.quiet: they save without a redraw, so a tap that lands at that moment
  // is not lost on a replaced button.
  S.hooks.saved = () => { rebuildSigs(); refreshWaiting(); refreshSyncPanel(); askBackgroundSync(); if (S.view !== 'edit' && !S.quiet) render(); };
  await applyConfig();
  const me = await getIdentity();
  if (me) { S.uid = me.email; S.meName = me.name; S.canEdit = isEditor(me.email, (S.cfg && S.cfg.editors) || []); if (me.name) S.names[me.email] = me.name; }
  S.me = await getSetting('me', {}); S.crew = await getSetting('crew', []);
  await loadPilot(S.cfg && S.cfg.pilotDefault);
  // Web Speech dictation where the browser has it (r5:1066-1070); otherwise the phone keyboard's mic.
  S.dict = speechShim();
  if (S.dict) {
    S.dict.onFinal(({ text }) => { const el = S.dictEl; if (!el || !el.isConnected) return; el.value = el.value ? el.value + text : text.trimStart(); el.dispatchEvent(new Event('input', { bubbles: true })); });
    S.dict.onState(({ state }) => { S.dictState = state; document.querySelectorAll('.mic').forEach(m => m.classList.toggle('live', state !== 'idle' && S.dictEl === m.parentElement.querySelector('textarea'))); });
  }
  await loadSuggestions();
  await loadRequests(); await loadLib(); await loadSyncInfo();
  S.ready = true;
  // Table cells get their column name for the stacked phone layout (r4:136).
  new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }).observe(document.getElementById('app'), { childList: true, subtree: true });
  window.addEventListener('online', refreshNet); window.addEventListener('offline', refreshNet); refreshNet();
  document.getElementById('app').addEventListener('submit', e => e.preventDefault());
  // Sign-in: finish any redirect before the router; resume the saved session after the first render.
  let session;
  const drainNow = createDrain({ getToken: () => session.google.getToken() });
  session = createSession({ hooks: {
    drain: async a => { const r = await drainNow(a); await refreshWaiting(); await refreshSyncPanel(); return r; },
    changed: () => { renderSyncBar(); if (S.view !== 'edit') render(); },
    busy: () => renderSyncBar(),
    loadConfig: getToken => applyConfig({ getToken }),
    persistWarning: show => show ? showBanner('persist', 'This phone may clear saved requests when space is low. Export a backup in Settings.', null, 'warn') : hideBanner('persist')
  } });
  S.session = session; S.conflicts = await listConflicts();
  S.remoteApi = createRemote({ getToken: () => session.google.getToken(), smartsheet: session.smartsheet });
  await session.handleRedirects();
  wireSyncBar(session); wireEvents(); wireAutocomplete(document.getElementById('app')); wireAutosize(document.getElementById('app')); initMarkup(); startPilotClock(); await refreshWaiting(); route(); renderSyncBar();
  session.resume();
  wireTabs({ render }); warnLowSpace();
  // Sync triggers: back online, back to the app. Background Sync is only a bonus where the browser has it.
  window.addEventListener('online', () => session.syncNow());
  onBackgroundSync(() => session.syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') session.syncNow(); else flushDraft(); });
  window.addEventListener('pagehide', flushDraft);
  // iOS restores a Home Screen app from its back-forward cache without a new load: sync then too.
  window.addEventListener('pageshow', e => { if (e.persisted) session.syncNow(); });
}
export { render, _render };
