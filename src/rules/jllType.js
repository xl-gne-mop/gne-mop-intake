// JLL "Project Support Type" (JLL Assists & LOTO page). The values the GNE MOPs and the library use
// (reference/drive-config-copy: LOTO, Crew assist, LOTO and crew assist). The form offers them as a drop-down
// (pilot feedback 12/02/26) and fills the one that matches the answers to "Does this need a LOTO?" and
// "JLL crew assist needed?" until the foreman picks one by hand.
export const JLL_TYPES = ['LOTO', 'Crew assist', 'LOTO and crew assist'];

/** The type that matches the answers, or '' when no JLL request is needed. */
export function jllTypeFor(r) {
  const lo = r.loto?.needed === 'Yes', as = r.sup?.jll === 'Yes';
  return lo && as ? 'LOTO and crew assist' : lo ? 'LOTO' : as ? 'Crew assist' : '';
}

/** Options for the drop-down: the standard three, plus an older value kept as it was (e.g. "Assist" from an import). */
export function jllTypeOptions(cur) {
  const v = String(cur || '').trim();
  return v && !JLL_TYPES.includes(v) ? [...JLL_TYPES, v] : JLL_TYPES;
}

/** After the LOTO or crew-assist answer changes: follow the answers while the type is blank or still the
 *  automatic one (`before` = the suggestion before the change). A type picked by hand is never changed. */
export function followJllType(r, before) {
  const cur = r.sup.jllType || '';
  if (cur && cur !== before) return false;
  const next = jllTypeFor(r);
  if (next === cur) return false;
  r.sup.jllType = next; return true;
}
