/* eslint-disable no-empty, @typescript-eslint/no-unused-vars */
// Runs before first paint so the page never flashes the wrong theme. Saved choice, else the system preference.
(function () {
  var mode = null;
  try {
    var v = localStorage.getItem('ea-theme');
    if (v === 'light' || v === 'dark') mode = v;
  } catch (e) {}
  if (!mode) {
    try {
      mode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (e) {
      mode = 'light';
    }
  }
  document.documentElement.setAttribute('data-theme', mode);
})();
