// Photos, PDFs, signatures and mark-ups are Blobs in IndexedDB (never only in memory).
// Some browsers refuse Blobs in IndexedDB (Safari Private Browsing, some in-app browsers, WebKit test builds): the
// put fails with UnknownError / DataCloneError. Then the same file is kept as bytes (ArrayBuffer) + type, and
// blobOf() turns either form back into a Blob. Running out of space (QuotaExceededError) is never retried here.
import { openStore } from './db.js';
import { newId } from '../util/ids.js';

/** True for the errors that mean "this browser can't store a Blob here" (not "the phone is full"). */
export const blobRefused = e => !!e && ['UnknownError', 'DataCloneError', 'NotSupportedError', 'InvalidStateError'].includes(e.name) && !/quota/i.test(e.message || '');
/** The record's file as a Blob, whichever way it was stored. */
export function blobOf(rec) {
  if (!rec) return null;
  if (rec.blob && typeof rec.blob.arrayBuffer === 'function') return rec.blob;
  if (rec.bytes) return new Blob([rec.bytes], { type: rec.type || 'application/octet-stream' });
  return null;
}
/** The record to store for `blob`: as a Blob, or (bytes = true) as an ArrayBuffer. */
export async function storable(rec, blob, bytes) { return bytes ? { ...rec, blob: null, bytes: await blob.arrayBuffer() } : { ...rec, blob }; }

export async function putBlob(blob, { requestId, name = '', kind = '', cat = '', id = '' } = {}) {
  const db = await openStore();
  const meta = { id: id || newId('a'), requestId, name, kind: kind || (/pdf/.test(blob.type) ? 'pdf' : 'image'), cat, type: blob.type, size: blob.size, createdAt: new Date().toISOString() };
  try { await db.put('attachments', await storable(meta, blob, false)); }
  catch (e) { if (!blobRefused(e)) throw e; await db.put('attachments', await storable(meta, blob, true)); }
  return { ...meta, blob };
}
export async function getAttachment(id) { const db = await openStore(); return db.get('attachments', id); }
export async function attachmentsFor(requestId) { const db = await openStore(); return db.getAllFromIndex('attachments', 'requestId', requestId); }

const urls = new Map();
/** Object URL for an attachment (cached per page; revoked by revokeAll on navigation). */
export async function attachmentUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const a = await getAttachment(id), b = blobOf(a); if (!b) return '';
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}
export function revokeAll() { for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); }
