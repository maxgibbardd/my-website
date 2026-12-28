/*
 * passage.js: the tree travels with you between pages (X6).
 *
 * Leaving home, the crown lifts off its roots and shrinks into the small tree
 * beside the "tree" link at the top of the page you picked. Going back, it
 * grows out of the one you pressed. The browser does the moving (cross-document
 * view transitions, styled in house.css); this only says which tree is which:
 * the element named "tree" on the old page becomes the one on the new page.
 *
 * Load it in <head>, not deferred: it has to be listening before first paint.
 * Browsers without view transitions, and anyone who prefers reduced motion,
 * just get the next page.
 */
(function () {
  'use strict';
  if (!('onpagereveal' in window) || !('onpageswap' in window)) return;

  var root = document.documentElement;
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var pressed = null;   // the small tree in the link just pressed
  var trip = 0;         // so an older trip finishing late doesn't undo a newer one

  // The homepage sets window.grove; every other page has small trees instead.
  function marks() { return Array.prototype.slice.call(document.querySelectorAll('.tree-mark')); }

  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }

  function name(el) { marks().forEach(function (m) { m.style.viewTransitionName = m === el ? 'tree' : ''; }); }

  function settle() {
    delete root.dataset.passage;
    name(null);
    if (window.grove) window.grove.settle();
  }

  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a');
    pressed = a && a.querySelector('.tree-mark');
  }, true);

  // The old page, just before it's photographed.
  window.addEventListener('pageswap', function (ev) {
    if (!ev.viewTransition || still.matches) return;
    trip++;
    if (window.grove) { window.grove.lift(); return; }
    var from = pressed && onScreen(pressed) ? pressed : marks().filter(onScreen)[0];
    name(from || null);
  });

  // The new page, just before its first frame. Also fires for a page coming
  // back from the back button's cache, which was left mid-trip.
  window.addEventListener('pagereveal', function (ev) {
    var mine = ++trip;
    pressed = null;
    if (!ev.viewTransition || still.matches) { settle(); return; }
    if (window.grove) { root.dataset.passage = 'home'; window.grove.lift(); }
    else { root.dataset.passage = 'out'; name(marks().filter(onScreen)[0] || null); }
    function done() { if (mine === trip) settle(); }
    ev.viewTransition.finished.then(done, done);
  });
})();
