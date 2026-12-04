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

  // Home page: fetch the hero sky and island for this theme right away (the build writes their names into
  // <meta name="ea-hero">). srcset and sizes are the same as on the <img> tags (HERO_SIZES in hero-island.tsx),
  // so phones get the 1200 px copies and every picture is downloaded once.
  try {
    var meta = document.querySelector('meta[name="ea-hero"]');
    if (meta && location.pathname === '/') {
      var sets = meta.getAttribute('content').split(';');
      for (var i = 0; i < sets.length; i++) {
        var parts = sets[i].split(':');
        if (parts[0] === 'page') {
          var files = parts[1].split(',');
          for (var j = 0; j < files.length; j++) {
            var pl = document.createElement('link');
            if (/\.js$/.test(files[j])) pl.rel = 'modulepreload';
            else {
              pl.rel = 'preload';
              pl.as = 'style';
            }
            pl.href = files[j];
            document.head.appendChild(pl);
          }
          continue;
        }
        if (parts[0] !== mode) continue;
        var u = parts[1].split(',');
        // island first: it is the largest thing on the screen
        var pairs = [
          [u[2], u[3]],
          [u[0], u[1]],
        ];
        for (var k = 0; k < pairs.length; k++) {
          var link = document.createElement('link');
          link.rel = 'preload';
          link.as = 'image';
          link.href = pairs[k][1];
          link.setAttribute('imagesrcset', pairs[k][0] + ' 1200w, ' + pairs[k][1] + ' 2103w');
          link.setAttribute('imagesizes', '(max-width: 767px) 340px, 2103px');
          link.setAttribute('fetchpriority', 'high');
          document.head.appendChild(link);
        }
      }
    }
  } catch (e) {}
})();
