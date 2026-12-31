/* Device-only presentation settings. Neither portfolio, nor the data sent to
 * a provider, should ever contain an alias or inherit a joke from a backup. */
const displayKeys = { privacy: 'solis-hide-coin-names', april: 'solis-april-fools' };
function displayFlag(k) {
  try { return localStorage.getItem(displayKeys[k]) === '1'; } catch { return false; }
}
const display = { privacy: displayFlag('privacy'), april: displayFlag('april') };
const modeText = (normal, april) => display.april ? april : normal;
const cashError = message => display.april && message === 'Not enough paper cash.' ? 'Not enough cash.' : message;
const coinSeed = x => seedOf(x.mint || x.pool || x.symbol || '?');
const alias = x => '#' + coinSeed(x).toString(36).slice(-5).toUpperCase().padStart(5, '0');
const identityOf = x => DEMO && window.SolisPractice?.identity(x.mint, x.symbol);
function ticker(x) {
  if (!x || (x.all && !x.mint && !x.pool)) return x?.symbol || '';
  if (display.privacy) return alias(x);
  return identityOf(x)?.symbol || x.symbol || '';
}
const coinName = x => display.privacy ? '' : identityOf(x)?.name || x.name || '';
const coinAddress = addr => display.privacy ? 'Hidden' : cut(addr);
// Historical messages also contain the symbol that was displayed at fill time.
// Substitute only that field when rendering. Keep the original event intact.
function logText(event) {
  if (!event.mint && !event.pool) return event.text;
  const text = String(event.text), symbol = event.symbol;
  if (symbol && text.endsWith(' ' + symbol)) return text.slice(0, -symbol.length) + ticker(event);
  if (symbol && text.startsWith(symbol + ' ')) return ticker(event) + text.slice(symbol.length);
  return display.privacy ? 'Activity for ' + alias(event) : text;
}
function exportTrades(trades) {
  return Ledger.csv(!display.privacy ? trades : trades.map(t => ({
    ...t, symbol: alias(t), mint: '', pool: '', note: ''
  })));
}
