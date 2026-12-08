/* System, Light or Dark: set before the first paint so the page never flashes. */
window.GLTheme = (function () {
  var dark = matchMedia('(prefers-color-scheme: dark)');
  var get = function () { try { return localStorage.getItem('genielist.theme') || 'system'; } catch (e) { return 'system'; } };
  function apply() { var t = get(); document.documentElement.dataset.theme = t === 'system' ? (dark.matches ? 'dark' : 'light') : t; }
  apply();
  dark.addEventListener('change', apply);
  return { get: get, next: function () { var t = { system: 'light', light: 'dark', dark: 'system' }[get()]; localStorage.setItem('genielist.theme', t); apply(); return t; } };
})();
