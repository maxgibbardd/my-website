/*
 * projects.js: the small interactive pieces on the Technical projects page.
 *
 *   gps()    a simulated GPS feed for the cycling computer: realistic NMEA
 *            sentences (valid checksums) for a ride up Kelly Drive, decoded in
 *            the browser and shown on a mock of the planned screen. Click any
 *            sentence to decode it.
 *   pad()    a blank page for Folio: type, see the word count, try focus mode
 *            (Esc to leave). Text stays in this browser.
 *   tree()   the original fractal tree sketch (shared/tree.js), running small and
 *            steady: the cursor turns it, but the trunk stays put.
 *
 * Each piece looks for its own markup and does nothing if it isn't there.
 * No dependencies besides tree.js for the last one.
 */
(function () {
  'use strict';

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* GPS ------------------------------------------------------------------ */

  var KNOT_MPH = 1.15078;

  function pad(n, w, d) {
    var s = d != null ? n.toFixed(d) : String(n);
    var whole = s.split('.')[0];
    while (whole.length < w) { s = '0' + s; whole = '0' + whole; }
    return s;
  }

  function checksum(body) {
    var c = 0;
    for (var i = 0; i < body.length; i++) c ^= body.charCodeAt(i);
    return (c < 16 ? '0' : '') + c.toString(16).toUpperCase();
  }

  function sentence(body) {
    return '$' + body + '*' + checksum(body);
  }

  // Degrees to NMEA's ddmm.mmmm (or dddmm.mmmm for longitude).
  function toNmea(deg, w) {
    var a = Math.abs(deg);
    var d = Math.floor(a);
    var m = (a - d) * 60;
    return pad(d, w) + pad(m, 2, 4);
  }

  function fromNmea(v, hemi) {
    if (!v) return NaN;
    var dot = v.indexOf('.');
    var d = parseInt(v.slice(0, dot - 2), 10);
    var m = parseFloat(v.slice(dot - 2));
    var deg = d + m / 60;
    return hemi === 'S' || hemi === 'W' ? -deg : deg;
  }

  function hhmmss(date) {
    return pad(date.getUTCHours(), 2) + pad(date.getUTCMinutes(), 2) + pad(date.getUTCSeconds(), 2) + '.00';
  }

  function ddmmyy(date) {
    return pad(date.getUTCDate(), 2) + pad(date.getUTCMonth() + 1, 2) + pad(date.getUTCFullYear() % 100, 2);
  }

  // Decode one sentence into labelled fields. Returns null if it isn't one we know.
  function decode(line) {
    var star = line.indexOf('*');
    var body = line.slice(1, star);
    var ok = checksum(body) === line.slice(star + 1);
    var f = body.split(',');
    var t = f[1] ? f[1].slice(0, 2) + ':' + f[1].slice(2, 4) + ':' + f[1].slice(4, 6) + ' UTC' : '';
    if (f[0] === 'GPRMC') {
      var kn = parseFloat(f[7]);
      return {
        type: 'RMC',
        what: 'Recommended minimum: time, position, speed, heading',
        fields: [
          ['time', t],
          ['fix', f[2] === 'A' ? 'A (valid)' : 'V (no fix)'],
          ['latitude', fromNmea(f[3], f[4]).toFixed(5) + '°'],
          ['longitude', fromNmea(f[5], f[6]).toFixed(5) + '°'],
          ['speed', kn.toFixed(1) + ' kn = ' + (kn * KNOT_MPH).toFixed(1) + ' mph'],
          ['heading', parseFloat(f[8]).toFixed(0) + '°'],
          ['checksum', ok ? 'ok' : 'bad']
        ],
        mph: kn * KNOT_MPH
      };
    }
    if (f[0] === 'GPGGA') {
      return {
        type: 'GGA',
        what: 'Fix data: position, satellites, altitude',
        fields: [
          ['time', t],
          ['latitude', fromNmea(f[2], f[3]).toFixed(5) + '°'],
          ['longitude', fromNmea(f[4], f[5]).toFixed(5) + '°'],
          ['satellites', String(parseInt(f[7], 10))],
          ['altitude', f[9] + ' m'],
          ['checksum', ok ? 'ok' : 'bad']
        ],
        sats: parseInt(f[7], 10)
      };
    }
    return null;
  }

  function gps() {
    var root = document.querySelector('[data-gps]');
    if (!root) return;
    var feed = root.querySelector('.feed');
    var out = root.querySelector('.decoded');
    var el = {
      speed: root.querySelector('[data-speed]'),
      dist: root.querySelector('[data-dist]'),
      time: root.querySelector('[data-time]'),
      sats: root.querySelector('[data-sats]')
    };

    // A ride heading up Kelly Drive from Boathouse Row.
    var lat = 39.96910, lon = -75.18740, course = 318, kn = 14.2, sats = 9;
    var miles = 0, seconds = 0, pinned = null;
    var lines = [];
    var MAX = 7;

    function show(line) {
      var d = decode(line);
      if (!d) return;
      out.innerHTML = '';
      var head = document.createElement('p');
      head.className = 'decoded-head';
      head.textContent = d.type + ' · ' + d.what;
      out.appendChild(head);
      var dl = document.createElement('dl');
      d.fields.forEach(function (kv) {
        var row = document.createElement('div');
        var dt = document.createElement('dt');
        var dd = document.createElement('dd');
        dt.textContent = kv[0];
        dd.textContent = kv[1];
        row.appendChild(dt); row.appendChild(dd);
        dl.appendChild(row);
      });
      out.appendChild(dl);
    }

    function render() {
      feed.innerHTML = '';
      lines.forEach(function (line) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'line' + (line === pinned ? ' is-pinned' : '');
        b.textContent = line;
        b.addEventListener('click', function () {
          pinned = pinned === line ? null : line;
          show(pinned || latestRmc());
          render();
        });
        feed.appendChild(b);
      });
    }

    function latestRmc() {
      for (var i = lines.length - 1; i >= 0; i--) if (lines[i].indexOf('$GPRMC') === 0) return lines[i];
      return lines[lines.length - 1];
    }

    function push(line) {
      lines.push(line);
      if (lines.length > MAX) {
        var gone = lines.shift();
        if (gone === pinned) pinned = null;
      }
    }

    function tick() {
      var now = new Date();
      // Speed wanders like a real ride; heading drifts with the road.
      kn = Math.max(10.5, Math.min(18.5, kn + (Math.random() - 0.5) * 0.8));
      course = (course + (Math.random() - 0.5) * 3 + 360) % 360;
      var nm = kn / 3600;
      lat += (nm * Math.cos(course * Math.PI / 180)) / 60;
      lon += (nm * Math.sin(course * Math.PI / 180)) / (60 * Math.cos(lat * Math.PI / 180));
      miles += kn * KNOT_MPH / 3600;
      seconds += 1;
      if (Math.random() < 0.08) sats = Math.max(7, Math.min(11, sats + (Math.random() < 0.5 ? -1 : 1)));

      var t = hhmmss(now);
      var la = toNmea(lat, 2), lo = toNmea(lon, 3);
      var rmc = sentence('GPRMC,' + t + ',A,' + la + ',N,' + lo + ',W,' + kn.toFixed(2) + ',' +
        course.toFixed(1) + ',' + ddmmyy(now) + ',,,A');
      var gga = sentence('GPGGA,' + t + ',' + la + ',N,' + lo + ',W,1,' + pad(sats, 2) +
        ',0.9,' + (8 + Math.random() * 2).toFixed(1) + ',M,-33.9,M,,');
      push(gga);
      push(rmc);
      render();
      if (!pinned) show(rmc);

      // The mock screen shows what the firmware will show once parsing is in.
      var r = decode(rmc);
      el.speed.textContent = r.mph.toFixed(1);
      el.dist.textContent = miles.toFixed(2);
      var h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
      el.time.textContent = h + ':' + pad(m, 2) + ':' + pad(s, 2);
      el.sats.textContent = decode(gga).sats;
    }

    // Start a few minutes into the ride so the screen isn't all zeros.
    seconds = 734; miles = 2.81;
    tick();
    var timer = setInterval(tick, 1000);

    // Don't burn cycles while the tab is hidden.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { clearInterval(timer); timer = null; }
      else if (!timer) timer = setInterval(tick, 1000);
    });
  }

  /* Folio pad ------------------------------------------------------------ */

  function folioPad() {
    var root = document.querySelector('[data-pad]');
    if (!root) return;
    var area = root.querySelector('textarea');
    var count = root.querySelector('[data-count]');
    var focusBtn = root.querySelector('[data-focus]');
    var KEY = 'folio-pad';

    try { var saved = localStorage.getItem(KEY); if (saved) area.value = saved; } catch (e) {}

    function words() {
      var n = (area.value.trim().match(/\S+/g) || []).length;
      count.textContent = n + (n === 1 ? ' word' : ' words');
    }

    area.addEventListener('input', function () {
      words();
      try { localStorage.setItem(KEY, area.value); } catch (e) {}
    });
    words();

    function setFocus(on) {
      document.body.classList.toggle('is-focus', on);
      root.classList.toggle('is-focused', on);
      focusBtn.textContent = on ? 'Exit focus (Esc)' : 'Focus mode';
      focusBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) area.focus();
    }

    focusBtn.addEventListener('click', function () {
      setFocus(!document.body.classList.contains('is-focus'));
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && document.body.classList.contains('is-focus')) setFocus(false);
    });
  }

  /* The original tree ------------------------------------------------------ */

  function tree() {
    var canvas = document.getElementById('mini-tree');
    if (!canvas || !window.FractalTree) return;
    new window.FractalTree(canvas, {
      stroke: '#bfbfbf',
      rerollOn: '#mini-tree-hit',
      steady: true,
      swing: 1,
      wild: true,
      minLen: 2,
      trunk: 0.3,
      rootY: 0.95,
      maxWidth: 5,
      minWidth: 0.6,
      fade: 0.04
    });
  }


  /* Petal UI: the Kitchen's pencil line and rosemary sprig ------------------ */

  function notebook() {
    var root = document.querySelector('[data-nb]');
    if (!root) return;
    var NS = 'http://www.w3.org/2000/svg';
    var sheet = root.querySelector('.nb-sheet');
    var title = root.querySelector('.nb-title');
    var names = root.querySelectorAll('.nb-name');
    var more = root.closest('.more');
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var timers = [];

    function rnd(seed) { var s = seed; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

    // A wobbly pencil line under the last line of an element's text, measured in pixels.
    function pencil(el, seed) {
      var old = el.querySelector('.pencil'); if (old) old.remove();
      var rg = document.createRange(); rg.selectNodeContents(el);
      var rs = rg.getClientRects(); if (!rs.length) return null;
      var last = rs[rs.length - 1], box = el.getBoundingClientRect(), r = rnd(seed);
      var w = Math.max(20, last.width + 6), y = function () { return (4 + (r() - 0.5) * 2.4).toFixed(2); };
      var s = document.createElementNS(NS, 'svg');
      s.setAttribute('class', 'pencil'); s.setAttribute('width', w); s.setAttribute('height', 8);
      s.setAttribute('viewBox', '0 0 ' + w + ' 8'); s.setAttribute('aria-hidden', 'true');
      s.style.left = (last.left - box.left - 3) + 'px';
      s.style.top = (last.bottom - box.top - 2) + 'px';
      s.innerHTML = '<path pathLength="1" d="M1 ' + y() + ' C ' + (w * 0.3).toFixed(1) + ' ' + y() + ', ' + (w * 0.62).toFixed(1) + ' ' + y() + ', ' + (w - 1).toFixed(1) + ' ' + y() + '"/>';
      el.appendChild(s);
      return s;
    }
    function draw(s) {
      if (!s) return;
      if (still) { s.classList.add('on'); return; }
      requestAnimationFrame(function () { requestAnimationFrame(function () { s.classList.add('on'); }); });
    }

    // A rosemary sprig: bowed stem, near-opposite needles angled to the tip, shorter toward it.
    function sprig(len, pairs, seed, bend) {
      var r = rnd(seed), out = '';
      function P(t) { return [t * len, -bend * 4 * t * (1 - t)]; }
      for (var i = 0; i < pairs; i++) {
        var t = 0.08 + 0.86 * (i / (pairs - 1)), p = P(t);
        var a = Math.atan2(-bend * 4 * (1 - 2 * t), len) * 180 / Math.PI;
        var L = (len * 0.105) * (1 - 0.45 * t) + r() * 2, w = Math.max(1.4, L * 0.13);
        [-1, 1].forEach(function (side) {
          var ang = a + side * (42 - 16 * t) + (r() - 0.5) * 7, d = Math.round(380 + i * 32 + (side > 0 ? 16 : 0));
          out += '<g transform="translate(' + p[0].toFixed(1) + ' ' + (p[1] + side * 1.1).toFixed(1) + ') rotate(' + ang.toFixed(1) + ')">' +
            '<path class="lf under" style="transition-delay:' + d + 'ms" d="M0 0 Q ' + (L * 0.45).toFixed(1) + ' ' + (w * 1.3).toFixed(2) + ' ' + L.toFixed(1) + ' 0Z"/>' +
            '<path class="lf top" style="transition-delay:' + d + 'ms" d="M0 0 Q ' + (L * 0.45).toFixed(1) + ' ' + (-w).toFixed(2) + ' ' + L.toFixed(1) + ' 0 Q ' + (L * 0.45).toFixed(1) + ' ' + w.toFixed(2) + ' 0 0Z"/></g>';
        });
      }
      var s = document.createElementNS(NS, 'svg');
      s.setAttribute('class', 'sprig'); s.setAttribute('aria-hidden', 'true');
      s.setAttribute('viewBox', '-10 ' + (-bend * 2 - 22) + ' ' + (len + 26) + ' ' + (bend * 2 + 40));
      s.innerHTML = '<path class="stem" pathLength="1" d="M0 0 Q ' + len / 2 + ' ' + (-bend * 2) + ' ' + len + ' 0"/>' + out +
        '<path class="lf top" style="transition-delay:' + (380 + pairs * 32) + 'ms" d="M' + len + ' 0 q 6 -1 11 -1 q -5 2 -11 1Z"/>';
      return s;
    }

    function play() {
      timers.forEach(clearTimeout); timers = [];
      var old = sheet.querySelector('.sprig'); if (old) old.remove();
      root.querySelectorAll('.pencil').forEach(function (p) { p.remove(); });
      var sp = sprig(176, 17, 7, 6);
      sheet.insertBefore(sp, sheet.firstChild);
      if (still) sp.classList.add('grow');
      else requestAnimationFrame(function () { requestAnimationFrame(function () { sp.classList.add('grow'); }); });
      draw(pencil(title, 11));
      // Then the pencil runs under each dish in turn, the way a hover draws it on the Kitchen.
      Array.prototype.forEach.call(names, function (n, k) {
        timers.push(setTimeout(function () { draw(pencil(n, 17 * k + 5)); }, still ? 0 : 1300 + k * 450));
      });
    }

    Array.prototype.forEach.call(names, function (n, k) {
      var a = n.parentNode;
      function on() { draw(pencil(n, 17 * k + 5)); }
      a.addEventListener('mouseenter', on);
      a.addEventListener('focus', on);
    });
    root.querySelector('[data-replay]').addEventListener('click', play);

    // Play whenever the section is opened.
    if (more) {
      new MutationObserver(function () { if (!more.hidden) play(); }).observe(more, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  gps();
  folioPad();
  tree();
  notebook();
})();
