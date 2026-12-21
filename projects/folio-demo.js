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
 *   - Paragraph style (Normal text, Title, Heading 1 to 4) and Font menus,
 *     with the same choices as the app (P17)
 *   - hover labels on every button with its keyboard shortcut, and the
 *     shortcuts themselves, matching Folio's menus (P18)
 *   - the outline sidebar, built from the headings; click one to jump to it
 *   - light and dark appearance
 *   - focus mode: the rest of this site fades away, the toolbar and status bar
 *     go, and Esc brings everything back
 *   - checklist items tick when you click their box
 *
 * It starts with one line showing off the four marks (italic, underline, bold,
 * strikethrough), each already applied; clear it and the placeholder shows.
 * What you type is kept in this browser (localStorage) so it's still there
 * next visit, and is never sent anywhere.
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

  // The page a first visit opens on. The same tags the toolbar makes, so the
  // buttons light up when the caret is in one. (The key moved to -v2 when this
  // was added, so older blank saves don't hide it.)
  var START = '<p>Text can be <i>italicized</i>, <u>underlined</u>, <b>bolded</b>, or <s>struck through</s>.</p>';
  var KEY = 'folio-demo-v2';
  var saved = null;
  try { saved = localStorage.getItem(KEY); localStorage.removeItem('folio-demo'); } catch (e) {}
  page.innerHTML = saved || START;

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
    if (typeof refreshMenus === 'function') refreshMenus();
  }

  var savedRange = null;
  document.addEventListener('selectionchange', function () {
    var sel = window.getSelection();
    if (sel && sel.rangeCount && page.contains(sel.anchorNode)) {
      savedRange = sel.getRangeAt(0).cloneRange();
      refreshState(); updateCount();
    }
  });

  // Put the selection back in the page if a menu or button took it away.
  // While you're still typing in the page, the live selection wins.
  function restoreSelection() {
    var sel = window.getSelection();
    var live = document.activeElement === page && sel.rangeCount && page.contains(sel.anchorNode);
    if (live) return;
    page.focus({ preventScroll: true });
    if (savedRange && page.contains(savedRange.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  }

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

  /* Paragraph style and Font menus (P17) ----------------------------------- */

  // Same choices as the app. Inside this page Heading 1 to 4 are h2 to h5,
  // since the page around it already has its own h1.
  var STYLES = [
    { key: 'p', label: 'Normal text', tag: 'P', kbd: 'Mod+Alt+0', css: 'font-size:14px' },
    { key: 'title', label: 'Title', tag: 'P', cls: 'fo-t', css: 'font-size:20px;font-weight:600' },
    { key: 'h1', label: 'Heading 1', tag: 'H2', kbd: 'Mod+Alt+1', css: 'font-size:18px;font-weight:600' },
    { key: 'h2', label: 'Heading 2', tag: 'H3', kbd: 'Mod+Alt+2', css: 'font-size:16px;font-weight:600' },
    { key: 'h3', label: 'Heading 3', tag: 'H4', kbd: 'Mod+Alt+3', css: 'font-size:15px;font-weight:600' },
    { key: 'h4', label: 'Heading 4', tag: 'H5', kbd: 'Mod+Alt+4', css: 'font-size:14px;font-weight:600' }
  ];
  var FONTS = [
    { label: 'Inter', css: 'Inter, sans-serif' },
    { label: 'Arial', css: 'Arial, Helvetica, sans-serif' },
    { label: 'Georgia', css: 'Georgia, serif' },
    { label: 'Lora', css: 'Lora, Georgia, serif' },
    { label: 'Source Serif', css: '"Source Serif 4", Georgia, serif' },
    { label: 'Times New Roman', css: '"Times New Roman", Times, serif' },
    { label: 'Verdana', css: 'Verdana, Geneva, sans-serif' },
    { label: 'Trebuchet MS', css: '"Trebuchet MS", sans-serif' },
    { label: 'Courier New', css: '"Courier New", Courier, monospace' },
    { label: 'JetBrains Mono', css: '"JetBrains Mono", monospace' }
  ];

  var menu = root.querySelector('.fo-menu');
  var styleBtn = root.querySelector('[data-fo-menu="style"]');
  var fontBtn = root.querySelector('[data-fo-menu="font"]');
  var openFor = null;

  function currentBlock() {
    var sel = window.getSelection();
    var node = sel && sel.rangeCount && page.contains(sel.anchorNode) ? sel.anchorNode
      : savedRange && page.contains(savedRange.startContainer) ? savedRange.startContainer : null;
    return node ? blockOf(node) : null;
  }

  function styleKeyOf(block) {
    if (!block) return 'p';
    if (block.classList && block.classList.contains('fo-t')) return 'title';
    for (var i = 2; i < STYLES.length; i++) if (STYLES[i].tag === block.tagName) return STYLES[i].key;
    return 'p';
  }

  function firstFamily(css) {
    return String(css || '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  }

  function currentFontLabel() {
    var v = '';
    try { v = document.queryCommandValue('fontName'); } catch (e) {}
    var f = firstFamily(v);
    for (var i = 0; i < FONTS.length; i++) if (firstFamily(FONTS[i].css) === f) return FONTS[i].label;
    return 'Inter';
  }

  function refreshMenus() {
    var key = styleKeyOf(currentBlock());
    STYLES.forEach(function (st) { if (st.key === key) styleBtn.firstChild.textContent = st.label; });
    fontBtn.firstChild.textContent = currentFontLabel();
  }

  // Where the caret sits, counted in characters from the start of a block.
  function caretOffset(block) {
    var sel = window.getSelection();
    if (!sel.rangeCount || !block.contains(sel.anchorNode)) return block.textContent.length;
    var r = document.createRange();
    r.selectNodeContents(block);
    r.setEnd(sel.anchorNode, sel.anchorOffset);
    return r.toString().length;
  }

  function caretAt(block, n) {
    var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    var node, r = document.createRange();
    while ((node = walker.nextNode())) {
      if (n <= node.length) { r.setStart(node, n); r.collapse(true); break; }
      n -= node.length;
    }
    if (!node) { r.selectNodeContents(block); r.collapse(false); }
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function setStyle(key) {
    restoreSelection();
    var block = currentBlock();
    if (!block || block.tagName === 'LI') return;
    var st = STYLES.filter(function (x) { return x.key === key; })[0];
    var at = caretOffset(block);
    var el = document.createElement(st.tag);
    if (st.cls) el.className = st.cls;
    while (block.firstChild) el.appendChild(block.firstChild);
    if (!el.firstChild) el.appendChild(document.createElement('br'));
    block.parentNode.replaceChild(el, block);
    caretAt(el, at);
    touched();
    refreshMenus();
  }

  function setFont(css) {
    restoreSelection();
    try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
    document.execCommand('fontName', false, css);
    touched();
    refreshMenus();
  }

  function closeMenu() {
    if (!openFor) return;
    openFor.setAttribute('aria-expanded', 'false');
    openFor = null;
    menu.hidden = true;
    menu.textContent = '';
  }

  function openMenu(btn) {
    var isStyle = btn === styleBtn;
    var items = isStyle ? STYLES : FONTS;
    var checked = isStyle ? styleKeyOf(currentBlock()) : currentFontLabel();
    hideTip();
    menu.textContent = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      var on = isStyle ? it.key === checked : it.label === checked;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      if (on) b.classList.add('is-checked');
      var name = document.createElement('span');
      name.textContent = it.label;
      name.setAttribute('style', isStyle ? it.css : 'font-family:' + it.css + ';font-size:14px');
      b.appendChild(name);
      if (it.kbd) {
        var k = document.createElement('span');
        k.className = 'kbd';
        k.textContent = kbdText(it.kbd);
        b.appendChild(k);
      }
      b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () {
        closeMenu();
        if (isStyle) setStyle(it.key); else setFont(it.css);
      });
      menu.appendChild(b);
    });
    var rb = root.getBoundingClientRect(), r = btn.getBoundingClientRect();
    menu.style.left = Math.round(r.left - rb.left) + 'px';
    menu.style.top = Math.round(r.bottom - rb.top + 4) + 'px';
    menu.hidden = false;
    openFor = btn;
    btn.setAttribute('aria-expanded', 'true');
    var active = menu.querySelector('.is-checked') || menu.firstChild;
    if (active) active.classList.add('is-active');
  }

  [styleBtn, fontBtn].forEach(function (btn) {
    btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // keep the selection
    btn.addEventListener('click', function () {
      if (openFor === btn) closeMenu(); else { closeMenu(); openMenu(btn); }
    });
  });

  document.addEventListener('mousedown', function (ev) {
    if (openFor && !menu.contains(ev.target) && ev.target !== openFor && !openFor.contains(ev.target)) closeMenu();
  });

  // Arrow keys, Enter and Esc while a menu is open.
  document.addEventListener('keydown', function (ev) {
    if (!openFor) return;
    var items = Array.prototype.slice.call(menu.children);
    var i = items.indexOf(menu.querySelector('.is-active'));
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (i >= 0) items[i].classList.remove('is-active');
      i = (i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[i].classList.add('is-active');
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (i >= 0) items[i].click();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      var b = openFor;
      closeMenu();
      b.focus();
    }
  }, true);

  /* Hover labels and keyboard shortcuts (P18) ------------------------------- */

  var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

  // "Mod+Shift+X" as it reads on this computer: ⇧⌘X on a Mac, Ctrl+Shift+X elsewhere.
  function kbdText(spec) {
    var parts = spec.split('+'), key = parts.pop();
    if (isMac) {
      return (parts.indexOf('Alt') >= 0 ? '⌥' : '') + (parts.indexOf('Shift') >= 0 ? '⇧' : '') +
        (parts.indexOf('Mod') >= 0 ? '⌘' : '') + key;
    }
    return parts.map(function (p) { return p === 'Mod' ? 'Ctrl' : p; }).concat(key).join('+');
  }

  var tip = root.querySelector('.fo-tip');
  var tipTimer = null, tipShownAt = 0, tipFor = null;

  function showTip(el) {
    if (openFor === el) return;
    tip.textContent = '';
    var name = document.createElement('span');
    name.textContent = el.getAttribute('data-tip');
    tip.appendChild(name);
    var k = el.getAttribute('data-kbd');
    if (k) {
      var kb = document.createElement('kbd');
      kb.textContent = kbdText(k);
      tip.appendChild(kb);
    }
    tip.hidden = false;
    var rb = root.getBoundingClientRect(), r = el.getBoundingClientRect();
    var w = tip.offsetWidth;
    var x = r.left - rb.left + r.width / 2 - w / 2;
    x = Math.max(6, Math.min(x, rb.width - w - 6));
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(r.bottom - rb.top + 6) + 'px';
    tipFor = el;
    tipShownAt = Date.now();
  }

  function hideTip() {
    clearTimeout(tipTimer);
    if (!tip.hidden) tipShownAt = Date.now();
    tip.hidden = true;
    tipFor = null;
  }

  root.addEventListener('mouseover', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-tip]');
    if (!el || !root.contains(el) || el === tipFor) return;
    clearTimeout(tipTimer);
    // Quick to reappear when moving along the toolbar, a beat slower at first.
    var wait = Date.now() - tipShownAt < 700 ? 0 : 450;
    tipTimer = setTimeout(function () { showTip(el); }, wait);
  });
  root.addEventListener('mouseout', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-tip]');
    if (el && !el.contains(ev.relatedTarget)) hideTip();
  });
  root.addEventListener('mousedown', hideTip);
  root.addEventListener('focusin', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-tip]');
    if (el && el.matches(':focus-visible')) showTip(el);
  });
  root.addEventListener('focusout', hideTip);

  function toggleChecklist() {
    restoreSelection();
    var block = currentBlock();
    if (!block || block.tagName === 'LI') return;
    replaceBlock(block, 'check', block.textContent);
    touched();
  }

  // The shortcuts the labels promise, while you're typing in the page.
  page.addEventListener('keydown', function (ev) {
    var mod = isMac ? ev.metaKey : ev.ctrlKey;
    if (!mod) return;
    var c = ev.code, run = null;
    if (ev.shiftKey && !ev.altKey) {
      if (c === 'KeyX') run = function () { document.execCommand('strikeThrough'); };
      else if (c === 'Digit8') run = function () { document.execCommand('insertUnorderedList'); };
      else if (c === 'Digit7') run = function () { document.execCommand('insertOrderedList'); };
      else if (c === 'Digit9') run = toggleChecklist;
      else if (c === 'KeyF') run = function () { setFocus(!root.classList.contains('is-focused')); };
    } else if (ev.altKey && !ev.shiftKey) {
      var d = /^Digit([0-4])$/.exec(c);
      if (d) run = function () { setStyle(['p', 'h1', 'h2', 'h3', 'h4'][+d[1]]); };
      else if (c === 'KeyA') run = function () { outlineBtn.click(); };
    }
    if (!run) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    run();
    touched();
    refreshState();
  });

  /* Appearance and focus ------------------------------------------------------ */

  // Folio opens in whatever theme the site is in, and follows the site's
  // switch (P10). Its own button still flips it on its own.
  function setTheme(dark) {
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    themeBtn.setAttribute('aria-label', dark ? 'Switch Folio to light appearance' : 'Switch Folio to dark appearance');
    themeBtn.setAttribute('data-tip', dark ? 'Light appearance' : 'Dark appearance');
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
