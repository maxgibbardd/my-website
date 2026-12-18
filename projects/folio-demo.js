/*
 * folio-demo.js: a working miniature of Folio inside the Folio project.
 *
 * In Folio's own tokens (projects.css, under .fo): Inter, its light and dark
 * palettes, its toolbar and status bar. What works, the way it does in the app:
 *   - type anywhere on the page; the status bar counts words, and the words
 *     in a selection when there is one
 *   - Markdown-style shortcuts at the start of a line: "# " "## " headings,
 *     "- " bullets, "1. " numbers, "[ ] " checklist, "> " quote
 *   - bold, italic, underline, strikethrough, lists from the toolbar
 *     (and Cmd/Ctrl+B, I, U)
 *   - the outline sidebar, built from the headings; click one to jump to it
 *   - light and dark appearance
 *   - focus mode: the rest of this site fades away, the toolbar and status bar
 *     go, and Esc brings everything back
 *   - checklist items tick when you click their box
 *
 * It starts blank, with a placeholder. What you type is kept in this browser
 * (localStorage) so it's still there next visit, and is never sent anywhere.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-folio]');
  if (!root) return;

  var page = root.querySelector('.fo-page');
  var outline = root.querySelector('.fo-outline');
  var outlineList = outline.querySelector('ul');
  var outlineBtn = root.querySelector('[data-fo-outline]');
  var focusBtn = root.querySelector('[data-fo-focus]');
  var themeBtn = root.querySelector('[data-fo-theme]');
  var wordsEl = root.querySelector('[data-fo-words]');
  var savedEl = root.querySelector('[data-fo-saved]');
  var scroller = root.querySelector('.fo-scroll');

  var KEY = 'folio-demo';
  try { var saved = localStorage.getItem(KEY); if (saved) page.innerHTML = saved; } catch (e) {}

  // Placeholder: shown while the page has no text (a stray <br> counts as empty).
  function checkEmpty() {
    var empty = !page.textContent.trim() && !page.querySelector('li, img, hr');
    page.classList.toggle('is-empty', empty);
    if (empty && page.innerHTML && document.activeElement !== page) page.innerHTML = '';
    return empty;
  }

  function countWords(text) { return (String(text).trim().match(/\S+/g) || []).length; }
  function plural(n, w) { return n.toLocaleString() + ' ' + w + (n === 1 ? '' : 's'); }

  function updateCount() {
    var total = countWords(page.innerText);
    var sel = window.getSelection();
    var picked = 0;
    if (sel && sel.rangeCount && !sel.isCollapsed && page.contains(sel.anchorNode)) picked = countWords(sel.toString());
    wordsEl.textContent = picked ? picked.toLocaleString() + ' of ' + plural(total, 'word') : plural(total, 'word');
  }

  var saveTimer = null;
  function touched() {
    var empty = checkEmpty();
    try { if (empty) localStorage.removeItem(KEY); else localStorage.setItem(KEY, page.innerHTML); } catch (e) {}
    savedEl.textContent = 'Edited';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { savedEl.textContent = 'Saved'; }, 900);
    updateCount();
    buildOutline();
  }

  /* Outline ------------------------------------------------------------------ */

  function buildOutline() {
    if (outline.hidden) return;
    outlineList.textContent = '';
    page.querySelectorAll('.fo-t, h2, h3, h4').forEach(function (h) {
      var text = h.textContent.trim();
      if (!text) return;
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.className = h.classList.contains('fo-t') ? 'fo-lvl-1' : 'fo-lvl-' + (Number(h.tagName.charAt(1)) - 1);
      b.addEventListener('click', function () {
        scroller.scrollTo({ top: h.offsetTop - 24, behavior: 'smooth' });
      });
      li.appendChild(b);
      outlineList.appendChild(li);
    });
  }

  outlineBtn.addEventListener('click', function () {
    var on = outline.hidden;
    outline.hidden = !on;
    outlineBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    buildOutline();
  });

  /* Toolbar ------------------------------------------------------------------ */

  root.querySelectorAll('[data-cmd]').forEach(function (b) {
    b.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // keep the selection
    b.addEventListener('click', function () {
      page.focus();
      document.execCommand(b.getAttribute('data-cmd'), false, null);
      touched();
      refreshState();
    });
  });

  function refreshState() {
    root.querySelectorAll('[data-cmd]').forEach(function (b) {
      var on = false;
      try { on = document.queryCommandState(b.getAttribute('data-cmd')); } catch (e) {}
      b.classList.toggle('is-on', on);
    });
  }

  document.addEventListener('selectionchange', function () {
    var sel = window.getSelection();
    if (sel && page.contains(sel.anchorNode)) { refreshState(); updateCount(); }
  });

  /* Markdown-style shortcuts ------------------------------------------------- */

  function blockOf(node) {
    while (node && node !== page) {
      if (node.nodeType === 1 && /^(P|H1|H2|H3|H4|LI|BLOCKQUOTE|DIV)$/.test(node.tagName)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function placeCaret(el) {
    var r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function replaceBlock(block, tag, text, extra) {
    var el;
    if (tag === 'ul' || tag === 'ol' || tag === 'check') {
      el = document.createElement(tag === 'ol' ? 'ol' : 'ul');
      if (tag === 'check') el.className = 'fo-check';
      var li = document.createElement('li');
      li.textContent = text;
      if (!text) li.appendChild(document.createElement('br'));
      el.appendChild(li);
      block.parentNode.replaceChild(el, block);
      placeCaret(li);
      return;
    }
    el = document.createElement(tag);
    el.textContent = text;
    if (!text) el.appendChild(document.createElement('br'));
    block.parentNode.replaceChild(el, block);
    placeCaret(el);
  }

  // Inside the page, Heading 1 to 3 are h2 to h4, since this page already has its own h1.
  var RULES = [
    [/^###$/, 'h4'], [/^##$/, 'h3'], [/^#$/, 'h2'],
    [/^[-*]$/, 'ul'], [/^1\.$/, 'ol'], [/^\[ ?\]$/, 'check'], [/^>$/, 'blockquote']
  ];

  page.addEventListener('keydown', function (ev) {
    if ((ev.metaKey || ev.ctrlKey) && /^[biu]$/i.test(ev.key)) {
      ev.preventDefault();
      document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[ev.key.toLowerCase()]);
      touched(); refreshState();
      return;
    }
    if (ev.key !== ' ') return;
    var sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return;
    var block = blockOf(sel.anchorNode);
    if (!block || block.tagName === 'LI') return;
    // Only when the caret sits right after the marker at the start of the line.
    var before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(sel.anchorNode, sel.anchorOffset);
    var lead = before.toString();
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][0].test(lead)) {
        ev.preventDefault();
        var rest = block.textContent.slice(lead.length);
        replaceBlock(block, RULES[i][1], rest);
        touched();
        return;
      }
    }
  });

  page.addEventListener('input', touched);

  // A click on a checklist box ticks it.
  page.addEventListener('mousedown', function (ev) {
    var li = ev.target.closest && ev.target.closest('.fo-check > li');
    if (!li) return;
    var r = li.getBoundingClientRect();
    if (ev.clientX - r.left < 26) {
      ev.preventDefault();
      if (li.getAttribute('data-done') === 'true') li.removeAttribute('data-done');
      else li.setAttribute('data-done', 'true');
    }
  });

  /* Appearance and focus ------------------------------------------------------ */

  // Folio opens in whatever theme the site is in, and follows the site's
  // switch (P10). Its own button still flips it on its own.
  function setTheme(dark) {
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    themeBtn.setAttribute('aria-label', dark ? 'Switch Folio to light appearance' : 'Switch Folio to dark appearance');
  }
  setTheme(document.documentElement.getAttribute('data-theme') !== 'light');
  document.addEventListener('themechange', function (ev) { setTheme(ev.detail !== 'light'); });
  themeBtn.addEventListener('click', function () {
    setTheme(root.getAttribute('data-theme') !== 'dark');
  });

  function setFocus(on) {
    document.body.classList.toggle('is-focus', on);
    root.classList.toggle('is-focused', on);
    focusBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) page.focus();
  }

  focusBtn.addEventListener('click', function () { setFocus(!root.classList.contains('is-focused')); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && root.classList.contains('is-focused')) setFocus(false);
  });

  // A blank page gets one empty paragraph on focus, so the shortcuts have a
  // line to work on.
  page.addEventListener('focus', function () {
    if (page.innerHTML.trim()) return;
    page.innerHTML = '<p><br></p>';
    placeCaret(page.firstChild);
  });
  page.addEventListener('blur', checkEmpty);
  checkEmpty();
  updateCount();
})();
