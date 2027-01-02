/*
 * travel.js: the globe and the story of the trips.
 *
 * The globe is drawn on a canvas, with no libraries: coastlines from land.js,
 * a faint grid, and a flat look (no shine, no spin). With no trip open it
 * shows every place I've been and every flight as a faint arc; homes are small
 * houses. Trips are worked out from places.js: places listed together, a month
 * or less apart, make one trip, listed beside the globe, newest first.
 *
 * Opening a trip turns the globe to it, draws its route in the order it was
 * traveled and names its stops. Flights are solid arcs over the shortest way
 * round, each with the plane I flew sitting on it; ground legs are dashed,
 * with a train, bus or car on them; the drive to the airport is gray and
 * dotted. Hover or tap a plane for the flight, click it to frame it. A dot opens
 * its trip; a dot of the open trip goes to that stop in the list. Photos sit in
 * the list, and open full screen only from there.
 *
 * Things move only when it says something: the globe turns so you can see where
 * you're being taken, and a route draws in the order it happened. Nothing
 * moves on its own.
 *
 * Zoomed out, places close together in one country share a ringed dot; click
 * it to zoom in. Drag to turn the globe. Zoom with + and -, a double-click (or
 * double-tap), a pinch, or Ctrl/Cmd with the scroll wheel. A plain scroll
 * still scrolls the page.
 */
(function () {
  'use strict';

  // Homes are rings, not trips: Philadelphia, plus any others in window.HOMES.
  var HOMES = (window.HOMES || (window.HOME ? [window.HOME] : [])).slice();
  HOMES.forEach(function (h) { h.home = true; });
  var PLACES = (window.PLACES || []).slice();
  // Stopovers on the way to a trip and back (airports, a city on the drive).
  // Not places I've been in the sense of the tally: no dots of their own.
  var WAYPOINTS = window.WAYPOINTS || {};
  function $(id) { return document.getElementById(id); }

  var wrap = $('map-wrap');
  var canvas = $('map');
  var ctx = canvas.getContext('2d');
  var tag = $('pin-tag');
  var whole = $('whole');
  var list = $('chapters');
  var stage = $('story');

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  /* Trips ------------------------------------------------------------------ */

  function month(when) {
    var p = String(when).split('-');
    return Number(p[0]) * 12 + (Number(p[1]) || 1) - 1;
  }

  var today = new Date();
  var thisMonth = today.getFullYear() * 12 + today.getMonth();

  // `until` (optional) is the last month of a long stay, like a summer somewhere.
  PLACES.forEach(function (p, i) { p.m = month(p.when); p.mEnd = p.until ? month(p.until) : p.m; p.i = i; });

  var trips = [];
  PLACES.forEach(function (p) {
    var key = p.trip || '';
    var t = trips[trips.length - 1];
    if (!t || t.key !== key || p.m - t.end > 1 || p.m < t.start) {
      t = { key: key, start: p.m, end: p.m, stops: [] };
      trips.push(t);
    }
    t.end = Math.max(t.end, p.mEnd);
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
    // The legs between stops, each with how I traveled it and its story.
    t.legs = [];
    // A trip whose order I don't remember (any stop marked unordered) gets no
    // route and no legs, just its places.
    t.unordered = t.stops.some(function (p) { return p.unordered; });
    for (var i = 1; i < t.stops.length && !t.unordered; i++) {
      var to = t.stops[i];
      t.legs.push({ n: i - 1, from: t.stops[i - 1], to: to, by: to.by, flight: to.flight, story: to.gettingHere || '' });
    }
    var countries = [];
    t.stops.forEach(function (p) { if (countries.indexOf(p.country) < 0) countries.push(p.country); });
    t.n = n;
    t.name = t.key || joinNames(countries);
    t.when = span(t);
    t.ahead = t.start > thisMonth;
    // Getting there from home and getting back (see `from` and `back` in places.js).
    var first = t.stops[0], last = t.stops[t.stops.length - 1];
    t.out = first.from ? way(first.from, first, first.by, first.flight) : [];
    t.back = last.back ? way([{ at: last }].concat(last.back)) : [];
  });

  // A chain of legs through stopovers: home, an airport, a city on the way.
  // Each step is { at, by }: where it reaches and how. `at` is a name from
  // window.WAYPOINTS, 'home', or a stop itself. When `end` is given the chain
  // finishes there, reached `endBy`.
  function way(steps, end, endBy, endFlight) {
    var pts = steps.map(function (s) {
      var at = s.at === 'home' ? HOMES[0] : typeof s.at === 'string' ? WAYPOINTS[s.at] : s.at;
      return { p: at, by: s.by, flight: s.flight };
    }).filter(function (s) { return s.p; });
    if (end) pts.push({ p: end, by: endBy, flight: endFlight });
    var legs = [];
    for (var i = 1; i < pts.length; i++) legs.push({ from: pts[i - 1].p, to: pts[i].p, by: pts[i].by, flight: pts[i].flight, way: true });
    return legs;
  }

  /* Planes ----------------------------------------------------------------- */

  // Seen from above, nose to the right, one unit long. Each kind is worked out
  // from a few proportions, mirrored across the fuselage: body (half its
  // width), span (half), sweep (how far back the tips sit), chord (at the
  // root), engines as [x, y, length, half-width], and props for a turboprop.
  function planePath(o) {
    var d = '', b = o.body;
    function f(n) { return Math.round(n * 1000) / 1000; }
    function M(x, y) { d += 'M' + f(x) + ' ' + f(y); }
    function L(x, y) { d += 'L' + f(x) + ' ' + f(y); }
    function Q(a, b, x, y) { d += 'Q' + f(a) + ' ' + f(b) + ' ' + f(x) + ' ' + f(y); }
    M(0.5, 0);
    Q(0.48, b, 0.38, b); L(-0.24, b); Q(-0.42, b, -0.5, 0);
    Q(-0.42, -b, -0.24, -b); L(0.38, -b); Q(0.48, -b, 0.5, 0);
    d += 'Z';
    [1, -1].forEach(function (m) {
      var r = o.root, t = r - o.sweep, tail = -0.34;
      M(r, 0); L(t, m * o.span); L(t - o.tip, m * o.span);
      L(r - o.chord, m * b); L(r - o.chord, 0); d += 'Z';
      M(tail, 0); L(tail - o.tailSweep, m * o.tail); L(tail - o.tailSweep - 0.05, m * o.tail); L(tail - 0.12, 0); d += 'Z';
      (o.engines || []).forEach(function (e) {
        M(e[0], m * (e[1] - e[3])); L(e[0], m * (e[1] + e[3])); L(e[0] - e[2], m * (e[1] + e[3])); L(e[0] - e[2], m * (e[1] - e[3])); d += 'Z';
        if (o.props) { M(e[0] + 0.03, m * (e[1] - 0.1)); L(e[0] + 0.03, m * (e[1] + 0.1)); L(e[0], m * (e[1] + 0.1)); L(e[0], m * (e[1] - 0.1)); d += 'Z'; }
      });
    });
    return d;
  }

  var PLANES = {
    plain:    { size: 21, d: planePath({ body: 0.055, span: 0.46, root: 0.14, sweep: 0.24, chord: 0.2, tip: 0.06, tail: 0.18, tailSweep: 0.08 }) },
    narrow:   { size: 22, d: planePath({ body: 0.05, span: 0.46, root: 0.13, sweep: 0.22, chord: 0.18, tip: 0.05, tail: 0.18, tailSweep: 0.08, engines: [[0.12, 0.165, 0.12, 0.03]] }) },
    wide:     { size: 27, d: planePath({ body: 0.05, span: 0.48, root: 0.16, sweep: 0.29, chord: 0.21, tip: 0.04, tail: 0.17, tailSweep: 0.09, engines: [[0.13, 0.17, 0.12, 0.034]] }) },
    quad:     { size: 30, d: planePath({ body: 0.05, span: 0.47, root: 0.18, sweep: 0.31, chord: 0.22, tip: 0.04, tail: 0.17, tailSweep: 0.09, engines: [[0.14, 0.15, 0.1, 0.026], [0.03, 0.3, 0.1, 0.026]] }) },
    regional: { size: 19, d: planePath({ body: 0.045, span: 0.39, root: 0.06, sweep: 0.17, chord: 0.17, tip: 0.05, tail: 0.15, tailSweep: 0.08, engines: [[-0.19, 0.085, 0.13, 0.028]] }) },
    prop:     { size: 21, d: planePath({ body: 0.05, span: 0.5, root: 0.1, sweep: 0.03, chord: 0.13, tip: 0.07, tail: 0.17, tailSweep: 0.02, engines: [[0.17, 0.17, 0.2, 0.026]], props: true }) }
  };

  // Which plane to draw, from whatever I typed for the aircraft.
  function planeKind(lg) {
    var a = String(lg.flight && lg.flight.aircraft || '').toUpperCase().replace(/[\s-]/g, '');
    if (!a) return 'plain';
    if (/747|A?380|A?340/.test(a)) return 'quad';
    if (/767|777|787|DREAMLINER|A?330|A?350|MD11/.test(a)) return 'wide';
    if (/ATR|DASH|DHC|Q[1-4]00|SAAB|CESSNA|TURBOPROP|TWINOTTER/.test(a)) return 'prop';
    if (/CRJ|ERJ1[34]|EMB1[34]|E1[34]5/.test(a)) return 'regional';
    if (/7[0-5]7|73[789]|A?220|A?3(18|19|20|21)|E1?[79][05]|E2|MD[89]|EMBRAER|ERJ/.test(a)) return 'narrow';
    return 'plain';
  }

  function craft(lg) {
    var f = lg.flight || {};
    return [f.airline, f.aircraft].filter(Boolean).join(' · ');
  }

  trips.forEach(function (t) {
    t.out.concat(t.legs, t.back).forEach(function (lg) {
      if (lg.by !== 'plane') return;
      lg.fly = true;
      lg.plane = PLANES[planeKind(lg)];
    });
  });
  Object.keys(PLANES).forEach(function (k) { PLANES[k].path = new Path2D(PLANES[k].d); });

  // Small icons, drawn in a 24-unit square.
  var ICONS = {
    home: 'M12 3 2.5 11.3h2.7V20.5h5v-6h3.6v6h5v-9.2h2.7Z',
    train: 'M8 2.5h8A3.5 3.5 0 0 1 19.5 6v9a3.5 3.5 0 0 1-3 3.460L18.5 21.500H15.800l-1.9-3h-3.800l-1.9 3H5.500l2-3.040A3.5 3.5 0 0 1 4.5 15V6A3.5 3.5 0 0 1 8 2.500ZM7 6v5h10V6ZM7 14.500a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0ZM14.4 14.500a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z',
    bus: 'M6 3h12a2.5 2.5 0 0 1 2.5 2.500V18H19v3h-3v-3H8v3H5v-3H3.500V5.500A2.5 2.5 0 0 1 6 3ZM6 6v6h12V6ZM6 14.800a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0ZM15.6 14.800a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z',
    car: 'M7.5 5h9a2 2 0 0 1 1.9 1.300L20 10.600a2.5 2.5 0 0 1 1.5 2.300V19h-3.300v-2H5.800v2H2.500v-6.100A2.5 2.5 0 0 1 4 10.600L5.6 6.300A2 2 0 0 1 7.5 5ZM8.2 7.3 7 10.500h10L15.8 7.300ZM5.3 13.600a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0ZM16.3 13.600a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z',
    boat: 'M10.8 2.500h2.400V6L19 8.500v4l2.5 1L19 20H5l-2.5-6.5 2.5-1v-4L10.8 6ZM7.2 10v1.700L12 9.800l4.8 1.900V10L12 8Z',
    photo: 'M4 5h16a1.5 1.5 0 0 1 1.5 1.500v11A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.500v-11A1.5 1.5 0 0 1 4 5ZM5 16.500h14l-4.7-6-3.6 4.4-2-2.200Z'
  };
  Object.keys(ICONS).forEach(function (k) { ICONS[k] = { d: ICONS[k], path: new Path2D(ICONS[k]) }; });

  /* Photos, city by city --------------------------------------------------- */

  // A photo is a file name in photos/, or { src, alt, caption }. A video is an
  // .mp4 with a still of the same name beside it (sunset.mp4, sunset.jpg).
  function shot(ph, m, mEnd) {
    if (typeof ph === 'string') ph = { src: ph };
    var src = /\/|^data:/.test(ph.src) ? ph.src : 'photos/' + ph.src, video = /\.mp4$/i.test(src);
    return { src: src, still: video ? src.replace(/\.mp4$/i, '.jpg') : src, video: video, alt: ph.alt || '', caption: ph.caption || '', m: m, mEnd: mEnd };
  }
  function cityKey(p) { return p.name + '|' + p.country; }
  var albums = {};
  PLACES.forEach(function (p) {
    p.photos = (p.photos || []).map(function (ph) { return shot(ph, p.m, p.mEnd); });
    // Every visit to a city shares one album.
    var k = cityKey(p);
    albums[k] = (albums[k] || []).concat(p.photos);
  });
  // A flight keeps its own, from out the window.
  trips.forEach(function (t) {
    t.out.concat(t.legs, t.back).forEach(function (lg) {
      lg.photos = (lg.flight && lg.flight.photos || []).map(function (ph) { return shot(ph, t.start, t.end); });
    });
  });
  function album(p) { return p.fly ? p.photos : p.name && albums[cityKey(p)] || []; }
  function title(p) { return p.fly ? (p.from.noAirport ? 'Flight to ' : p.from.name + ' to ') + p.to.name : p.name; }

  // "9 photos, 3 videos"
  function tallyOf(list) {
    var v = list.filter(function (ph) { return ph.video; }).length, n = list.length - v;
    return [n && n + (n === 1 ? ' photo' : ' photos'), v && v + (v === 1 ? ' video' : ' videos')].filter(Boolean).join(', ');
  }

  /* Countries from far away ------------------------------------------------ */

  // Zoomed out, places in the same country that sit close together (Santorini,
  // Paros and Athens) share one dot. Clicking it zooms in to show them apart.
  // Places far apart in one country (Seattle and Maui) keep their own dots.
  var CLUSTER_UNTIL = 2.2;   // clustered while zoomed in less than this times all the way out
  var NEAR = 7;              // degrees: how close places must be to share a dot
  var clusters = (function () {
    var seen = {}, groups = [];
    PLACES.forEach(function (p) {
      var key = p.name + '|' + p.country;
      if (seen[key]) return;
      seen[key] = true;
      var g = groups.filter(function (c) {
        return c.country === p.country && Math.hypot(c.places[0].lon - p.lon, c.places[0].lat - p.lat) < NEAR;
      })[0];
      if (g) g.places.push(p);
      else groups.push({ cluster: true, country: p.country, name: p.country, places: [p] });
    });
    groups.forEach(function (c) {
      c.lat = c.places.reduce(function (a, p) { return a + p.lat; }, 0) / c.places.length;
      c.lon = c.places.reduce(function (a, p) { return a + p.lon; }, 0) / c.places.length;
      c.ahead = c.places.every(function (p) { return p.t.ahead; });
    });
    return groups;
  })();

  /* The globe -------------------------------------------------------------- */

  // Everything on it is a point on a ball one unit across the radius: [x, y, z].
  // view: the longitude and latitude facing you, and r, the ball's radius in
  // pixels. North is always up.
  var W = 0, H = 0, S = 0, dpr = 1, rMin = 1, rMax = 1;
  var RAD = Math.PI / 180;
  var START = { lon: -34, lat: 36 };   // home on one side, Europe on the other
  var view = { lon: START.lon, lat: START.lat, r: 1 };
  var homeView = view;
  var colors = {};

  function vec(p) {
    var a = p.lat * RAD, o = p.lon * RAD;
    return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)];
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function between(a, b) { return Math.acos(Math.max(-1, Math.min(1, dot(a, b)))); }
  function unit(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function lonLat(v) { return { lon: Math.atan2(v[1], v[0]) / RAD, lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD }; }

  PLACES.concat(HOMES, clusters, Object.keys(WAYPOINTS).map(function (k) { return WAYPOINTS[k]; }))
    .forEach(function (p) { p.v = vec(p); });

  function readColors() {
    var cs = getComputedStyle(document.body);
    ['land', 'coast', 'pin', 'pin-glow', 'route', 'home', 'ink', 'ink-soft', 'ink-mute', 'ground', 'sea', 'sea-edge', 'grid', 'rim'].forEach(function (n) {
      colors[n] = cs.getPropertyValue('--' + n).trim();
    });
  }

  function wrapLon(lon) { return ((lon + 180) % 360 + 360) % 360 - 180; }
  // The turn of lon nearest to near, so a glide goes the short way round.
  function nearLon(lon, near) { return lon + 360 * Math.round((near - lon) / 360); }

  function clampView(v) {
    return { lon: wrapLon(v.lon), lat: Math.min(72, Math.max(-72, v.lat)), r: Math.min(rMax, Math.max(rMin, v.r)) };
  }

  // Where the camera is: the three directions right, up and toward you.
  var E = [0, 1, 0], N = [0, 0, 1], O = [1, 0, 0];
  function aim() {
    var a = view.lat * RAD, o = view.lon * RAD;
    var sa = Math.sin(a), ca = Math.cos(a), so = Math.sin(o), co = Math.cos(o);
    E = [-so, co, 0]; N = [-sa * co, -sa * so, ca]; O = [ca * co, ca * so, sa];
  }
  // A point on the canvas; z is how far it is toward you (behind when negative).
  function spot(v) {
    return { x: W / 2 + view.r * dot(v, E), y: H / 2 - view.r * dot(v, N), z: dot(v, O) };
  }

  // The view that holds a set of points: centered on the smallest circle round
  // them. A trip that goes right round the world can't all face you, so that
  // one centers on the middle of where most of it was.
  function fit(vs, room, closest) {
    var mid = [0, 0, 0];
    vs.forEach(function (v) { mid = [mid[0] + v[0], mid[1] + v[1], mid[2] + v[2]]; });
    mid = unit(mid);
    var c = mid, far = 0;
    for (var n = 1; n <= 80; n++) {
      var worst = vs[0], wd = -1;
      vs.forEach(function (v) { var d = between(c, v); if (d > wd) { wd = d; worst = v; } });
      c = unit([c[0] + (worst[0] - c[0]) / (n + 1), c[1] + (worst[1] - c[1]) / (n + 1), c[2] + (worst[2] - c[2]) / (n + 1)]);
    }
    vs.forEach(function (v) { far = Math.max(far, between(c, v)); });
    if (far > 80 * RAD) { c = mid; far = Math.PI / 2; }
    var ll = lonLat(c);
    return clampView({ lon: ll.lon, lat: ll.lat, r: Math.min(S * room / Math.max(Math.sin(far), 0.01), S * closest) });
  }

  function fitTrip(t) {
    var pts = t.stops.map(function (p) { return p.v; });
    // A trip to one place frames the way there too, so the line home shows.
    if (t.stops.every(function (p) { return p.name === t.stops[0].name; })) {
      t.out.concat(t.back).forEach(function (lg) { pts.push(lg.from.v, lg.to.v, lg.pts[lg.pts.length >> 1]); });
    }
    // Never so close that you can't tell where in the world you are.
    return fit(pts.map(unit), 0.34, 2.1);
  }

  function size() {
    var r = wrap.getBoundingClientRect(), was = S, home = !was || atHome();
    if (was && Math.abs(r.width - W) < 1 && Math.abs(r.height - H) < 1) return;
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    S = Math.min(W, H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    rMin = S * 0.475;
    rMax = S * 7;
    homeView = clampView({ lon: START.lon, lat: START.lat, r: rMin });
    // Keep whatever you were looking at, at the new size.
    view = home ? homeView : clampView({ lon: view.lon, lat: view.lat, r: view.r * S / was });
    draw();
  }

  /* Land ------------------------------------------------------------------- */

  // The outlines, as [lon, lat] rings.
  var OUTLINES = String(window.LAND || '').split(';').map(function (ring) {
    var n = ring.split(','), px = 0, py = 0, out = [];
    for (var i = 0; i + 1 < n.length; i += 2) { px += +n[i]; py += +n[i + 1]; out.push([px / 100, py / 100]); }
    return out;
  });

  // The fill. Land is cut into tiles of 20 degrees, so each piece is small: one
  // that's out of sight is skipped, and one crossing the edge of the ball just
  // has its far points slid onto the edge. (Whole continents can't be done that
  // way: at some angles they wrap round the back and land and sea swap over.)
  // Tiles overlap by a hair so no seams show.
  var TILES = (function () {
    var STEP = 20, LAP = 0.03, out = [];
    // The part of a ring on one side of a line: axis 0 is longitude, 1 latitude.
    function side(ring, axis, at, keep) {
      var res = [];
      for (var i = 0; i < ring.length; i++) {
        var a = ring[i], b = ring[(i + 1) % ring.length], ina = (a[axis] - at) * keep >= 0, inb = (b[axis] - at) * keep >= 0;
        if (ina) res.push(a);
        if (ina !== inb) {
          var t = (at - a[axis]) / (b[axis] - a[axis]), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          c[axis] = at;
          res.push(c);
        }
      }
      return res;
    }
    OUTLINES.forEach(function (ring) {
      for (var lo = -180; lo < 180; lo += STEP) {
        var strip = side(side(ring, 0, lo - LAP, 1), 0, lo + STEP + LAP, -1);
        if (strip.length < 3) continue;
        for (var la = -90; la < 90; la += STEP) {
          var piece = side(side(strip, 1, la - LAP, 1), 1, la + STEP + LAP, -1);
          if (piece.length < 3) continue;
          // Long straight edges get points along them, so they curve.
          var pts = [];
          piece.forEach(function (p, i) {
            var q = piece[(i + 1) % piece.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2));
            for (var k = 0; k < n; k++) pts.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
          });
          out.push(shape(pts));
        }
      }
    });
    return out;
  })();

  // The coast: the same outlines as lines, without the cuts along the date line.
  var COAST = OUTLINES.map(function (ring) {
    var sh = shape(ring);
    sh.cut = ring.map(function (p, i) {
      var q = ring[i ? i - 1 : ring.length - 1];
      return Math.abs(p[0]) === 180 && p[0] === q[0] || p[1] === -90;
    });
    return sh;
  });

  // Points on the ball, with the circle that holds them, at three levels of
  // detail. Each level is worked out once, so the coast holds still as it turns.
  function shape(ring) {
    var vs = ring.map(function (p) { return vec({ lon: p[0], lat: p[1] }); });
    var mid = unit(vs.reduce(function (a, v) { return [a[0] + v[0], a[1] + v[1], a[2] + v[2]]; }, [0, 0, 0])), far = 0;
    vs.forEach(function (v) { far = Math.max(far, between(mid, v)); });
    var levels = [0, 0.0012, 0.003].map(function (gap) {
      var keep = [], last = null;
      vs.forEach(function (v, i) {
        if (last && gap && i < vs.length - 1 && Math.hypot(v[0] - last[0], v[1] - last[1], v[2] - last[2]) < gap) return;
        keep.push(i); last = v;
      });
      return keep;
    });
    var xyz = new Float32Array(vs.length * 3);
    vs.forEach(function (v, i) { xyz.set(v, i * 3); });
    return { xyz: xyz, mid: mid, far: far, levels: levels };
  }

  function drawBall() {
    var cx = W / 2, cy = H / 2, r = view.r;
    var g = ctx.createRadialGradient(cx, cy, r * 0.35, cx, cy, r);
    g.addColorStop(0, colors.sea);
    g.addColorStop(1, colors['sea-edge']);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    // Lines of latitude and longitude, every 30 degrees (10 up close).
    var step = r > S * 1.6 ? 10 : 30;
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (var lo = -180; lo < 180; lo += step) trace(function (t) { return { lon: lo, lat: -80 + 160 * t }; });
    for (var la = -90 + step; la < 90; la += step) trace(function (t) { return { lon: 360 * t, lat: la }; });
    ctx.stroke();

    var ex = E[0], ey = E[1], nx = N[0], ny = N[1], nz = N[2], ox = O[0], oy = O[1], oz = O[2];
    var level = r > 1100 ? 0 : r > 420 ? 1 : 2, reach = Math.min(Math.PI / 2, Math.hypot(W, H) / 2 / r > 1 ? 9 : Math.asin(Math.hypot(W, H) / 2 / r));
    ctx.beginPath();
    TILES.forEach(function (tile) {
      if (tile.far * r < 0.7 || between(tile.mid, O) - tile.far > reach) return;
      var a = tile.xyz, ids = tile.levels[level];
      for (var n = 0; n < ids.length; n++) {
        var i = ids[n] * 3, X = a[i], Y = a[i + 1], Z = a[i + 2];
        var u = X * ex + Y * ey, v = X * nx + Y * ny + Z * nz;
        if (X * ox + Y * oy + Z * oz < 0) { var l = Math.sqrt(u * u + v * v) || 1; u /= l; v /= l; }
        if (n) ctx.lineTo(cx + u * r, cy - v * r); else ctx.moveTo(cx + u * r, cy - v * r);
      }
      ctx.closePath();
    });
    ctx.fillStyle = colors.land;
    ctx.fill();

    ctx.beginPath();
    COAST.forEach(function (ring) {
      if (ring.far * r < 0.7 || between(ring.mid, O) - ring.far > reach) return;
      var a = ring.xyz, ids = ring.levels[level], on = false;
      for (var n = 0; n <= ids.length; n++) {
        var id = ids[n % ids.length], i = id * 3, X = a[i], Y = a[i + 1], Z = a[i + 2];
        var seen = X * ox + Y * oy + Z * oz > 0;
        if (seen) {
          var sx = cx + (X * ex + Y * ey) * r, sy = cy - (X * nx + Y * ny + Z * nz) * r;
          if (on && !ring.cut[id]) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        }
        on = seen;
      }
    });
    ctx.strokeStyle = colors.coast;
    ctx.lineWidth = 0.9;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = colors.rim;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }

  function trace(at) {
    var on = false;
    for (var n = 0; n <= 72; n++) {
      var s = spot(vec(at(n / 72)));
      if (s.z > 0) { if (on) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }
      on = s.z > 0;
    }
  }

  /* Legs ------------------------------------------------------------------- */

  var chosen = null;   // the trip on show
  var hovered = null;  // the place or flight under the pointer (or in the list)
  var lit = null;      // the closed trip being pointed at in the list
  var route = 0;       // how much of the chosen trip's route is drawn, 0 to 1
  var litLeg = null;   // the leg pointed at in the list

  // Each leg takes the shortest way over the ball. Flights lift off it a
  // little in the middle; everything else stays on the ground.
  function lay(lg) {
    var a = lg.from.v, b = lg.to.v, ang = lg.ang = between(a, b);
    var n = Math.max(16, Math.ceil(ang / RAD)), sin = Math.sin(ang) || 1, lift = lg.fly ? Math.min(0.1, ang * 0.07) : 0;
    lg.pts = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, p = Math.sin((1 - t) * ang) / sin, q = Math.sin(t * ang) / sin, h = 1 + lift * Math.sin(Math.PI * t);
      if (ang < 1e-6) { p = 1; q = 0; }
      lg.pts.push([(a[0] * p + b[0] * q) * h, (a[1] * p + b[1] * q) * h, (a[2] * p + b[2] * q) * h]);
    }
    lg.miles = Math.round(ang * 3958.8);
  }
  trips.forEach(function (t) { t.out.concat(t.legs, t.back).forEach(function (lg) { lay(lg); lg.rest = lg.fly && lg.way ? 0.38 : 0.5; }); });

  // A leg on the canvas: its points, and which of them you can see (in front,
  // or lifted clear of the edge).
  function onCanvas(lg) {
    return lg.pts.map(function (v) {
      var s = spot(v);
      s.seen = s.z > 0 || Math.hypot(s.x - W / 2, s.y - H / 2) > view.r;
      return s;
    });
  }

  function strokeLeg(pts, f) {
    var last = (pts.length - 1) * f, on = false;
    ctx.beginPath();
    for (var i = 0; i < pts.length && i <= last + 1; i++) {
      var p = pts[i];
      if (i > last) {
        var k = last - (i - 1), q = pts[i - 1];
        if (k <= 0) break;
        p = { x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k, seen: p.seen };
      }
      if (p.seen) { if (on) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
      on = p.seen;
    }
    ctx.stroke();
  }

  // A point `rest` of the way along the part of a leg in view, with the
  // direction it's heading; null when too little shows to mark.
  function along(pts, rest, least) {
    var best = null, run = null, pad = 14;
    pts.forEach(function (p, i) {
      if (p.seen && p.x > pad && p.x < W - pad && p.y > pad && p.y < H - pad) {
        if (run) { run.len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); run.b = i; } else run = { a: i, b: i, len: 0 };
        if (!best || run.len > best.len) best = run;
      } else run = null;
    });
    if (!best || best.len < least) return null;
    var u = best.a + (best.b - best.a) * rest, i = Math.min(best.b - 1, Math.floor(u)), k = u - i, p = pts[i], q = pts[i + 1];
    return { u: u / (pts.length - 1), x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, ang: Math.atan2(q.y - p.y, q.x - p.x) };
  }

  // Settle where a trip's planes and icons sit, for the view it's about to have.
  // They keep that place on the line while the globe is turned by hand.
  function park(t, to) {
    var was = view;
    view = to;
    aim();
    t.out.concat(t.legs, t.back).forEach(function (lg) {
      var rest = lg.fly && lg.way ? 0.38 : 0.5, m = along(onCanvas(lg), rest, lg.fly ? 44 : 54);
      lg.rest = m ? m.u : rest;
    });
    view = was;
    aim();
  }

  // Where a leg's plane or icon is now, or null when it's out of sight or the
  // leg is too short on the screen to hold one.
  function mark(lg, pts) {
    var u = lg.rest * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(u)), k = u - i, p = pts[i], q = pts[i + 1];
    if (!p.seen || !q.seen || lg.ang * view.r < (lg.fly ? 44 : 54)) return null;
    return { u: lg.rest, x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, ang: Math.atan2(q.y - p.y, q.x - p.x) };
  }

  // The route draws in the order it happened: the way there, the trip, the
  // way home. Planes and icons go on after, on top of every line.
  var spots = [];      // planes on the globe now: { lg, x, y }
  function drawRoute(t, amount, ghost) {
    if (amount <= 0) return;
    var ink = ghost == null ? 1 : ghost;   // a trip being left fades out
    var all = t.out.concat(t.legs, t.back), total = 0, marks = [];
    all.forEach(function (lg) { total += lg.ang; });
    var left = amount >= 1 ? Infinity : total * amount;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    all.forEach(function (lg) {
      if (left <= 0) return;
      var f = lg.ang ? Math.min(1, left / lg.ang) : 1, pts = onCanvas(lg), on = litLeg === lg;
      left -= lg.ang;
      var road = lg.way && !lg.fly;    // the drive to the airport, quiet and gray
      ctx.globalAlpha = ink * (t.ahead ? 0.7 : 1) * (litLeg && !on ? 0.3 : 1);
      ctx.strokeStyle = road ? colors.home : colors.route;
      ctx.lineWidth = on ? 2.6 : lg.fly ? 1.6 : road ? 1.2 : 1.7;
      ctx.setLineDash(lg.fly ? [] : road ? [1.5, 4] : [5, 5]);
      strokeLeg(pts, f);
      var m = mark(lg, pts);
      if (m && m.u <= f && (lg.fly || ICONS[lg.by])) marks.push({ lg: lg, m: m, a: ctx.globalAlpha });
    });
    ctx.setLineDash([]);
    marks.forEach(function (k) {
      ctx.globalAlpha = k.a;
      if (k.lg.fly) { drawPlane(k.lg, k.m); if (ghost == null) spots.push({ lg: k.lg, x: k.m.x, y: k.m.y }); }
      else if (taken.some(function (q) { return Math.abs(q[0] + 12 - k.m.x) < 20 && Math.abs(q[1] + 12 - k.m.y) < 20; })) return;
      else drawBadge(k.lg.by, k.m.x, k.m.y, k.lg.way ? colors.home : colors.route);
      if (ghost == null) taken.push([k.m.x - 12, k.m.y - 12, 24, 24]);
    });
    ctx.globalAlpha = ink * (litLeg ? 0.3 : 0.8);
    ctx.fillStyle = colors.home;
    t.out.concat(t.back).forEach(function (lg) {
      [lg.from, lg.to].forEach(function (p) {
        var s = spot(p.v);
        if (p.home || p.t || s.z < 0) return;
        ctx.beginPath(); ctx.arc(s.x, s.y, 2.4, 0, Math.PI * 2); ctx.fill();
      });
    });
    ctx.restore();
  }

  function drawPlane(lg, m) {
    var on = litLeg === lg, s = lg.plane.size * (on ? 1.2 : 1);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.ang);
    ctx.scale(s, s);
    // A gap in the line around the plane, in the color of the sea.
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5 / s;
    ctx.strokeStyle = colors.ground;
    ctx.stroke(lg.plane.path);
    ctx.fillStyle = on ? colors.pin : colors.ink;
    ctx.fill(lg.plane.path);
    ctx.restore();
  }

  function drawIcon(name, cx, cy, s, color) {
    ctx.save();
    ctx.translate(cx - s / 2, cy - s / 2);
    ctx.scale(s / 24, s / 24);
    ctx.fillStyle = color;
    ctx.fill(ICONS[name].path, 'evenodd');
    ctx.restore();
  }

  function drawBadge(name, cx, cy, color) {
    ctx.beginPath(); ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
    ctx.fillStyle = colors.ground; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = color; ctx.stroke();
    drawIcon(name, cx, cy, 11, color);
  }

  // With no trip open: every flight I've taken, as faint arcs.
  var flown = [];
  (function () {
    var seen = {};
    trips.forEach(function (t) {
      if (t.ahead) return;
      t.out.concat(t.legs, t.back).forEach(function (lg) {
        var key = [lg.from.name, lg.to.name].sort().join('|');
        if (lg.fly && !seen[key]) { seen[key] = true; flown.push(lg); }
      });
    });
  })();

  /* The numbers under the title -------------------------------------------- */

  (function () {
    var countries = [], seen = [], flights = 0, miles = 0;
    PLACES.forEach(function (p) {
      if (p.t.ahead) return;
      // Coming back to a place doesn't make it a new one.
      if (seen.indexOf(cityKey(p)) < 0) seen.push(cityKey(p));
      if (countries.indexOf(p.country) < 0) countries.push(p.country);
    });
    // Countries I have a home in count too (the Canada home).
    HOMES.forEach(function (h) { if (h.country && countries.indexOf(h.country) < 0) countries.push(h.country); });
    trips.forEach(function (t) {
      if (t.ahead) return;
      t.out.concat(t.legs, t.back).forEach(function (lg) { if (lg.fly) { flights++; miles += lg.miles; } });
    });
    $('tally').textContent = '';   // the same labels, waiting for their numbers
    [[countries.length, 'countries'], [seen.length, 'places'], [flights, 'flights mapped'],
      [(Math.round(miles / 100) * 100).toLocaleString('en-US'), 'miles by air']].forEach(function (n) {
      var d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = n[1]; dd.textContent = n[0];
      d.appendChild(dt); d.appendChild(dd);
      $('tally').appendChild(d);
    });
  })();

  /* Places ----------------------------------------------------------------- */

  // dim runs from 0 (part of what's on show) to 1 (in the background).
  function drawPin(p, dim) {
    dim = +dim;
    var s = spot(p.v);
    if (s.z < 0.02) return;
    var big = p === hovered, r = big ? 5.5 : 4 - dim;
    if (dim < 1) {
      ctx.globalAlpha = 1 - dim;
      var g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3.4);
      g.addColorStop(0, colors['pin-glow']);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      if (dim < 0.5) taken.push([s.x - 6, s.y - 6, 12, 12]);
    }
    ctx.globalAlpha = 1 - 0.6 * dim;
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    if (p.t.ahead) { ctx.lineWidth = 1.6; ctx.strokeStyle = colors.pin; ctx.stroke(); }
    else { ctx.fillStyle = colors.pin; ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // Homes are little houses.
  function drawHome(h) {
    var s = spot(h.v);
    if (s.z < 0.02) return;
    ctx.globalAlpha = chosen && !(chosen.out.length || chosen.back.length) ? 0.4 : 1;
    ctx.beginPath(); ctx.arc(s.x, s.y, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = colors.ground; ctx.fill();
    drawIcon('home', s.x, s.y, hovered === h ? 16 : 13.5, hovered === h ? colors.ink : colors.home);
    ctx.globalAlpha = 1;
    taken.push([s.x - 8, s.y - 8, 16, 16]);
  }

  function clustered() { return !chosen && !lit && view.r < rMin * CLUSTER_UNTIL; }

  // A country dot: a pin with a thin ring around it, saying there's more inside.
  function drawCluster(c) {
    if (c.places.length === 1) { drawPin(c.places[0], false); return; }
    var s = spot(c.v);
    if (s.z < 0.02) return;
    drawPin({ v: c.v, t: { ahead: c.ahead } }, false);
    ctx.beginPath(); ctx.arc(s.x, s.y, hovered === c ? 10.5 : 8.5, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = colors.pin;
    ctx.globalAlpha = 0.7;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function openCluster(c) {
    setHover(null);
    var to = fit(c.places.map(function (p) { return p.v; }), 0.25, 5);
    to.r = Math.max(to.r, rMin * CLUSTER_UNTIL * 1.2);
    glide(clampView(to), false, 800);
  }

  // Names beside the open trip's stops, wherever there's room. `taken` holds
  // the boxes already used by pins, planes and other names.
  var taken = [];
  function drawNames(t, ink) {
    if (ink <= 0) return;
    var done = {}, list = [];
    t.stops.forEach(function (p) { list.push({ p: p, stop: true }); });
    t.out.concat(t.back).forEach(function (lg) { [lg.from, lg.to].forEach(function (p) { if (!p.home && !p.t) list.push({ p: p }); }); });
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    list.forEach(function (it) {
      var p = it.p, s = spot(p.v);
      if (done[p.name] || s.z < 0.08 || s.x < 0 || s.x > W || s.y < 0 || s.y > H || p === hovered) return;
      done[p.name] = true;
      ctx.font = (it.stop ? '500 12px ' : '400 11px ') + '"IBM Plex Mono", ui-monospace, Menlo, monospace';
      var pics = it.stop && album(p).length ? 17 : 0;
      var w = ctx.measureText(p.name).width + pics, h = 16;
      var at = [[s.x + 10, s.y - 8], [s.x - 10 - w, s.y - 8], [s.x - w / 2, s.y - 26], [s.x - w / 2, s.y + 10], [s.x + 8, s.y - 22], [s.x + 8, s.y + 6], [s.x - 8 - w, s.y - 22], [s.x - 8 - w, s.y + 6]]
        .map(function (b, n) { b.n = n; return b; })
        .sort(function (a, b) { return (b.n === p.side) - (a.n === p.side) || a.n - b.n; })
        .filter(function (b) {
          return b[0] > 4 && b[0] + w < W - 4 && b[1] > 4 && b[1] + h < H - 4 && taken.every(function (q) {
            return b[0] + w + 2 < q[0] || b[0] - 2 > q[0] + q[2] || b[1] + h < q[1] || b[1] > q[1] + q[3];
          });
        })[0];
      if (!at) return;
      p.side = at.n;
      taken.push([at[0], at[1], w, h]);
      ctx.globalAlpha = ink * (litLeg && litLeg.from !== p && litLeg.to !== p ? 0.35 : 1);
      ctx.strokeStyle = colors.ground;
      ctx.lineWidth = 4;
      ctx.strokeText(p.name, at[0], at[1] + 8);
      ctx.fillStyle = it.stop ? colors.ink : colors['ink-mute'];
      ctx.fillText(p.name, at[0], at[1] + 8);
      if (pics) drawIcon('photo', at[0] + w - 6, at[1] + 8, 13, colors.route);
      ctx.globalAlpha = 1;
    });
  }

  // Fingers and wheels report faster than the screen draws: one draw per frame.
  var queued = 0;
  function redraw() {
    if (!queued) queued = requestAnimationFrame(function () { queued = 0; draw(); settle(); });
  }

  // A hand on the globe stops it turning by itself; a route half drawn is finished.
  function hold() {
    if (!anim) return;
    cancelAnimationFrame(anim.raf);
    anim = null;
    route = chosen ? 1 : 0;
    was = null;
  }

  // Going from one trip to another (or to the whole globe), what was on show
  // fades out while the globe starts to turn, instead of blinking off.
  var was = null;        // { t: the trip being left, or null for the whole globe, amount, k: 0 to 1, at }
  var HANDOVER = 280;
  function leaveFrom(t, amount) { was = reduced ? null : { t: t, amount: amount, k: 0, at: 0 }; }

  function draw() {
    aim();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    spots = [];
    taken = [];
    drawBall();
    var focus = chosen || lit, k = was ? was.k : 1;
    if (was && was.t && was.t !== focus) drawRoute(was.t, was.amount, 1 - k);
    var faint = focus ? (was && !was.t ? 1 - k : 0) : k;
    if (faint > 0) {
      ctx.strokeStyle = colors.route;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.42 * faint;
      flown.forEach(function (lg) { strokeLeg(onCanvas(lg), 1); });
      ctx.globalAlpha = 1;
    }
    if (focus) {
      PLACES.forEach(function (p) { if (p.t !== focus) drawPin(p, was && (!was.t || was.t === p.t) ? k : 1); });
      drawRoute(focus, chosen ? route : 1);
      HOMES.forEach(drawHome);
      focus.stops.forEach(function (p) { drawPin(p, was && was.t ? 1 - k : 0); });
      drawNames(focus, chosen ? Math.min(1, route * 2.5) : 1);
    } else {
      HOMES.forEach(drawHome);
      if (clustered()) clusters.forEach(drawCluster);
      else PLACES.forEach(function (p) { drawPin(p, was && was.t && was.t !== p.t ? 1 - k : 0); });
    }
    placeTag();
  }

  /* Motion ----------------------------------------------------------------- */

  var anim = null;

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // Turn to a view: the ball turns evenly, zoom moves in log space so it feels
  // even, and the route (if any) draws in over the last part.
  function glide(to, withRoute, ms) {
    if (anim) cancelAnimationFrame(anim.raf);
    var from = { lon: view.lon, lat: view.lat, r: view.r };
    to = { lon: nearLon(to.lon, from.lon), lat: to.lat, r: to.r };
    var dist = Math.abs(Math.log(to.r / from.r)) + Math.hypot(to.lon - from.lon, to.lat - from.lat) / 60;
    var dur = reduced ? 0 : (ms || Math.min(1250, 650 + dist * 240));
    var t0 = performance.now();
    route = withRoute ? 0 : route;
    anim = { raf: 0 };
    function frame(now) {
      var t = dur ? Math.max(0, Math.min(1, (now - t0) / dur)) : 1, e = ease(t);
      view = {
        lon: from.lon + (to.lon - from.lon) * e,
        lat: from.lat + (to.lat - from.lat) * e,
        r: Math.exp(Math.log(from.r) + (Math.log(to.r) - Math.log(from.r)) * e)
      };
      if (withRoute) route = reduced ? 1 : Math.max(0, Math.min(1, (t - 0.45) / 0.55));
      if (was) { was.at = was.at || now; was.k = Math.max(0, Math.min(1, (now - was.at) / HANDOVER)); if (was.k >= 1 || t >= 1) was = null; }
      draw();
      if (t < 1) anim.raf = requestAnimationFrame(frame);
      else { anim = null; view.lon = wrapLon(view.lon); settle(); }
    }
    anim.raf = requestAnimationFrame(frame);
  }

  function atHome() {
    return !chosen && Math.abs(view.r / homeView.r - 1) < 0.01 &&
      Math.abs(nearLon(view.lon, homeView.lon) - homeView.lon) < 0.5 && Math.abs(view.lat - homeView.lat) < 0.5;
  }

  function settle() {
    whole.hidden = atHome();
    canvas.classList.add('can-drag');
    zoomIn.disabled = view.r >= rMax * 0.99;
    zoomOut.disabled = view.r <= rMin * 1.01;
  }

  /* Choosing a trip ------------------------------------------------------- */

  // The trips sit beside the map, newest first, one line each. Opening one
  // unfolds its stops and stories and sends the map there to draw its route;
  // opening another closes the first. Nothing moves on its own while you scroll.
  var chapters = [];

  function choose(t, fromMap) {
    if (!t || chosen === t) { showAll(); return; }
    leaveFrom(chosen, chosen ? route : 1);
    chosen = t;
    litLeg = null;
    lit = null;
    if (hovered && hovered.t !== t) setHover(null);
    if (PHONE.matches) bringUp(t, fromMap);
    else {
      var top = t.chapter.getBoundingClientRect().top;
      fold();
      // Closing the trip above would pull this one away from under your finger.
      window.scrollBy(0, t.chapter.getBoundingClientRect().top - top);
      if (fromMap) t.chapter.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
    var to = fitTrip(t);
    park(t, to);
    glide(to, true);
  }

  function showAll() {
    var t = chosen;
    if (t) leaveFrom(t, route);
    chosen = null;
    litLeg = null;
    setHover(null);
    if (t) {
      arrive();
      // The trip folds away where you left it, or right under the globe if its
      // heading had scrolled off.
      var top = t.chapter.getBoundingClientRect().top, edge = PHONE.matches ? underGlobe() : 0;
      fold();
      window.scrollBy(0, t.chapter.getBoundingClientRect().top - Math.max(top, edge));
      if (!reduced && pane.animate) pane.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
    route = 0;
    glide(homeView, false);
  }

  // The list as it should be: the chosen trip open, the others one line each.
  function fold() {
    chapters.forEach(function (c) {
      var on = c.t === chosen;
      if (on && c.body.hidden && !reduced && c.body.animate) c.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
      c.el.classList.toggle('is-on', on);
      c.body.hidden = !on;
      c.head.setAttribute('aria-expanded', String(on));
    });
  }

  /* On a phone: the globe above, the trip right under it ------------------ */

  // One thing moves the page at a time, and a finger on it always wins.
  var pane = $('pane'), scrolling = 0, waiting = 0;
  // The globe sticks under the bar with the way home: how far down it sits, and where it ends.
  var atlas = stage.querySelector('.atlas');
  function overGlobe() { return parseFloat(getComputedStyle(atlas).top) || 0; }
  function underGlobe() { return overGlobe() + atlas.offsetHeight; }

  function slideTo(y, ms) {
    cancelAnimationFrame(scrolling);
    y = Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
    var from = window.scrollY, t0 = performance.now();
    if (reduced || !ms || Math.abs(y - from) < 2) { window.scrollTo(0, y); return; }
    (function step(now) {
      var t = Math.max(0, Math.min(1, (now - t0) / ms));
      window.scrollTo(0, from + (y - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) scrolling = requestAnimationFrame(step);
    })(t0);
  }

  // Finish a hand-over that's still under way.
  function arrive() {
    cancelAnimationFrame(scrolling);
    clearTimeout(waiting);
    waiting = 0;
    pane.classList.remove('is-away');
  }
  ['touchstart', 'wheel'].forEach(function (n) {
    window.addEventListener(n, function () { cancelAnimationFrame(scrolling); }, { passive: true });
  });

  function bringUp(t, fromMap) {
    arrive();
    if (!fromMap) {
      // Picked in the list: its line is under your finger, so it slides up from there.
      var top = t.chapter.getBoundingClientRect().top;
      fold();
      window.scrollBy(0, t.chapter.getBoundingClientRect().top - top);
      slideTo(window.scrollY + top - underGlobe(), 420);
      return;
    }
    // Picked on the globe: it could be anywhere in the list. Rather than fling
    // the list past, fade it, bring the globe up if it isn't yet, and fade back
    // in on the trip.
    var up = window.scrollY + stage.getBoundingClientRect().top - overGlobe(), rise = Math.max(0, up - window.scrollY);
    if (rise > 2) slideTo(up, 420);
    pane.classList.add('is-away');
    waiting = setTimeout(function () {
      waiting = 0;
      cancelAnimationFrame(scrolling);
      fold();
      window.scrollTo(0, window.scrollY + t.chapter.getBoundingClientRect().top - underGlobe());
      pane.classList.remove('is-away');
    }, reduced ? 0 : rise > 2 ? 430 : 130);
  }

  // Go to a stop or a flight in the open trip's list.
  function showInList(p) {
    if (!p.jel) return;
    if (waiting) return;             // the trip is only just opening: it starts at its top
    if (PHONE.matches) slideTo(window.scrollY + p.jel.getBoundingClientRect().top - underGlobe() - 14, 380);
    else p.jel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }

  // Turn to one place, or frame one leg.
  function focusPlace(p) {
    glide(clampView({ lon: p.lon, lat: p.lat, r: Math.max(view.r, S * 2.4) }), false, 800);
  }

  function focusLeg(lg) {
    var to = fit([lg.from.v, lg.to.v, unit(lg.pts[lg.pts.length >> 1])], 0.32, 4);
    if (chosen) park(chosen, to);
    glide(to, false, 800);
  }

  /* Chapters: each trip, stop by stop ------------------------------------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function story(text) {
    var box = el('div', 'j-story');
    String(text).split(/\n\s*\n/).forEach(function (para) {
      if (para.trim()) box.appendChild(el('p', null, para.trim()));
    });
    return box;
  }

  // Photos of a stop or a flight, each opening the album: up to four in the list
  // on a wide screen; on a phone all of them, in one row you can swipe.
  var SHOWN = 4;
  function photos(p) {
    var box = el('div', 'j-photos' + (p.photos.length > 1 ? ' is-many' : '') + (p.photos.length === 3 ? ' is-three' : ''));
    p.photos.forEach(function (ph, i) {
      var b = el('button', 'j-photo' + (i >= SHOWN ? ' is-extra' : ''));
      b.type = 'button';
      var more = p.photos.length - SHOWN;
      var last = i === SHOWN - 1 && more > 0;
      b.setAttribute('aria-label', last ? title(p) + ', 4 and ' + more + ' more' : (ph.video ? 'Video: ' : '') + (ph.alt || ph.caption || title(p) + ', ' + (i + 1)));
      var img = el('img');
      img.src = ph.still; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      b.appendChild(img);
      if (ph.video) b.appendChild(svgIcon('M8 5v14l11-7Z', '0 0 24 24', 'j-play'));
      if (last) b.appendChild(el('span', 'j-more', '+' + more));
      b.addEventListener('click', function () { openAlbum(p, ph, b); });
      box.appendChild(b);
    });
    return box;
  }

  var NS = 'http://www.w3.org/2000/svg';
  function svgIcon(d, box, cls) {
    var svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', box);
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', d);
    path.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(path);
    return svg;
  }

  // One leg in the list. A flight reads like a line on an airport board: from,
  // the plane, to, how far, then the airline and aircraft I know. Anything on
  // the ground is just its icon and how I went.
  var GROUND = { car: 'Drive', train: 'Train', bus: 'Bus', boat: 'Boat', walk: 'On foot' };
  function miles(lg) {
    return lg.from.noAirport || lg.to.noAirport ? '' : lg.miles.toLocaleString('en-US') + ' mi';
  }
  function legRow(t, lg) {
    var li = el('li', 'j-leg' + (lg.fly ? ' is-flight' : '') + (lg.way ? ' is-way' : ''));
    var b = el('button', 'j-ride');
    b.type = 'button';
    var words = lg.from.name + ' to ' + (lg.to.home ? 'home' : lg.to.name);
    if (lg.fly) {
      if (lg.from.noAirport) words = 'to ' + lg.to.name;
      b.setAttribute('aria-label', ['Flight ' + words, miles(lg), craft(lg)].filter(Boolean).join(', '));
      var line = el('span', 'f-line');
      line.appendChild(end(lg.from));
      var track = el('span', 'f-track');
      track.appendChild(svgIcon(lg.plane.d, '-0.52 -0.52 1.04 1.04', 'f-plane'));
      line.appendChild(track);
      line.appendChild(end(lg.to));
      b.appendChild(line);
      var facts = el('span', 'f-facts');
      facts.appendChild(el('span', null, craft(lg)));
      facts.appendChild(el('span', 'f-miles', miles(lg)));
      if (craft(lg) || miles(lg)) b.appendChild(facts);
    } else {
      b.setAttribute('aria-label', (GROUND[lg.by] ? GROUND[lg.by] + ', ' : '') + words);
      if (ICONS[lg.by]) b.appendChild(svgIcon(ICONS[lg.by].d, '0 0 24 24', 'j-icon'));
      // On the way to or from home the row says where; between stops the
      // names above and below already do.
      var label = GROUND[lg.by] || '';
      if (lg.way) label = (label || 'On') + (lg.to.home ? ' home' : ' to ' + lg.to.name);
      b.appendChild(el('span', 'j-mode', label || words));
    }
    rides(b, t, lg);
    li.appendChild(b);
    lg.jel = li;
    if (lg.photos.length) li.appendChild(photos(lg));
    if (lg.story && lg.story.trim()) li.appendChild(story(lg.story));
    return li;
  }

  // An end of a flight: the airport code when I know it, or the city. A stop
  // with no airport of its own (and I haven't said which I used) says neither.
  function end(p) {
    if (p.noAirport) return el('span', 'f-code is-name is-unsure', 'Flight');
    return el('span', p.code ? 'f-code' : 'f-code is-name', p.code || p.name);
  }

  // Pointing at a leg in the list lights it on the map; clicking frames it.
  function pointed(b, on, off) {   // a tap also sends mouseenter, and would leave things lit
    b.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') on(); });
    b.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') off(); });
  }
  function rides(b, t, lg) {
    function on() { if (chosen !== t) return; if (lg.fly) setHover(lg); else { litLeg = lg; draw(); } }
    function off() { if (hovered === lg) setHover(null); else if (litLeg === lg) { litLeg = null; draw(); } }
    pointed(b, on, off);
    b.addEventListener('focus', on);
    b.addEventListener('blur', off);
    b.addEventListener('click', function () { if (chosen !== t) choose(t); ride(lg); });
  }

  function ride(lg) {
    if (lg.fly) setHover(lg);
    focusLeg(lg);
  }

  function itinerary(t) {
    var list = el('ol', 'itinerary');
    t.out.forEach(function (lg) { list.appendChild(legRow(t, lg)); });
    t.stops.forEach(function (p, i) {
      if (i > 0 && t.legs.length) list.appendChild(legRow(t, t.legs[i - 1]));
      var si = el('li', 'j-stop' + (i === 0 || i === t.stops.length - 1 ? ' is-end' : ''));
      var sb = el('button', 'j-place');
      sb.type = 'button';
      sb.appendChild(el('span', 'j-city', p.name));
      if (p.area) sb.appendChild(el('span', 'j-area', p.area));
      pointed(sb, function () { setHover(p); }, function () { if (hovered === p) setHover(null); });
      sb.addEventListener('click', function () { if (chosen !== t) choose(t); setHover(p); focusPlace(p); });
      si.appendChild(sb);
      if (p.story && p.story.trim()) si.appendChild(story(p.story));
      if (p.photos.length) si.appendChild(photos(p));
      p.jel = si;
      list.appendChild(si);
    });
    t.back.forEach(function (lg) { list.appendChild(legRow(t, lg)); });
    return list;
  }

  // Newest first (an upcoming trip, if any, at the very top).
  trips.slice().reverse().forEach(function (t) {
    var sec = el('section', 'chapter' + (t.ahead ? ' is-ahead' : ''));
    var head = el('button', 'ch-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', 'false');
    head.appendChild(el('span', 'ch-when', t.when + (t.ahead ? ' · Up next' : '')));
    head.appendChild(el('span', 'ch-name', t.name));
    // The stops in one line, unless the trip was one place with the same name.
    // The dot stays with the name before it, so no line starts with one.
    var stopLine = t.stops.map(function (p) { return p.name; })
      .filter(function (n, i, a) { return i === 0 || n !== a[i - 1]; }).join('\u00a0· ');
    if (stopLine !== t.name) head.appendChild(el('span', 'ch-stops', stopLine));
    // What's inside: how many photos and videos, so you know which trips have them (T1).
    var pics = [];
    t.stops.concat(t.out, t.legs, t.back).forEach(function (p) { pics = pics.concat(p.photos || []); });
    if (pics.length) {
      var has = el('span', 'ch-pics');
      has.appendChild(svgIcon(ICONS.photo.d, '0 0 24 24', 'ch-pics-icon'));
      has.appendChild(document.createTextNode(tallyOf(pics)));
      head.appendChild(has);
    }
    head.addEventListener('click', function () { choose(t); });
    pointed(head, function () { if (!chosen) { lit = t; draw(); } }, function () { if (lit === t) { lit = null; draw(); } });
    var h = el('h2', 'ch-title'); h.appendChild(head);
    var body = el('div', 'ch-body');
    body.hidden = true;
    body.appendChild(itinerary(t));
    head.setAttribute('aria-controls', body.id = 'trip-' + t.n);
    sec.appendChild(h);
    sec.appendChild(body);
    t.chapter = sec;
    chapters.push({ t: t, el: sec, head: head, body: body });
    list.appendChild(sec);
  });

  // A phone held upright keeps the globe at the top of the screen while the
  // trips scroll under it (see travel.css).
  var PHONE = window.matchMedia('(max-width: 979px) and (min-height: 540px)');

  whole.addEventListener('click', showAll);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !viewer.open && !atHome()) showAll();
  });

  /* The album: a city's or a flight's photos, full screen ------------------ */

  // The strip scrolls sideways and snaps, so a swipe on a phone, the arrows
  // and the arrow keys all move through it.
  var viewer = $('viewer'), strip = $('v-strip'), shots = [], about = '', cameFrom = null, openedAt = 0;

  function openAlbum(p, start, from) {
    shots = album(p);
    if (!shots.length) return;
    cameFrom = from || null;
    $('v-city').textContent = title(p);
    about = p.fly ? craft(p) : '';
    strip.textContent = '';
    shots.forEach(function (ph, i) {
      var f = el('figure', 'v-shot'), words = ph.alt || ph.caption || title(p) + ', ' + (i + 1), pic;
      if (ph.video) {
        pic = el('video');
        pic.poster = ph.still; pic.src = ph.src;
        pic.muted = pic.loop = pic.playsInline = pic.controls = true;
        pic.preload = 'none';
        pic.setAttribute('aria-label', words);
      } else {
        pic = el('img');
        pic.src = ph.src;
        pic.alt = words;
        pic.decoding = 'async';
        if (i > 1) pic.loading = 'lazy';
        // Holds a photo's shape until it's here (travel.css).
        if (!pic.complete || !pic.naturalWidth) {
          f.classList.add('is-coming');
          pic.onload = pic.onerror = function () { f.classList.remove('is-coming'); };
        }
      }
      f.appendChild(pic);
      if (ph.caption) f.appendChild(el('figcaption', null, ph.caption));
      strip.appendChild(f);
    });
    if (!viewer.open) { viewer.showModal(); openedAt = performance.now(); }
    strip.scrollLeft = Math.max(0, shots.indexOf(start)) * strip.clientWidth;
    nowShowing();
  }

  function at() { return Math.round(strip.scrollLeft / (strip.clientWidth || 1)); }
  function nowShowing() {
    var i = Math.min(shots.length - 1, at()), ph = shots[i];
    if (!ph) return;
    $('v-meta').textContent = [span({ start: ph.m, end: ph.mEnd }), about, shots.length > 1 && (i + 1) + ' of ' + shots.length].filter(Boolean).join(' · ');
    // The video on show plays; the others wait.
    [].forEach.call(strip.children, function (f, n) {
      var v = f.querySelector('video');
      if (!v) return;
      if (n !== i) v.pause();
      else if (!reduced && v.paused && !v.dataset.seen) { v.dataset.seen = 1; var go = v.play(); if (go) go.catch(function () {}); }
    });
    $('v-prev').disabled = i <= 0;
    $('v-next').disabled = i >= shots.length - 1;
    $('v-prev').hidden = $('v-next').hidden = shots.length < 2;
  }
  function step(n) {
    strip.scrollTo({ left: (at() + n) * strip.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  }
  strip.addEventListener('scroll', nowShowing, { passive: true });
  $('v-prev').addEventListener('click', function () { step(-1); });
  $('v-next').addEventListener('click', function () { step(1); });
  function closeAlbum() {
    if (reduced || !viewer.animate) { viewer.close(); return; }
    viewer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' })
      .finished.then(function (a) { viewer.close(); a.cancel(); });
  }
  viewer.addEventListener('cancel', function (ev) { ev.preventDefault(); closeAlbum(); });
  $('v-close').addEventListener('click', closeAlbum);
  viewer.addEventListener('keydown', function (ev) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    step(ev.key === 'ArrowRight' ? 1 : -1);
  });
  // A click beside the photo closes it (not the one that opened it).
  viewer.addEventListener('click', function (ev) {
    if (performance.now() - openedAt < 450) return;
    if (ev.target === viewer || ev.target.classList.contains('v-shot')) closeAlbum();
  });
  viewer.addEventListener('close', function () {
    strip.textContent = '';
    if (cameFrom) cameFrom.focus({ preventScroll: true });
  });

  // The orange focus ring is for keyboards, not fingers.
  document.addEventListener('pointerdown', function (ev) { document.documentElement.classList.toggle('by-touch', ev.pointerType === 'touch'); }, true);
  document.addEventListener('keydown', function () { document.documentElement.classList.remove('by-touch'); }, true);

  /* Zooming by hand -------------------------------------------------------- */

  var zoomIn = $('zoom-in'), zoomOut = $('zoom-out');

  // Zoom by a factor around a point on the canvas (its center by default),
  // keeping that point still under the cursor or fingers.
  function zoomAt(f, mx, my, smooth) {
    var r = Math.min(rMax, Math.max(rMin, view.r * f));
    var to = clampView({ lon: view.lon, lat: view.lat, r: r });
    if (mx != null) {
      // Turn so that what's under the pointer stays about there.
      var dx = (mx - W / 2) * (1 / view.r - 1 / r) / RAD, dy = (my - H / 2) * (1 / view.r - 1 / r) / RAD;
      to = clampView({ lon: view.lon + dx / Math.max(0.3, Math.cos(view.lat * RAD)), lat: view.lat - dy, r: r });
    }
    if (smooth) { glide(to, false, 380); return; }
    view = to;
    redraw();
  }

  zoomIn.addEventListener('click', function () { zoomAt(2, null, null, true); });
  zoomOut.addEventListener('click', function () { zoomAt(0.5, null, null, true); });

  /* The pin label ---------------------------------------------------------- */

  function coord(v, pos, neg) {
    return Math.abs(v).toFixed(2) + '° ' + (v >= 0 ? pos : neg);
  }

  var shownFor = null;

  function placeTag() {
    var p = hovered;
    if (!p) { tag.classList.remove('shown'); shownFor = null; return; }
    if (p.fly) { placePlaneTag(p); return; }
    if (shownFor !== p) {
      tag.querySelector('.pin-name').textContent = p.name;
      if (p.cluster) {
        tag.querySelector('.pin-meta').textContent = joinNames(p.places.map(function (q) { return q.name; }));
        shownFor = p;
      } else {
      var meta = p.home ? (p.meta || 'Home') : (p.area ? p.area + ', ' : '') + p.country + ' · ' + span({ start: p.m, end: p.mEnd });
      // A private home shows no coordinates.
      tag.querySelector('.pin-meta').textContent = meta + (p.private ? '' : ' · ' + coord(p.lat, 'N', 'S') + ', ' + coord(p.lon, 'E', 'W'));
      var pics = p.home ? [] : album(p);
      if (pics.length) tag.querySelector('.pin-meta').textContent = meta + ' · ' + tallyOf(pics);
      shownFor = p;
      }
    }
    var s = spot(p.v);
    if (s.z < 0) { tag.classList.remove('shown'); return; }
    putTag(s.x, s.y, 9);
  }

  // A plane's label: where it flew, then the airline and aircraft I know.
  function placePlaneTag(lg) {
    var s = spots.filter(function (q) { return q.lg === lg; })[0];
    if (!s) { tag.classList.remove('shown'); return; }
    if (shownFor !== lg) {
      tag.querySelector('.pin-name').textContent = (lg.from.noAirport ? 'Flight to ' : lg.from.name + ' to ') + lg.to.name;
      tag.querySelector('.pin-meta').textContent = [craft(lg), miles(lg), tallyOf(lg.photos)].filter(Boolean).join(' · ') || 'Flight';
      shownFor = lg;
    }
    putTag(s.x, s.y, 14);
  }

  // Above a point on the map, kept inside it.
  function putTag(px, py, gap) {
    var tw = tag.offsetWidth, th = tag.offsetHeight;
    var left = Math.min(W - tw, Math.max(0, px - tw / 2));
    var top = py - th - gap;
    if (top < 0) top = py + gap + 2;
    tag.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    tag.classList.add('shown');
  }

  /* Pointer ---------------------------------------------------------------- */

  // `finger`: the nearest dot simply wins. A finger is seldom dead on, and a
  // head start for the open trip made its neighbors impossible to pick.
  function pinAt(mx, my, finger) {
    var reach = finger ? 24 : 14;
    var best = null, bestD = reach * reach;
    var all = (clustered() ? clusters.map(function (c) { return c.places.length === 1 ? c.places[0] : c; }) : PLACES).concat(HOMES);
    all.forEach(function (p) {
      var s = spot(p.v);
      if (s.z < 0.02) return;
      var dx = s.x - mx, dy = s.y - my, d = dx * dx + dy * dy;
      // Dots of the trip on show win ties with dots behind them.
      if (chosen && p.t === chosen) d *= finger ? 0.9 : 0.35;
      if (d < bestD) { bestD = d; best = p; }
    });
    if (chosen) spots.forEach(function (q) {
      var dx = q.x - mx, dy = q.y - my, d = (dx * dx + dy * dy) * (finger ? 1.3 : 0.6);
      if (d < bestD) { bestD = d; best = q.lg; }
    });
    return best;
  }

  function local(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  function setHover(p) {
    if (p === hovered) return;
    if (hovered && hovered.el) hovered.el.classList.remove('lit');
    if (hovered && hovered.jel) hovered.jel.classList.remove('lit');
    if (hovered && hovered.fly && litLeg === hovered) litLeg = null;
    hovered = p;
    if (p && p.fly) litLeg = p;
    if (p && p.el) p.el.classList.add('lit');
    if (p && p.jel) p.jel.classList.add('lit');
    canvas.classList.toggle('on-pin', !!p);
    // With the whole globe showing, a dot also lights its trips in the list, so
    // you can see where a click will take you (T2).
    var its = !chosen && p ? (p.places || [p]).map(function (q) { return q.t; }) : [];
    chapters.forEach(function (c) { c.el.classList.toggle('lit', its.indexOf(c.t) >= 0); });
    if (!anim) draw();
  }

  // Fingers or a mouse button on the map. One pointer drags; two pinch.
  var down = {};      // pointerId -> {x, y}
  var gesture = null; // what the pointers started from
  var lastTap = { at: 0, x: 0, y: 0 };

  function pointers() { return Object.keys(down).map(function (id) { return down[id]; }); }

  function startGesture() {
    var ps = pointers();
    var v = { lon: view.lon, lat: view.lat, r: view.r };
    if (ps.length === 1) gesture = { kind: 'drag', x: ps[0].x, y: ps[0].y, view: v, moved: gesture && gesture.moved };
    else if (ps.length >= 2) {
      var a = ps[0], b = ps[1];
      gesture = { kind: 'pinch', view: v, moved: true,
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    } else gesture = null;
  }

  canvas.addEventListener('pointerdown', function (ev) {
    if (ev.button > 0) return;
    hold();
    down[ev.pointerId] = local(ev);
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    startGesture();
  });

  canvas.addEventListener('pointermove', function (ev) {
    var m = local(ev);
    if (!down[ev.pointerId]) {
      if (ev.pointerType === 'mouse') setHover(pinAt(m.x, m.y));
      return;
    }
    down[ev.pointerId] = m;
    var g = gesture;
    if (!g) return;
    if (g.kind === 'drag') {
      var dx = m.x - g.x, dy = m.y - g.y;
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      g.moved = true;
      canvas.classList.add('dragging');
      if (hovered && !hovered.fly) setHover(null);
      view = turned(g.view, dx, dy, g.view.r);
      redraw();
    } else {
      var ps = pointers();
      if (ps.length < 2) return;
      var a = ps[0], b = ps[1];
      var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      var cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      view = turned(g.view, cx - g.cx, cy - g.cy, g.view.r * d / g.d);
      setHover(null);
      redraw();
    }
  });

  // A view turned by a drag of dx, dy pixels: the ball follows the finger.
  function turned(v, dx, dy, r) {
    return clampView({ lon: v.lon - dx / v.r / RAD / Math.max(0.3, Math.cos(v.lat * RAD)), lat: v.lat + dy / v.r / RAD, r: r });
  }

  function lift(ev) {
    if (!down[ev.pointerId]) return null;
    var g = gesture;
    delete down[ev.pointerId];
    canvas.classList.remove('dragging');
    if (pointers().length) { startGesture(); gesture.moved = true; return null; }
    gesture = null;
    return g;
  }

  canvas.addEventListener('pointerup', function (ev) {
    var g = lift(ev);
    if (!g || g.moved) return;
    var m = local(ev);
    var finger = ev.pointerType !== 'mouse', p = pinAt(m.x, m.y, finger);
    // A double-tap on open map zooms in (a mouse double-click is handled below).
    if (finger) {
      var now = performance.now();
      if (!p && now - lastTap.at < 320 && Math.hypot(m.x - lastTap.x, m.y - lastTap.y) < 40) { lastTap.at = 0; zoomAt(2, m.x, m.y, true); return; }
      lastTap = { at: p ? 0 : now, x: m.x, y: m.y };
    }
    // A shared dot whose places are all one trip is that trip.
    if (p && p.cluster && p.places.every(function (q) { return q.t === p.places[0].t; })) p = p.places[0];
    if (p && p.fly) { ride(p); showInList(p); }
    else if (p && p.cluster) openCluster(p);
    else if (p && !p.home && p.t !== chosen) choose(p.t, true);
    else if (p && !p.home) { setHover(p); showInList(p); }
    else if (ev.pointerType !== 'mouse' && p) setHover(p);
    else if (ev.pointerType !== 'mouse') setHover(null);
  });

  // A finger on the globe belongs to the globe: never let it scroll the page
  // too (touch-action says so in travel.css; older iPhones need telling here).
  canvas.addEventListener('touchmove', function (ev) { if (ev.cancelable) ev.preventDefault(); }, { passive: false });

  canvas.addEventListener('pointercancel', function (ev) { lift(ev); });

  canvas.addEventListener('pointerleave', function (ev) {
    if (ev.pointerType === 'mouse' && !down[ev.pointerId]) { setHover(null); }
  });

  canvas.addEventListener('dblclick', function (ev) {
    ev.preventDefault();
    var m = local(ev);
    zoomAt(ev.shiftKey ? 0.5 : 2, m.x, m.y, true);
  });

  // Pinching on a trackpad arrives as a wheel event with ctrlKey set (and
  // Ctrl/Cmd + scroll wheel looks the same). A plain scroll scrolls the page.
  // A sideways swipe on a trackpad (or Shift + scroll wheel) spins the map
  // east or west, round and round; an up-and-down scroll is left to the page.
  canvas.addEventListener('wheel', function (ev) {
    if (!ev.ctrlKey && !ev.metaKey) {
      var unit = ev.deltaMode === 1 ? 16 : 1;
      var sx = ev.deltaX * unit;
      if (ev.shiftKey && !sx) sx = ev.deltaY * unit;
      if (!sx || Math.abs(sx) < Math.abs(ev.deltaY * unit) && !ev.shiftKey) return;
      ev.preventDefault();
      hold();
      setHover(null);
      view = turned(view, -sx, 0, view.r);
      redraw();
      return;
    }
    ev.preventDefault();
    hold();
    var m = local(ev);
    var dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    zoomAt(Math.exp(-dy * 0.01), m.x, m.y, false);
  }, { passive: false });

  // Safari reports trackpad pinches as gesture events instead.
  var gestureR = 0;
  canvas.addEventListener('gesturestart', function (ev) { ev.preventDefault(); gestureR = view.r; });
  canvas.addEventListener('gesturechange', function (ev) {
    ev.preventDefault();
    var m = local(ev);
    zoomAt(gestureR * ev.scale / view.r, m.x, m.y, false);
  });

  /* Start ------------------------------------------------------------------ */

  readColors();
  size();
  settle();

  if (window.ResizeObserver) new ResizeObserver(size).observe(wrap);
  else window.addEventListener('resize', size);
  document.addEventListener('themechange', function () { readColors(); draw(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);

  canvas.setAttribute('aria-label', 'A globe with the places I\'ve been: ' +
    PLACES.map(function (p) { return p.name + ', ' + p.country; }).join('; ') + '.');
})();
