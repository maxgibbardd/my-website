/*
 * theme.js: light and dark mode for every public page.
 *
 * Load it in <head> (not deferred) so the page paints in the right theme from
 * the first frame. It sets data-theme="dark" or "light" on <html>, adds a small
 * sun/moon button to the masthead's links, and remembers the choice for the next
 * page and the next visit. Dark is the default.
 *
 * Pages style their light mode with :root[data-theme="light"]. Anything drawn in
 * script (the homepage tree) listens for the "themechange" event on document.
 */
(function () {
  'use strict';

  var KEY = 'theme';
  var root = document.documentElement;
  var theme = 'dark';
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch (e) {}
  root.setAttribute('data-theme', theme);

  var BAR = { dark: '#1b140f', light: '#f5efe4' };

  var SUN = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M20 14.6A8 8 0 0 1 9.4 4a8 8 0 1 0 10.6 10.6Z"/></svg>';

  function current() {
    return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function paintBar() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', BAR[current()]);
  }

  function build() {
    var nav = document.querySelector('.elsewhere');
    paintBar();
    if (!nav || nav.querySelector('.theme-toggle')) return;

    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'theme-toggle';

    function sync() {
      var dark = current() === 'dark';
      b.innerHTML = dark ? SUN : MOON;
      b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b.title = dark ? 'Light mode' : 'Dark mode';
    }

    b.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      // A brief cross-fade between themes, then back to normal transitions.
      root.classList.add('theme-fade');
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) {}
      sync();
      paintBar();
      document.dispatchEvent(new CustomEvent('themechange', { detail: next }));
      setTimeout(function () { root.classList.remove('theme-fade'); }, 450);
    });

    sync();
    nav.appendChild(b);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
