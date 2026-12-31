/* Display controls are also available from the market picker on small screens. */
const displayOption = (key, glyph, title, hint) => html`
  <label class="opt display-option" data-k="${key}">
    <span class="display-icon">${icon(glyph)}</span>
    <span class="display-copy"><b>${title}</b><small>${hint}</small></span>
    <span class="switch"><input type="checkbox" role="switch" data-i="display" data-v="${key}" aria-label="${title}" ${display[key] ? raw('checked') : ''}></span>
  </label>`;
const displayOptions = () => html`<div class="display-options">
  ${displayOption('privacy', 'hide', 'Hide coin names', 'Use private IDs and icons across markets, alerts and result cards.')}
  ${displayOption('april', 'jester', 'April Fools', 'Hide trading mode labels on screen. Trades still use virtual funds.')}
</div>`;
function changeDisplay(k, on, persist = true) {
  if (!Object.hasOwn(displayKeys, k) || display[k] === on) return;
  display[k] = on;
  let stored = true;
  if (persist) try { localStorage.setItem(displayKeys[k], on ? '1' : '0'); } catch { stored = false; }
  // Clear transient labels already on screen, even when another tab changed the switch.
  closeMenu();
  if (sheet && !['market-mode', 'more'].includes(sheet.name)) {
    sheet.under = null;
    closeSheet();
  }
  if (k === 'privacy') {
    closePalette();
    Object.assign(P5, { q: '', hits: null, busy: false, error: null });
    findRun++;
    if (on) {
      // Remove the old search and research previews before they can be reopened.
      paint($('palette-in'), '');
      paint($('rs'), '');
    }
  }
  if (k === 'april') syncMarketLabel();
  slips = [];
  drawToasts();
  setTitle(); redraw(); drawNow();
  if (now.view === 'trade') Chart.draw();
  if (!stored) toast('This setting will reset when you reload', {kind:'warn'});
}
inputs.display = el => changeDisplay(el.dataset.v, el.checked);
addEventListener('storage', e => {
  for (const [k, key] of Object.entries(displayKeys)) {
    if (e.key === key || e.key === null) changeDisplay(k, displayFlag(k), false);
  }
});
const privacyAction = () => ({
  text: display.privacy ? 'Show coin names' : 'Hide coin names',
  icon: display.privacy ? 'eye' : 'hide',
  run: () => changeDisplay('privacy', !display.privacy)
});
