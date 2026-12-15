/*
 * travel.js: the map and the trips.
 *
 * The map is a field of dots on a canvas, one per patch of land (from
 * land.js), with no background, borders or labels, so it sits on the page
 * like part of it. Places from places.js are pins; Philadelphia is a small
 * ring. Hover a pin for its name.
 *
 * Trips are worked out from places.js: places listed together, a month or less
 * apart, make one trip. Picking a trip (its card, or one of its pins) glides
 * the map over to it, draws the route between its stops in order, and dims
 * everything else. "Whole map", Esc, or picking the trip again goes back.
 *
 * The map is plain equirectangular (longitude across, latitude up). Zoomed
 * out, the dots are spaced a few degrees apart; zooming in fills in the dots
 * between them, so the field gets finer instead of the dots getting bigger.
 * With a mouse you can drag the map once it's zoomed in, and pinch on a
 * trackpad to zoom.
 */
(function () {
  'use strict';

  var LAND = window.LAND;
  var HOME = window.HOME;
  var PLACES = (window.PLACES || []).slice();
  function $(id) { return document.getElementById(id); }

  var wrap = $('map-wrap');
  var canvas = $('map');
  var ctx = canvas.getContext('2d');
  var tag = $('pin-tag');
  var whole = $('whole');
  var list = $('trips');

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  /* Land ------------------------------------------------------------------ */

  var bits = (function () {
    var s = atob(LAND.bits), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  })();

  function isLand(r, c) {
    var n = r * LAND.cols + c;
    return (bits[n >> 3] >> (7 - (n & 7))) & 1;
  }

  /* Trips ------------------------------------------------------------------ */

  function month(when) {
    var p = String(when).split('-');
    return Number(p[0]) * 12 + (Number(p[1]) || 1) - 1;
  }

  var today = new Date();
  var thisMonth = today.getFullYear() * 12 + today.getMonth();

  PLACES.forEach(function (p, i) { p.m = month(p.when); p.i = i; });

  var trips = [];
  PLACES.forEach(function (p) {
    var key = p.trip || '';
    var t = trips[trips.length - 1];
    if (!t || t.key !== key || p.m - t.end > 1 || p.m < t.start) {
      t = { key: key, start: p.m, end: p.m, stops: [] };
      trips.push(t);
    }
    t.end = Math.max(t.end, p.m);
    t.stops.push(p);
    p.t = t;
  });

  function joinNames(names) {
    if (names.length < 2) return names[0] || '';
    return names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
  }

  function monthName(m) { return MONTHS[m % 12] + ' ' + Math.floor(m / 12); }

  function span(t) {
    if (t.start === t.end) return monthName(t.start);
    var y0 = Math.floor(t.start / 12), y1 = Math.floor(t.end / 12);
    if (y0 === y1) return MONTHS[t.start % 12] + ' – ' + monthName(t.end);
    return monthName(t.start) + ' – ' + monthName(t.end);
  }

  trips.forEach(function (t, n) {
    var countries = [];
    t.stops.forEach(function (p) { if (countries.indexOf(p.country) < 0) countries.push(p.country); });
    t.n = n;
    t.name = t.key || joinNames(countries);
    t.when = span(t);
    t.ahead = t.start > thisMonth;
  });

  /* The count under the title ---------------------------------------------- */

  (function () {
    var countries = [], places = 0, ahead = 0;
    PLACES.forEach(function (p) {
      if (p.t.ahead) return;
      places++;
      if (countries.indexOf(p.country) < 0) countries.push(p.country);
    });
    trips.forEach(function (t) { if (t.ahead) ahead++; });
    function part(n, one, many) { return '<span><b>' + n + '</b> ' + (n === 1 ? one : many) + '</span>'; }
    var bits = [part(countries.length, 'country', 'countries'), part(places, 'place', 'places'),
      part(trips.length - ahead, 'trip', 'trips')];
    if (ahead) bits.push(part(ahead, 'trip ahead', 'trips ahead'));
    $('tally').innerHTML = bits.join(' &middot; ');
  })();

  /* The view --------------------------------------------------------------- */

  // view: the map point at the canvas center, and k, pixels per degree.
  var W = 0, H = 0, dpr = 1, kMin = 1, kMax = 36;
  var view = { lon: 0, lat: 0, k: 1 };
  var homeView = { lon: 0, lat: 0, k: 1 };
  var colors = {};

  function readColors() {
    var cs = getComputedStyle(document.body);
    ['land', 'pin', 'pin-glow', 'route', 'home', 'ink'].forEach(function (n) {
      colors[n] = cs.getPropertyValue('--' + n).trim();
    });
  }

  function clampView(v) {
    var k = Math.min(kMax, Math.max(kMin, v.k));
    var halfW = W / 2 / k, halfH = H / 2 / k;
    var lon = Math.min(180 - halfW, Math.max(-180 + halfW, v.lon));
    var lat = Math.min(LAND.north - halfH, Math.max(LAND.south + halfH, v.lat));
    return { lon: lon, lat: lat, k: k };
  }

  // Zoomed all the way out: fill the canvas edge to edge (on a phone that
  // crops the sides), centered on the middle of everywhere I've been.
  function fitWorld() {
    kMin = Math.max(W / 360, H / (LAND.north - LAND.south));
    // The finest dots are a quarter degree apart; stop zooming before they
    // spread out (about 9px apart).
    kMax = Math.max(kMin, 36);
    var lons = PLACES.map(function (p) { return p.lon; }).concat(HOME ? [HOME.lon] : []);
    var mid = lons.length ? (Math.min.apply(null, lons) + Math.max.apply(null, lons)) / 2 : 0;
    homeView = clampView({ lon: mid, lat: (LAND.north + LAND.south) / 2, k: kMin });
  }

  // Frame a trip's stops with room around them.
  function fitTrip(t) {
    var lons = t.stops.map(function (p) { return p.lon; });
    var lats = t.stops.map(function (p) { return p.lat; });
    var lon0 = Math.min.apply(null, lons), lon1 = Math.max.apply(null, lons);
    var lat0 = Math.min.apply(null, lats), lat1 = Math.max.apply(null, lats);
    var k = Math.min(W * 0.5 / Math.max(lon1 - lon0, 0.5), H * 0.5 / Math.max(lat1 - lat0, 0.5));
    // Never closer than about 48 degrees across, so coastlines stay readable
    // and you can tell where in the world you are.
    k = Math.min(k, W / 48);
    return clampView({ lon: (lon0 + lon1) / 2, lat: (lat0 + lat1) / 2, k: k });
  }

  function x(lon) { return W / 2 + (lon - view.lon) * view.k; }
  function y(lat) { return H / 2 - (lat - view.lat) * view.k; }

  function size() {
    var r = wrap.getBoundingClientRect();
    var wasHome = !chosen;
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    fitWorld();
    view = wasHome ? homeView : (chosen ? fitTrip(chosen) : clampView(view));
    draw();
  }

  /* Drawing ---------------------------------------------------------------- */

  var chosen = null;   // the trip on show
  var hovered = null;  // the place under the pointer (or named in a card)
  var lit = null;      // the trip whose card is hovered
  var route = 0;       // how much of the chosen trip's route is drawn, 0 to 1

  function drawLand() {
    var cell = LAND.cell, cellPx = cell * view.k;
    // Coarsest spacing (a power of two, in cells) that keeps dots ~6px apart;
    // the next finer set fades in as there's room for it.
    var MIN = 6, s = 1;
    while (s * cellPx < MIN && s < 64) s *= 2;
    var fine = s > 1 ? Math.min(1, Math.max(0, ((s / 2) * cellPx - MIN / 2) / (MIN / 2))) : 0;
    var step = fine > 0 ? s / 2 : s;
    // Dot size follows how far apart the dots look right now.
    var rad = Math.min(2.4, Math.max(0.75, s * cellPx * (1 - fine / 2) * 0.3));

    var lonL = view.lon - W / 2 / view.k, lonR = view.lon + W / 2 / view.k;
    var latT = view.lat + H / 2 / view.k, latB = view.lat - H / 2 / view.k;
    var c0 = Math.max(0, Math.floor((lonL + 180) / cell) - 1);
    var c1 = Math.min(LAND.cols - 1, Math.ceil((lonR + 180) / cell) + 1);
    var r0 = Math.max(0, Math.floor((LAND.north - latT) / cell) - 1);
    var r1 = Math.min(LAND.rows - 1, Math.ceil((LAND.north - latB) / cell) + 1);
    c0 -= c0 % step; r0 -= r0 % step;

    var coarse = new Path2D(), finer = new Path2D();
    for (var r = r0; r <= r1; r += step) {
      var py = y(LAND.north - (r + 0.5) * cell);
      var rowCoarse = r % s === 0;
      for (var c = c0; c <= c1; c += step) {
        if (!isLand(r, c)) continue;
        var px = x(-180 + (c + 0.5) * cell);
        var p = rowCoarse && c % s === 0 ? coarse : finer;
        p.moveTo(px + rad, py);
        p.arc(px, py, rad, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = colors.land;
    ctx.fill(coarse);
    if (fine > 0) {
      ctx.globalAlpha = fine;
      ctx.fill(finer);
      ctx.globalAlpha = 1;
    }
  }

  // A gentle arc between two stops, bowed to one side.
  function leg(a, b) {
    var ax = x(a.lon), ay = y(a.lat), bx = x(b.lon), by = y(b.lat);
    var mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
    return { ax: ax, ay: ay, bx: bx, by: by, cx: mx - dy * 0.22, cy: my + dx * 0.22,
      len: Math.sqrt(dx * dx + dy * dy) || 1 };
  }

  function drawRoute(t, amount) {
    if (t.stops.length < 2 || amount <= 0) return;
    var legs = [], total = 0;
    for (var i = 1; i < t.stops.length; i++) {
      var l = leg(t.stops[i - 1], t.stops[i]);
      legs.push(l);
      total += l.len;
    }
    var left = total * amount;
    ctx.save();
    ctx.strokeStyle = colors.route;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    if (t.ahead) ctx.setLineDash([4, 5]);
    ctx.beginPath();
    legs.forEach(function (l) {
      if (left <= 0) return;
      var f = Math.min(1, left / l.len);
      left -= l.len;
      ctx.moveTo(l.ax, l.ay);
      // Walk the curve up to f, so the route draws itself in.
      for (var n = 1, N = 24; n <= N * f + 1e-6; n++) {
        var u = Math.min(f, n / N), v = 1 - u;
        ctx.lineTo(v * v * l.ax + 2 * v * u * l.cx + u * u * l.bx, v * v * l.ay + 2 * v * u * l.cy + u * u * l.by);
      }
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawPin(p, dim) {
    var px = x(p.lon), py = y(p.lat);
    var big = p === hovered;
    var r = big ? 5.5 : 4;
    ctx.globalAlpha = dim ? 0.3 : 1;
    if (!dim) {
      var g = ctx.createRadialGradient(px, py, 0, px, py, r * 4);
      g.addColorStop(0, colors['pin-glow']);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    if (p.t.ahead) {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = colors.pin;
      ctx.stroke();
    } else {
      ctx.fillStyle = colors.pin;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHome() {
    if (!HOME) return;
    var px = x(HOME.lon), py = y(HOME.lat);
    ctx.globalAlpha = chosen ? 0.4 : 1;
    ctx.strokeStyle = colors.home;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, hovered === HOME ? 5.5 : 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = colors.home;
    ctx.beginPath();
    ctx.arc(px, py, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawLand();
    drawHome();
    var focus = chosen || lit;
    if (chosen) drawRoute(chosen, route);
    else if (lit) drawRoute(lit, 1);
    // Pins of the trip in focus go on top.
    PLACES.forEach(function (p) { if (!focus || p.t !== focus) drawPin(p, !!focus); });
    if (focus) focus.stops.forEach(function (p) { drawPin(p, false); });
    placeTag();
  }

  /* Motion ----------------------------------------------------------------- */

  var anim = null;

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // Glide to a view: position moves linearly, zoom moves in log space so it
  // feels even, and the route (if any) draws in over the last part.
  function glide(to, withRoute) {
    if (anim) cancelAnimationFrame(anim.raf);
    var from = { lon: view.lon, lat: view.lat, k: view.k };
    var dist = Math.abs(Math.log(to.k / from.k)) + Math.hypot(to.lon - from.lon, to.lat - from.lat) / 60;
    var dur = reduced ? 0 : Math.min(1300, 520 + dist * 260);
    var t0 = performance.now();
    route = withRoute ? 0 : route;
    anim = { raf: 0 };
    function frame(now) {
      var t = dur ? Math.min(1, (now - t0) / dur) : 1, e = ease(t);
      view = {
        lon: from.lon + (to.lon - from.lon) * e,
        lat: from.lat + (to.lat - from.lat) * e,
        k: Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e)
      };
      if (withRoute) route = reduced ? 1 : Math.max(0, Math.min(1, (t - 0.45) / 0.55));
      draw();
      if (t < 1) anim.raf = requestAnimationFrame(frame);
      else { anim = null; settle(); }
    }
    anim.raf = requestAnimationFrame(frame);
  }

  function settle() {
    whole.hidden = Math.abs(view.k - kMin) < 0.01 && !chosen;
    canvas.classList.toggle('can-drag', view.k > kMin * 1.02);
  }

  /* Choosing a trip ------------------------------------------------------- */

  var cards = [];

  function choose(t) {
    if (chosen === t || !t) { showAll(); return; }
    chosen = t;
    cards.forEach(function (b, n) { b.setAttribute('aria-pressed', String(n === t.n)); });
    whole.hidden = false;
    glide(fitTrip(t), true);
  }

  function showAll() {
    chosen = null;
    cards.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    route = 0;
    glide(homeView, false);
  }

  whole.addEventListener('click', showAll);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && (chosen || view.k > kMin * 1.02)) showAll();
  });

  /* Trip cards ------------------------------------------------------------- */

  trips.forEach(function (t) {
    var li = document.createElement('li');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'trip' + (t.ahead ? ' is-ahead' : '');
    b.setAttribute('aria-pressed', 'false');

    var when = document.createElement('span');
    when.className = 'trip-when';
    when.textContent = t.when;
    var name = document.createElement('span');
    name.className = 'trip-name';
    name.textContent = t.name;
    var stops = document.createElement('span');
    stops.className = 'trip-stops';
    t.stops.forEach(function (p, n) {
      if (n) {
        var sep = document.createElement('span');
        sep.className = 'sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        stops.appendChild(document.createTextNode(' '));
        stops.appendChild(sep);
        stops.appendChild(document.createTextNode(' '));
      }
      var s = document.createElement('span');
      s.className = 'stop';
      s.textContent = p.name;
      s.addEventListener('mouseenter', function () { hovered = p; s.classList.add('lit'); draw(); });
      s.addEventListener('mouseleave', function () { if (hovered === p) hovered = null; s.classList.remove('lit'); draw(); });
      p.el = s;
      stops.appendChild(s);
    });

    b.appendChild(when);
    b.appendChild(name);
    b.appendChild(stops);
    if (t.ahead) {
      var flag = document.createElement('span');
      flag.className = 'trip-flag';
      flag.textContent = 'Up next';
      b.appendChild(flag);
    }

    b.addEventListener('click', function () { choose(t); });
    b.addEventListener('mouseenter', function () { if (!chosen) { lit = t; draw(); } });
    b.addEventListener('mouseleave', function () { if (lit === t) { lit = null; draw(); } });
    cards[t.n] = b;
    li.appendChild(b);
    list.appendChild(li);
  });

  /* The pin label ---------------------------------------------------------- */

  function coord(v, pos, neg) {
    return Math.abs(v).toFixed(2) + '° ' + (v >= 0 ? pos : neg);
  }

  var shownFor = null;

  function placeTag() {
    var p = hovered;
    if (!p) { tag.classList.remove('shown'); shownFor = null; return; }
    if (shownFor !== p) {
      tag.querySelector('.pin-name').textContent = p.name;
      var meta = p === HOME ? 'Home' : p.country + ' · ' + monthName(p.m);
      tag.querySelector('.pin-meta').textContent = meta + ' · ' + coord(p.lat, 'N', 'S') + ', ' + coord(p.lon, 'E', 'W');
      shownFor = p;
    }
    var px = x(p.lon), py = y(p.lat);
    var tw = tag.offsetWidth, th = tag.offsetHeight;
    // Above the pin, kept inside the map.
    var left = Math.min(W - tw, Math.max(0, px - tw / 2));
    var top = py - th - 6;
    if (top < 0) top = py + 8;
    tag.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    tag.classList.add('shown');
  }

  /* Pointer ---------------------------------------------------------------- */

  function pinAt(mx, my) {
    var best = null, bestD = 14 * 14;
    var all = PLACES.concat(HOME ? [HOME] : []);
    all.forEach(function (p) {
      var dx = x(p.lon) - mx, dy = y(p.lat) - my, d = dx * dx + dy * dy;
      // Pins of the trip on show win ties with pins behind them.
      if (chosen && p.t === chosen) d *= 0.6;
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }

  function local(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  var drag = null;

  canvas.addEventListener('pointermove', function (ev) {
    var m = local(ev);
    if (drag) {
      var dx = m.x - drag.x, dy = m.y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) {
        view = clampView({ lon: drag.lon - dx / view.k, lat: drag.lat + dy / view.k, k: view.k });
        canvas.classList.add('dragging');
        hovered = null;
        draw();
      }
      return;
    }
    var p = pinAt(m.x, m.y);
    canvas.classList.toggle('on-pin', !!p);
    if (p !== hovered) {
      if (hovered && hovered.el) hovered.el.classList.remove('lit');
      hovered = p;
      if (p && p.el) p.el.classList.add('lit');
      if (!anim) draw();
    }
  });

  canvas.addEventListener('pointerleave', function () {
    if (drag) return;
    if (hovered && hovered.el) hovered.el.classList.remove('lit');
    hovered = null;
    canvas.classList.remove('on-pin');
    if (!anim) draw();
  });

  canvas.addEventListener('pointerdown', function (ev) {
    // Dragging is for a mouse on a zoomed-in map; on touch, the page scrolls.
    if (ev.pointerType !== 'mouse' || view.k <= kMin * 1.02 || anim) return;
    var m = local(ev);
    drag = { x: m.x, y: m.y, lon: view.lon, lat: view.lat, moved: false };
    canvas.setPointerCapture(ev.pointerId);
  });

  function endDrag() {
    canvas.classList.remove('dragging');
    var was = drag;
    drag = null;
    return was && was.moved;
  }

  canvas.addEventListener('pointerup', function (ev) {
    if (endDrag()) return;
    var m = local(ev);
    var p = pinAt(m.x, m.y);
    if (p && p !== HOME) choose(p.t === chosen ? null : p.t);
  });
  canvas.addEventListener('pointercancel', endDrag);

  // Pinch on a trackpad (the browser sends it as a wheel event with ctrlKey).
  // A plain scroll wheel still scrolls the page.
  canvas.addEventListener('wheel', function (ev) {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    if (anim) return;
    var m = local(ev);
    var lon = view.lon + (m.x - W / 2) / view.k;
    var lat = view.lat - (m.y - H / 2) / view.k;
    var k = Math.min(kMax, Math.max(kMin, view.k * Math.exp(-ev.deltaY * 0.01)));
    // Keep the point under the fingers still.
    view = clampView({ lon: lon - (m.x - W / 2) / k, lat: lat + (m.y - H / 2) / k, k: k });
    draw();
    settle();
    if (!chosen) whole.hidden = view.k <= kMin * 1.02;
  }, { passive: false });

  /* Start ------------------------------------------------------------------ */

  readColors();
  size();
  settle();
  if (window.ResizeObserver) new ResizeObserver(size).observe(wrap);
  else window.addEventListener('resize', size);
  document.addEventListener('themechange', function () { readColors(); draw(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);

  canvas.setAttribute('aria-label', 'A dot map of the places I\'ve been: ' +
    PLACES.map(function (p) { return p.name + ', ' + p.country; }).join('; ') + '.');
})();
