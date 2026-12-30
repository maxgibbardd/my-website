/*
 * arrive.js: a page shows itself first, then does its heavy work.
 *
 * Between two pages the browser holds the old one still until the new one's
 * first frame. Drawing the globe or building the shelf before that frame is
 * what made it look frozen, so pages hand that work to afterPaint(): it runs as
 * soon as the first frame is up and the change of pages is moving on its own.
 *
 *   afterPaint(['books.js', 'library.js'])   scripts, loaded now, run then, in order
 *   afterPaint(function () { ... })          or a function
 *
 * Calls run in the order they were made. Anything marked data-late in the page
 * is filled in by those scripts: it stays clear until they're done, then fades
 * in (house.css). Meanwhile any .skel in the page shows its shape (skeleton.css).
 * Load this in <head>, not deferred.
 */
(function () {
  'use strict';
  var root = document.documentElement;
  var change = null;   // the change of pages that brought us here, if there was one

  // For the homepage: where this page was reached from. from is undefined if
  // the browser won't say. Null if there was no change of pages to speak of.
  window.arrival = null;
  window.addEventListener('pagereveal', function (e) {
    var a = window.navigation && navigation.activation;
    change = e.viewTransition || null;
    window.arrival = change ? { from: a ? a.from && a.from.url : undefined } : null;
    if (change) root.classList.add('is-arriving');
  });

  function frame() { return new Promise(function (r) { requestAnimationFrame(r); }); }
  function turn() { return new Promise(function (r) { setTimeout(r, 0); }); }

  // Being built ahead of time, or in a tab nobody's looking at: no need to wait.
  var shown = document.prerendering || document.hidden ? Promise.resolve() :
    frame().then(function () { return change && change.ready.catch(function () {}); }).then(frame).then(turn);
  var last = shown, waiting = 0, shownAt = 0;
  shown.then(function () { shownAt = performance.now(); });

  // ?skeleton holds the page as it is before it's filled in, to look at it;
  // ?skeleton=2000 holds it for that long.
  var hold = /[?&]skeleton(?:=(\d+))?(?:&|$)/.exec(location.search);
  if (hold) last = shown.then(function () {
    return new Promise(function (r) { if (hold[1]) setTimeout(r, +hold[1]); });
  });

  // The skeleton fades as the real thing comes in, from however far in it was.
  // One that never got to show just goes.
  var SKEL_AFTER = 140, SKEL_IN = 160;   // skeleton.css
  function filled() {
    var main = document.querySelector('main'), skels = document.querySelectorAll('.skel');
    var seen = Math.min(1, (performance.now() - shownAt - SKEL_AFTER) / SKEL_IN), calm = false;
    try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    root.classList.remove('is-filling');
    if (main) main.removeAttribute('aria-busy');
    function clear() {
      [].forEach.call(skels, function (s) { s.remove(); });
      root.classList.remove('is-leaving-skel');
    }
    if (seen <= 0 || calm) return clear();
    root.style.setProperty('--skel-from', seen.toFixed(2));
    root.classList.add('is-leaving-skel');
    setTimeout(clear, 300);
  }

  function run(src) {
    return new Promise(function (done) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = s.onerror = done;
      document.body.appendChild(s);
    });
  }

  window.afterPaint = function (work) {
    var list = typeof work === 'function' ? null : work;
    if (list) list.forEach(function (src) {
      var l = document.createElement('link');
      l.rel = 'preload'; l.as = 'script'; l.href = src;
      document.head.appendChild(l);
    });
    waiting++;
    root.classList.add('is-filling');
    var main = document.querySelector('main');
    if (main) main.setAttribute('aria-busy', 'true');
    last = last.then(function () {
      if (!list) return work();
      return list.reduce(function (before, src) { return before.then(function () { return run(src); }); }, Promise.resolve());
    }).catch(function (e) { setTimeout(function () { throw e; }); }).then(function () {
      if (!--waiting) filled();
    });
  };
})();
