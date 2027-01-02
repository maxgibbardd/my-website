/*
 * way-home.js: the Home link above a section's title stays on screen.
 *
 * It's one sticky link with a solid background (house.css, "The way home"), so
 * scrolling needs nothing from this script. It says where the link rests, so
 * its background can match the page there, and shows the page's name once the
 * link is at the top.
 */
(function () {
  'use strict';
  var path = document.querySelector('.path');
  if (!path || !window.IntersectionObserver || !window.ResizeObserver) return;

  // Where the link rests in the page, however far it has been scrolled: a mark
  // just before it, which isn't sticky.
  var mark = document.createElement('span');
  mark.style.position = 'absolute';
  mark.setAttribute('aria-hidden', 'true');
  path.before(mark);
  path.classList.add('stays');
  new ResizeObserver(function () {
    var at = mark.getBoundingClientRect().top + window.scrollY + parseFloat(getComputedStyle(path).marginTop);
    path.style.setProperty('--at', at + 'px');
  }).observe(document.body);

  // A line one pixel down from the top: stuck there, the link is always across it.
  // The room at the sides is for a desktop scrollbar, which the bar reaches under.
  new IntersectionObserver(function (seen) {
    var e = seen[seen.length - 1];
    path.classList.toggle('is-stuck', e.intersectionRatio < 1 && e.boundingClientRect.top < 1);
  }, { rootMargin: '-1px 100px 0px 100px', threshold: [0, 1] }).observe(path);
})();
