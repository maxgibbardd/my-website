/*
 * way-home.js: the Home link above a section's title stays on screen.
 *
 * It's one sticky link with a solid bar behind it (house.css, "The way home").
 * Scrolling moves both without this script, so neither can fall behind a fast
 * flick. This sets them up, and shows the page's name once the link is at the
 * top. Without it the link stays where it is in the page.
 */
(function () {
  'use strict';
  var path = document.querySelector('.path');
  if (!path || !window.IntersectionObserver || !window.ResizeObserver) return;

  // Where the content starts, just under the link. A mark that isn't sticky
  // knows that however far the page has scrolled.
  var mark = document.createElement('span'), under = document.createElement('div');
  mark.style.position = 'absolute';
  mark.setAttribute('aria-hidden', 'true');
  under.className = 'under-bar';
  under.setAttribute('aria-hidden', 'true');
  under.innerHTML = '<i></i>';
  path.after(mark, under);
  path.classList.add('stays');
  new ResizeObserver(function () { under.style.top = mark.offsetTop + 'px'; }).observe(document.body);

  // A line one pixel down from the top: stuck there, the link is always across it.
  new IntersectionObserver(function (seen) {
    var e = seen[seen.length - 1];
    path.classList.toggle('is-stuck', e.intersectionRatio < 1 && e.boundingClientRect.top < 1);
  }, { rootMargin: '-1px 0px 0px 0px', threshold: [0, 1] }).observe(path);
})();
