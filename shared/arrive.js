/*
 * arrive.js: a page shows itself first, then does its heavy work.
 *
 * The browser holds the old page still until the new one's first frame. Building
 * a globe or a bookcase before that frame looks like a freeze, so pages hand the
 * work to afterPaint(), which runs it once the first frame is up:
 *
 *   afterPaint(['books.js', 'library.js'])   scripts: loaded now, run then, in order
 *   afterPaint(function () { ... })          or a function
 *
 * Calls run in the order they were made. Anything marked data-late stays clear
 * until they're done, then fades in (house.css). Load this in <head>, not deferred.
 */
(function () {
  'use strict';
  var root = document.documentElement;
  var change = null;   // the change of pages that brought us here, if there was one

  // For the homepage: the page this one was reached from. Its `from` is undefined
  // if the browser won't say. Null if there was no change of pages.
  window.arrival = null;
  window.addEventListener('pagereveal', function (e) {
    var a = window.navigation && navigation.activation;
    change = e.viewTransition || null;
    window.arrival = change ? { from: a ? a.from && a.from.url : undefined } : null;
  });

  function frame() { return new Promise(function (r) { requestAnimationFrame(r); }); }
  function turn() { return new Promise(function (r) { setTimeout(r, 0); }); }

  // Built ahead of time, or in a tab nobody's looking at: no need to wait.
  var shown = document.prerendering || document.hidden ? Promise.resolve() :
    frame().then(function () { return change && change.ready.catch(function () {}); }).then(frame).then(turn);
  var last = shown, waiting = 0;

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
    last = last.then(function () {
      if (!list) return work();
      return list.reduce(function (before, src) { return before.then(function () { return run(src); }); }, Promise.resolve());
    }).catch(function (e) { setTimeout(function () { throw e; }); }).then(function () {
      if (!--waiting) root.classList.remove('is-filling');
    });
  };
})();
