// Checks for values on the Import Any MOP review screen (pilot feedback 12/02/26: the import let foremen type
// free text where the form has a pick list, so values the MOP, tracker and rules don't know got into drafts).
// Every value that leaves the review screen, whether "Use" (the file's value) or "Fix" (typed or picked), goes
// through validateValue first. Pick-list fields must be one of the form's choices; a near spelling ("high",
// "new scope") is put right to the form's value. The same minimums as the form apply (sri.js validate).
// Pure module: the pick lists come in as `lists` so it runs in unit tests without the app.

export const ENERGY = ['Electrical', 'Piping / valve'];
export const KINDS = ['Planned', 'Potential'];

/** Pick-list choices per field id, as [value, label] pairs. lists = { origins, disciplines }. */
export function choicesFor(id, lists = {}) {
  switch (id) {
    case 'origin': return (lists.origins || []).map(x => [x, x]);
    case 'discipline': return (lists.disciplines || []).map(x => [x, x]);
    case 'priority': return [['H', 'High'], ['M', 'Medium'], ['L', 'Low']];
    case 'inService': return [['In Service', 'In Service'], ['Out of Service', 'Out of Service']];
    default: return null;
  }
}

const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The form's value for `v`, or '' when it isn't one of the choices. Exact value or label first (any case or
 *  punctuation), then a single choice that starts with it or that it starts with. Never guesses between two. */
export function snapChoice(v, choices) {
  const n = norm(v); if (!n || !choices) return '';
  const hit = choices.find(([val, lab]) => norm(val) === n || norm(lab) === n); if (hit) return hit[0];
  const near = choices.filter(([val, lab]) => [val, lab].some(x => { const m = norm(x); return m.length > 1 && (m.startsWith(n) || n.startsWith(m)); }));
  return near.length === 1 ? near[0][0] : '';
}

export const snapEnergy = t => /pip|valve|water|gas|steam|air|drain/i.test(t || '') ? 'Piping / valve' : /elec|panel|circuit|breaker|volt/i.test(t || '') ? 'Electrical' : '';

const DUR = /^([\d.]+)\s*(m(?:in(?:ute)?s?)?|h(?:ou)?rs?|hours?|d(?:ays?)?|w(?:ee)?ks?|weeks?)?$/i;
/** "4 hours", "30 min", "2 days" -> { val, unit } in the form's units (minutes become hours), or null. */
export function parseDuration(v) {
  if (v && typeof v === 'object' && +v.val > 0 && ['hours', 'days', 'weeks'].includes(v.unit)) return { val: +v.val, unit: v.unit };
  const m = DUR.exec(String(v || '').trim()); if (!m || !(+m[1] > 0)) return null;
  const u = (m[2] || 'h').toLowerCase();
  if (u.startsWith('m')) return { val: Math.round((+m[1] / 60) * 100) / 100, unit: 'hours' };
  return { val: +m[1], unit: u.startsWith('d') ? 'days' : u.startsWith('w') ? 'weeks' : 'hours' };
}

const isDateTime = v => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(v || '')); if (!m) return false; const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] && +(m[4] || 0) < 24 && +(m[5] || 0) < 60; };
const s = v => String(v == null ? '' : v).trim();

/**
 * Check one review value. Returns { ok: true, value, normalized? } with the value put in the form's terms, or
 * { ok: false, msg } in plain words for the foreman. type is the field's type from fields.js.
 */
export function validateValue(id, type, value, lists = {}, normalized) {
  const bad = msg => ({ ok: false, msg });
  const ch = choicesFor(id, lists);
  if (ch) { const v = snapChoice(Array.isArray(value) ? value[0] : value, ch); return v ? { ok: true, value: v } : bad('Pick one from the list.'); }
  if (id === 'duration') { const d = parseDuration(normalized || value); return d ? { ok: true, value: `${d.val} ${d.unit}`, normalized: d } : bad('Enter how long, like 4 hours or 2 days.'); }
  if (id === 'start') { const v = s(value).slice(0, 16); return isDateTime(v) ? { ok: true, value: v } : bad('Pick the date and time.'); }
  if (id === 'req.phone') return /\d{3}\D*\d{3}\D*\d{4}/.test(s(value)) ? { ok: true, value: s(value) } : bad('Enter a 10-digit phone number.');
  if (id === 'title') return s(value).length >= 8 ? { ok: true, value: s(value).replace(/\s*[\r\n]+\s*/g, ' ') } : bad('The title needs at least 8 characters.');
  if (type === 'yesno') return ['Yes', 'No'].includes(value) ? { ok: true, value } : bad('Tap Yes or No.');
  if (type === 'points') {
    const pts = (value || []).filter(p => p && (s(p.equip) || s(p.point) || s(p.affected)));
    if (!pts.length) return bad('Add at least one isolation point.');
    const out = [];
    for (const [i, p] of pts.entries()) {
      const type = ENERGY.includes(p.type) ? p.type : snapEnergy(p.type);
      if (!s(p.equip)) return bad(`Point ${i + 1}: enter the panel or equipment.`);
      if (!s(p.point)) return bad(`Point ${i + 1}: enter the circuit(s) or valve(s).`);
      if (!type) return bad(`Point ${i + 1}: pick Electrical or Piping / valve.`);
      out.push({ ...p, type, equip: s(p.equip), point: s(p.point), affected: s(p.affected) });
    }
    return { ok: true, value: out };
  }
  if (type === 'steps') {
    const st = (value || []).filter(x => x && s(x.desc)); if (!st.length) return bad('Add at least one step.');
    return { ok: true, value: st.map(x => ({ ...x, desc: s(x.desc), dur: s(x.dur) })) };
  }
  if (type === 'impacts') {
    const im = (value || []).filter(x => x && (s(x.impact) || s(x.mitigation))); if (!im.length) return bad('Add at least one impact.');
    for (const [i, x] of im.entries()) { if (!s(x.impact)) return bad(`Impact ${i + 1}: describe the impact.`); if (!KINDS.includes(x.kind)) return bad(`Impact ${i + 1}: pick Planned or Potential.`); }
    return { ok: true, value: im.map(x => ({ kind: x.kind, impact: s(x.impact), mitigation: s(x.mitigation) })) };
  }
  if (type === 'people') {
    const pp = (value || []).filter(x => x && (s(x.name) || s(x.title) || s(x.company))); if (!pp.length) return bad('Add at least one person.');
    for (const [i, x] of pp.entries()) if (!s(x.name)) return bad(`Person ${i + 1}: enter the name.`);
    return { ok: true, value: pp.map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, s(v)]))) };
  }
  if (type === 'list') { const L = (Array.isArray(value) ? value : String(value || '').split(/\r?\n/)).map(s).filter(Boolean); return L.length ? { ok: true, value: L } : bad('Type at least one line, or tap Skip.'); }
  if (type === 'system' || id === 'loto.energy') return { ok: true, value }; // set per point in the LOTO points card
  const v = s(value); return v ? { ok: true, value: v } : bad('Type a value, or tap Skip.');
}

/**
 * Last check on the record an import produces (any path: cards, the GNE-template fast path, a resumed draft).
 * Pick-list fields that aren't one of the form's choices are put right when one choice clearly matches, otherwise
 * emptied so the form asks for them (an unknown value would show as a blank drop-down yet pass "is it filled in").
 * Point energy types are put right the same way. Returns the labels of what was emptied, for one plain message.
 */
export function sanitizeImported(rec, lists = {}) {
  const cleared = [], LABEL = { origin: 'Why is this happening', discipline: 'Discipline', priority: 'Priority', inService: 'In service or out of service' };
  for (const id of Object.keys(LABEL)) {
    const v = rec[id]; if (v == null || v === '') continue;
    const snap = snapChoice(v, choicesFor(id, lists));
    if (snap !== v) { rec[id] = snap; if (!snap) cleared.push(LABEL[id]); }
  }
  ((rec.loto && rec.loto.points) || []).forEach((p, i) => {
    if (!p || ENERGY.includes(p.type)) return;
    const t = snapEnergy(p.type); p.type = t; if (!t && rec.loto.needed === 'Yes') cleared.push(`Isolation point ${i + 1}: Electrical or Piping / valve`);
  });
  return cleared;
}
