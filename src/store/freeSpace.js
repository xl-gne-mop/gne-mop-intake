// "Free up space" (Settings → Backup): delete the photos and PDFs of Closed requests from this phone once every one
// of them is confirmed in Drive. The request itself stays on the phone (board, detail, exports); only Blobs go.
// Rules, all required, per request:
//   - status Closed at stage 9 (a Closed request can't be revised or resumed, so its MOP is never rebuilt here);
//   - nothing for it waits in the outbox;
//   - the sync has written stage 9 to the tracker and to Smartsheet;
//   - only Blobs the sync recorded as uploaded (syncState drive.att / drive.source) are deleted. Anything not
//     recorded in Drive stays on the phone.
import { openStore } from './db.js';

/** [{ id, label, ids: [attachment ids], bytes }] – what could be freed now. Reads only. */
export async function freeable(dbp = openStore()) {
  const db = await dbp, out = [];
  const waiting = new Set((await db.getAll('outbox')).map(op => op.requestId));
  for (const q of await db.getAll('requests')) {
    if (q.status !== 'Closed' || (q.stage || 0) < 9 || waiting.has(q.id)) continue;
    const row = await db.get('syncState', 'req:' + q.id), st = row && row.value;
    if (!st || !st.drive || (st.stagesWritten || {}).tracker < 9 || (st.stagesWritten || {}).smartsheet < 9) continue;
    const srcId = q.meta && q.meta.importSource && q.meta.importSource.id;
    const atts = (await db.getAllFromIndex('attachments', 'requestId', q.id)).filter(a => (st.drive.att || {})[a.id] || (a.id === srcId && st.drive.source));
    if (!atts.length) continue;
    out.push({ id: q.id, label: `${q.project || ''} ${q.mopNo ? 'MOP-' + String(q.mopNo).padStart(3, '0') : ''}`.trim(), ids: atts.map(a => a.id), bytes: atts.reduce((n, a) => n + ((a.blob && a.blob.size) || (a.bytes && a.bytes.byteLength) || a.size || 0), 0) });
  }
  return out;
}

/** Delete those Blobs (checked again inside the transaction's view of the data) and mark each request freed. */
export async function freeUp(dbp = openStore(), now = new Date()) {
  const list = await freeable(dbp), db = await dbp;
  const tx = db.transaction(['attachments', 'requests'], 'readwrite');
  let files = 0, bytes = 0;
  for (const r of list) {
    for (const id of r.ids) { await tx.objectStore('attachments').delete(id); files++; }
    bytes += r.bytes;
    const q = await tx.objectStore('requests').get(r.id);
    if (q) { q.meta = q.meta || {}; q.meta.freed = { at: now.toISOString(), ids: [...new Set([...((q.meta.freed && q.meta.freed.ids) || []), ...r.ids])] }; await tx.objectStore('requests').put(q); }
  }
  await tx.done;
  return { requests: list.length, files, bytes };
}
