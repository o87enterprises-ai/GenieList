/* System, Light or Dark: set before the first paint so the page never flashes. */
window.GLTheme = (function () {
  var dark = matchMedia('(prefers-color-scheme: dark)');
  var get = function () { try { return localStorage.getItem('genielist.theme') || 'dark'; } catch (e) { return 'dark'; } };
  function apply() { var t = get(); document.documentElement.dataset.theme = t === 'system' ? (dark.matches ? 'dark' : 'light') : t; }
  apply();
  dark.addEventListener('change', apply);
  var set = function (t) { localStorage.setItem('genielist.theme', t); apply(); return t; };
  return { get: get, set: set, next: function () { return set({ dark: 'light', light: 'system', system: 'dark' }[get()]); } };
})();
