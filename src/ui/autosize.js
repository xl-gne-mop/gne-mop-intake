// Text boxes grow with what is typed (pilot feedback 12/02/26: long steps and impacts were cut off in 2-line boxes
// and foremen could not see what they had written). Every <textarea> in the app is fitted to its text when it is
// drawn and as it is typed or dictated into, up to 70% of the screen height; past that it scrolls inside.
// Boxes marked data-oneline hold a single value (a name, a number, a short title) that prints in one MOP cell:
// they wrap so the whole value is visible, but Enter and pasted line breaks never put a new line in the value.
// Sizes are set through the CSSOM (element.style), which the CSP allows; no inline style attributes.

const MAX_SHARE = 0.7;

/** Fit one textarea to its content. Keeps the page from jumping while the box is measured. */
export function fit(t) {
  if (!t || t.tagName !== 'TEXTAREA' || !t.isConnected || t.dataset.nofit !== undefined) return;
  const y = window.scrollY;
  t.style.height = 'auto';
  const border = t.offsetHeight - t.clientHeight;
  const want = t.scrollHeight + border, max = Math.max(120, Math.round(window.innerHeight * MAX_SHARE));
  t.style.height = Math.min(want, max) + 'px';
  t.style.overflowY = want > max ? 'auto' : 'hidden';
  if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
}

export function fitAll(root = document) { root.querySelectorAll('textarea').forEach(fit); }

const oneLine = v => v.replace(/\s*[\r\n]+\s*/g, ' ');

export function wireAutosize(root = document.getElementById('app') || document.body) {
  // Capture phase on the document: runs before the app's own input handler saves the value.
  document.addEventListener('input', e => {
    const t = e.target;
    if (!t || t.tagName !== 'TEXTAREA') return;
    if (t.dataset.oneline !== undefined && /[\r\n]/.test(t.value)) {
      const pos = t.selectionStart, before = t.value.length; t.value = oneLine(t.value);
      const p = Math.max(0, pos - (before - t.value.length)); try { t.setSelectionRange(p, p); } catch {}
    }
    fit(t);
  }, true);
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Enter' && t && t.tagName === 'TEXTAREA' && t.dataset.oneline !== undefined) e.preventDefault();
  }, true);
  // Screens are redrawn with innerHTML: fit the boxes each time new ones appear.
  let queued = false;
  const run = () => { queued = false; fitAll(root); };
  new MutationObserver(muts => {
    if (queued) return;
    if (muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.tagName === 'TEXTAREA' || n.querySelector?.('textarea'))))) {
      queued = true; requestAnimationFrame(run);
    }
  }).observe(root, { childList: true, subtree: true });
  // Rotating the phone or the keyboard changing the width re-wraps the text.
  let w = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== w) { w = window.innerWidth; fitAll(root); } });
  fitAll(root);
}
