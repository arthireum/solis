/* Which device is this? Several signs are read together, because width alone cannot tell a phone from a small window on a
 * computer, and an iPad introduces itself as a Mac. Pure logic, so the tests run this file directly. */
const Device = (() => {
  const SYSTEMS = [['ios', /iPhone|iPod/], ['ipados', /iPad/], ['android', /Android/], ['windows', /Windows/], ['chromeos', /CrOS/], ['mac', /Macintosh|Mac OS X/], ['linux', /Linux|X11/]];
  const NAMES = { ios: 'iPhone', ipados: 'iPad', windows: 'Windows PC', chromeos: 'Chromebook', mac: 'Mac', linux: 'Linux PC' };
  // ua: user agent, mobile: the browser's own answer if it gives one, points: fingers it can track, coarse: whether touch is the main pointer
  function read({ ua = '', mobile = null, points = 0, coarse = false, width = 0, height = 0 } = {}) {
    const side = Math.min(width, height) || Infinity, touch = points > 0 || coarse; let os = SYSTEMS.find(([, sign]) => sign.test(ua))?.[0] || 'other';
    if (os === 'mac' && points > 1) os = side < 500 ? 'ios' : 'ipados';
    const kind = os === 'ios' ? 'phone' : os === 'ipados' ? 'tablet' : os === 'android' ? (mobile || /Mobile/.test(ua) || side < 560 ? 'phone' : 'tablet') : mobile || (coarse && side < 560) ? 'phone' : coarse && touch ? 'tablet' : 'desktop';
    return { kind, os, touch, name: os === 'android' ? 'Android ' + kind : NAMES[os] || (kind === 'desktop' ? 'Computer' : kind[0].toUpperCase() + kind.slice(1)) };
  }
  return { read };
})();
