/*
 * way-home.js: the Home link above a section's title stays on screen.
 *
 * It's one sticky link (house.css, "The way home"). This only says when it has
 * reached the top, so the bar behind it and the page's name can show. Without
 * this script the link stays where it is in the page.
 */
(function () {
  'use strict';
  var path = document.querySelector('.path');
  if (!path || !window.IntersectionObserver) return;
  path.classList.add('stays');
  // A line one pixel down from the top: stuck there, the link is always across it.
  new IntersectionObserver(function (seen) {
    var e = seen[seen.length - 1];
    path.classList.toggle('is-stuck', e.intersectionRatio < 1 && e.boundingClientRect.top < 1);
  }, { rootMargin: '-1px 0px 0px 0px', threshold: [0, 1] }).observe(path);
})();
