/*
 * travel.js: the map and the story of the trips.
 *
 * The map is drawn on a canvas with no background of its own: the land is one
 * smooth, softly filled shape with a fine coastline (from land.js), and the
 * water is just the page. The only dots are places I've been (from places.js);
 * homes are small rings. Arriving at the top of the page, the map starts close
 * in on home and opens out to the whole world, each place lighting up as the
 * view widens to reach it.
 *
 * Trips are worked out from places.js: places listed together, a month or less
 * apart, make one trip. The trips are listed beside the map, newest first,
 * one line each. Opening one unfolds its stops, the legs between them
 * (train, bus, flight...) and my stories and photos once I add them, while
 * the map glides there and draws its route and the rail beside the stops
 * draws in to match. Clicking a dot opens its trip. Trains are solid lines,
 * buses and drives dashed, flights dotted arcs.
 *
 * Zoomed out, places close together in one country share a ringed dot; click
 * it to zoom in. Zooming: the + and - buttons, a double-click (or double-tap),
 * pinching on a trackpad or a phone, or Ctrl/Cmd with the scroll wheel. Once
 * zoomed in, drag to move around. A plain scroll still scrolls the page.
 *
 * The map is plain equirectangular (longitude across, latitude up), cropped to
 * 84°N-58°S. East and west it has no edge: it wraps round like a globe, so
 * dragging (or swiping sideways on a trackpad) keeps going forever.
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

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  var NORTH = 84, SOUTH = -58;

  /* Land ------------------------------------------------------------------ */

  // One path for all of it, in degrees (x = longitude, y = latitude), built
  // once. Drawing it is a matter of setting the canvas transform to the view.
  var land = (function () {
    var path = new Path2D();
    String(window.LAND || '').split(';').forEach(function (ring) {
      var n = ring.split(','), x = 0, y = 0;
      for (var i = 0; i + 1 < n.length; i += 2) {
        x += +n[i];
        y += +n[i + 1];
        if (i === 0) path.moveTo(x / 100, y / 100);
        else path.lineTo(x / 100, y / 100);
      }
      path.closePath();
    });
    return path;
  })();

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

  var MODES = {
    train: { label: 'Train', dash: [] },
    bus: { label: 'Bus', dash: [6, 5] },
    car: { label: 'Car', dash: [10, 5] },
    plane: { label: 'Flight', dash: [1, 6] },
    boat: { label: 'Boat', dash: [12, 4, 2, 4] },
    walk: { label: 'On foot', dash: [1, 4] }
  };
  function mode(by) { return MODES[by] || { label: by ? by.charAt(0).toUpperCase() + by.slice(1) : '', dash: [] }; }

  trips.forEach(function (t, n) {
    // The legs between stops, each with how I traveled it and its story.
    t.legs = [];
    // A trip whose order I don't remember (any stop marked unordered) gets no
    // route and no legs, just its places.
    t.unordered = t.stops.some(function (p) { return p.unordered; });
    for (var i = 1; i < t.stops.length && !t.unordered; i++) {
      var to = t.stops[i];
      t.legs.push({ n: i - 1, from: t.stops[i - 1], to: to, by: to.by, story: to.gettingHere || '' });
    }
    var countries = [];
    t.stops.forEach(function (p) { if (countries.indexOf(p.country) < 0) countries.push(p.country); });
    t.n = n;
    t.name = t.key || joinNames(countries);
    t.when = span(t);
    t.ahead = t.start > thisMonth;
    // Getting there from home and getting back (see `from` and `back` in places.js).
    var first = t.stops[0], last = t.stops[t.stops.length - 1];
    t.out = first.from ? way(first.from, first, first.by) : [];
    t.back = last.back ? way([{ at: last }].concat(last.back)) : [];
  });

  // A chain of legs through stopovers: home, an airport, a city on the way.
  // Each step is { at, by }: where it reaches and how. `at` is a name from
  // window.WAYPOINTS, 'home', or a stop itself. When `end` is given the chain
  // finishes there, reached `endBy`.
  function way(steps, end, endBy) {
    var pts = steps.map(function (s) {
      var at = s.at === 'home' ? HOMES[0] : typeof s.at === 'string' ? WAYPOINTS[s.at] : s.at;
      return { p: at, by: s.by };
    }).filter(function (s) { return s.p; });
    if (end) pts.push({ p: end, by: endBy });
    var legs = [];
    for (var i = 1; i < pts.length; i++) legs.push({ from: pts[i - 1].p, to: pts[i].p, by: pts[i].by });
    return legs;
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

  /* The count under the title ---------------------------------------------- */

  (function () {
    var countries = [], seen = [], places = 0, ahead = 0;
    PLACES.forEach(function (p) {
      if (p.t.ahead) return;
      // Coming back to a place doesn't make it a new one.
      var key = p.name + '|' + p.country;
      if (seen.indexOf(key) < 0) { seen.push(key); places++; }
      if (countries.indexOf(p.country) < 0) countries.push(p.country);
    });
    // Countries I have a home in count too (the Canada home).
    HOMES.forEach(function (h) { if (h.country && countries.indexOf(h.country) < 0) countries.push(h.country); });
    trips.forEach(function (t) { if (t.ahead) ahead++; });
    function part(n, one, many) { return '<span><b>' + n + '</b> ' + (n === 1 ? one : many) + '</span>'; }
    var bits = [part(countries.length, 'country', 'countries'), part(places, 'place', 'places'),
      part(trips.length - ahead, 'trip', 'trips')];
    if (ahead) bits.push(part(ahead, 'trip ahead', 'trips ahead'));
    $('tally').innerHTML = bits.join(' &middot; ');
  })();

  /* The view --------------------------------------------------------------- */

  // view: the map point at the canvas center, and k, pixels per degree.
  var W = 0, H = 0, dpr = 1, kMin = 1, kMax = 140;
  var view = { lon: 0, lat: 0, k: 1 };
  var homeView = { lon: 0, lat: 0, k: 1 };
  var colors = {};

  function readColors() {
    var cs = getComputedStyle(document.body);
    ['land', 'coast', 'pin', 'pin-glow', 'route', 'home', 'ink'].forEach(function (n) {
      colors[n] = cs.getPropertyValue('--' + n).trim();
    });
  }

  // The same longitude, brought into -180..180.
  function wrapLon(lon) { return ((lon + 180) % 360 + 360) % 360 - 180; }
  // The copy of lon nearest to near (the world repeats every 360 degrees).
  function nearLon(lon, near) { return lon + 360 * Math.round((near - lon) / 360); }

  // North and south the map stops at its edges; east and west it wraps.
  function clampView(v) {
    var k = Math.min(kMax, Math.max(kMin, v.k));
    var halfH = H / 2 / k;
    var lat = Math.min(NORTH - halfH, Math.max(SOUTH + halfH, v.lat));
    return { lon: wrapLon(v.lon), lat: lat, k: k };
  }

  // Zoomed all the way out: fill the canvas edge to edge (on a phone that
  // crops the sides), centered on the middle of everywhere I've been.
  function fitWorld() {
    kMin = Math.max(W / 360, H / (NORTH - SOUTH));
    // Closest zoom: about six degrees across on a laptop. Past that the
    // coastlines (simplified on purpose) start to look rough.
    kMax = Math.max(kMin * 2, W / 7);
    var lons = PLACES.map(function (p) { return p.lon; }).concat(HOMES.map(function (h) { return h.lon; }));
    var mid = lons.length ? (Math.min.apply(null, lons) + Math.max.apply(null, lons)) / 2 : 0;
    homeView = clampView({ lon: mid, lat: (NORTH + SOUTH) / 2, k: kMin });
  }

  // The narrowest stretch of longitude holding all of lons, going whichever
  // way round the world is shorter: [west, east], east possibly past 180.
  function lonSpan(lons) {
    var s = lons.map(wrapLon).sort(function (a, b) { return a - b; });
    if (s.length < 2) return [s[0] || 0, s[0] || 0];
    // Leave out the widest gap between neighbors (counting the one round the back).
    var gap = s[0] + 360 - s[s.length - 1], cut = 0;
    for (var i = 1; i < s.length; i++) if (s[i] - s[i - 1] > gap) { gap = s[i] - s[i - 1]; cut = i; }
    return cut === 0 ? [s[0], s[s.length - 1]] : [s[cut], s[cut - 1] + 360];
  }

  // Frame a trip's stops with room around them.
  function fitTrip(t) {
    var pts = t.stops;
    // A trip to one place frames the way there too, so the line home shows.
    var one = t.stops.every(function (p) { return p.name === t.stops[0].name; });
    if (one) t.out.concat(t.back).forEach(function (lg) { pts = pts.concat([lg.from, lg.to]); });
    var lons = lonSpan(pts.map(function (p) { return p.lon; }));
    var lats = pts.map(function (p) { return p.lat; });
    var lon0 = lons[0], lon1 = lons[1];
    var lat0 = Math.min.apply(null, lats), lat1 = Math.max.apply(null, lats);
    var k = Math.min(W * 0.5 / Math.max(lon1 - lon0, 0.5), H * 0.5 / Math.max(lat1 - lat0, 0.5));
    // Never closer than about 24 degrees across, so you can still tell where
    // in the world you are. Zoom in by hand for more.
    k = Math.min(k, W / 24);
    return clampView({ lon: (lon0 + lon1) / 2, lat: (lat0 + lat1) / 2, k: k });
  }

  // shift: which copy of the world is being drawn (a multiple of 360).
  var shift = 0;
  function x(lon) { return W / 2 + (lon + shift - view.lon) * view.k; }

  // The copies of the world that reach the canvas. pad (degrees) widens the
  // net for things drawn out past a copy's edge, like a leg across the Pacific.
  function shifts(pad) {
    var half = W / 2 / view.k + (pad || 0), out = [];
    var n0 = Math.ceil((view.lon - half - 180) / 360), n1 = Math.floor((view.lon + half + 180) / 360);
    for (var n = n0; n <= n1; n++) out.push(n * 360);
    return out;
  }
  function eachCopy(pad, fn) {
    shifts(pad).forEach(function (s) { shift = s; fn(); });
    shift = 0;
  }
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
  var litLeg = null;   // the leg hovered in the journal

  function drawLand() {
    // Map degrees straight onto the canvas: x = longitude, y = -latitude.
    var k = view.k * dpr;
    ctx.setTransform(k, 0, 0, -k, dpr * (W / 2 + (shift - view.lon) * view.k), dpr * (H / 2 + view.lat * view.k));
    ctx.fillStyle = colors.land;
    ctx.fill(land);
    ctx.strokeStyle = colors.coast;
    ctx.lineWidth = 0.9 / view.k;
    ctx.lineJoin = 'round';
    ctx.stroke(land);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // A straight leg between two stops. (Kept as a curve with its control point
  // in the middle, so the draw-in below works the same for any shape.)
  // Flights bow toward the nearer pole, the way flight paths look on a flat
  // map; everything on the ground stays straight.
  function leg(a, b, arc) {
    var ax = x(a.lon), ay = y(a.lat), bx = x(b.lon), by = y(b.lat);
    var dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy) || 1;
    var cx = (ax + bx) / 2, cy = (ay + by) / 2;
    if (arc) {
      var nx = -dy / d, ny = dx / d;                    // perpendicular
      var north = (a.lat + b.lat) / 2 >= 0 ? -1 : 1;     // screen up is north
      if (ny * north < 0) { nx = -nx; ny = -ny; }
      var bow = d * 0.18;
      cx += nx * bow; cy += ny * bow;
    }
    // Length along the curve (close enough for timing the draw-in).
    var l1 = Math.hypot(cx - ax, cy - ay), l2 = Math.hypot(bx - cx, by - cy);
    return { ax: ax, ay: ay, bx: bx, by: by, cx: cx, cy: cy, len: arc ? (l1 + l2 + d) / 2 : d };
  }

  // Each leg drawn in the style of how I traveled it; the route draws itself
  // in from the first stop as amount goes from 0 to 1.
  function drawRoute(t, amount) {
    if (amount <= 0) return;
    drawWay(t, t.out, amount);
    drawWay(t, t.back, amount);
    var arcs = [], total = 0;
    t.legs.forEach(function (lg) {
      // Every leg goes the short way round: one across the Pacific runs on
      // into the next copy of the world, which wraps round to meet it.
      var to = { lon: nearLon(lg.to.lon, lg.from.lon), lat: lg.to.lat };
      var l = leg(lg.from, to, lg.by === 'plane');
      l.lg = lg;
      arcs.push(l);
      total += l.len;
    });
    var left = total * amount;
    ctx.save();
    ctx.strokeStyle = colors.route;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    arcs.forEach(function (l) {
      if (left <= 0) return;
      var f = Math.min(1, left / l.len);
      left -= l.len;
      var on = litLeg === l.lg;
      ctx.globalAlpha = (t.ahead ? 0.6 : 1) * (litLeg && !on ? 0.35 : 1);
      ctx.lineWidth = on ? 2.6 : 1.7;
      ctx.setLineDash(mode(l.lg.by).dash);
      ctx.beginPath();
      ctx.moveTo(l.ax, l.ay);
      for (var n = 1, N = 16; n <= N * f + 1e-6; n++) {
        var u = Math.min(f, n / N), v = 1 - u;
        ctx.lineTo(v * v * l.ax + 2 * v * u * l.cx + u * u * l.bx, v * v * l.ay + 2 * v * u * l.cy + u * u * l.by);
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  // The way there and back, quieter than the trip: flights keep their dotted
  // arcs but fainter, and the drive to the airport (or to Toronto) is a thin
  // gray dotted line. Stopovers get a small gray dot. Draws in with the route.
  function drawWay(t, legs, amount) {
    if (!legs.length) return;
    var arcs = [], total = 0;
    legs.forEach(function (lg) {
      var l = leg(lg.from, { lon: nearLon(lg.to.lon, lg.from.lon), lat: lg.to.lat }, lg.by === 'plane');
      l.lg = lg;
      arcs.push(l);
      total += l.len;
    });
    var left = total * amount;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var quiet = (t.ahead ? 0.6 : 1) * (litLeg ? 0.35 : 1);
    arcs.forEach(function (l) {
      var fly = l.lg.by === 'plane';
      if (left > 0) {
        var f = Math.min(1, left / l.len);
        ctx.strokeStyle = fly ? colors.route : colors.home;
        ctx.globalAlpha = quiet * (fly ? 0.7 : 0.6);
        ctx.lineWidth = fly ? 1.4 : 1.2;
        ctx.setLineDash(fly ? mode('plane').dash : [2, 4]);
        ctx.beginPath();
        ctx.moveTo(l.ax, l.ay);
        for (var n = 1, N = 16; n <= N * f + 1e-6; n++) {
          var u = Math.min(f, n / N), v = 1 - u;
          ctx.lineTo(v * v * l.ax + 2 * v * u * l.cx + u * u * l.bx, v * v * l.ay + 2 * v * u * l.cy + u * u * l.by);
        }
        ctx.stroke();
      }
      left -= l.len;
    });
    // A small dot at each stopover (home has its ring, stops their pins).
    ctx.setLineDash([]);
    ctx.fillStyle = colors.home;
    ctx.globalAlpha = quiet * 0.7;
    legs.forEach(function (lg) {
      [lg.from, lg.to].forEach(function (p) {
        if (p.home || p.t) return;
        ctx.beginPath();
        ctx.arc(x(nearLon(p.lon, lg.from.lon)), y(p.lat), 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    ctx.restore();
  }

  // On arrival the map opens out from home, and places light up as the
  // world widens to reach them (see the start of the page, below).
  var intro = 1;
  var HOME0 = HOMES[0] || { lon: 0, lat: 0 };
  function reveal(p) {
    if (intro >= 1) return 1;
    var d = Math.hypot(nearLon(p.lon, HOME0.lon) - HOME0.lon, p.lat - HOME0.lat);
    return Math.max(0, Math.min(1, (intro * 210 - d) / 25));
  }

  function drawPin(p, dim) {
    var px = x(p.lon), py = y(p.lat);
    var big = p === hovered;
    var r = big ? 5.5 : 4;
    var seen = reveal(p);
    if (!seen) return;
    ctx.globalAlpha = (dim ? 0.3 : 1) * seen;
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
    HOMES.forEach(drawHomeRing);
  }

  function drawHomeRing(HOME) {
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

  function clustered() { return !chosen && !lit && view.k < kMin * CLUSTER_UNTIL; }

  // A country dot: a pin with a thin ring around it, saying there's more inside.
  function drawCluster(c) {
    if (c.places.length === 1) { drawPin(c.places[0], false); return; }
    drawPin({ lon: c.lon, lat: c.lat, t: { ahead: c.ahead } }, false);
    if (hovered === c) {
      var px = x(c.lon), py = y(c.lat);
      ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fillStyle = colors.pin; ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x(c.lon), y(c.lat), hovered === c ? 10.5 : 9, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = colors.pin;
    ctx.globalAlpha = 0.7 * reveal(c);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Zoom in on a country dot far enough that its places come apart.
  function openCluster(c) {
    var lons = lonSpan(c.places.map(function (p) { return p.lon; })), lats = c.places.map(function (p) { return p.lat; });
    var lon0 = lons[0], lon1 = lons[1];
    var lat0 = Math.min.apply(null, lats), lat1 = Math.max.apply(null, lats);
    var k = Math.min(W * 0.5 / Math.max(lon1 - lon0, 0.5), H * 0.5 / Math.max(lat1 - lat0, 0.5), W / 10);
    k = Math.max(k, kMin * CLUSTER_UNTIL * 1.2);
    setHover(null);
    glide(clampView({ lon: (lon0 + lon1) / 2, lat: (lat0 + lat1) / 2, k: k }), false, 800);
  }

  // Each layer is drawn once for every copy of the world in view, so the map
  // runs on without a seam however far east or west you go.
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    eachCopy(0, drawLand);
    eachCopy(10, drawHome);
    var focus = chosen || lit;
    if (chosen) eachCopy(180, function () { drawRoute(chosen, route); });
    else if (lit) eachCopy(180, function () { drawRoute(lit, 1); });
    eachCopy(10, function () {
      if (clustered()) clusters.forEach(drawCluster);
      else {
        // Pins of the trip in focus go on top.
        PLACES.forEach(function (p) { if (!focus || p.t !== focus) drawPin(p, !!focus); });
        if (focus) focus.stops.forEach(function (p) { drawPin(p, false); });
      }
    });
    placeTag();
  }

  /* Motion ----------------------------------------------------------------- */

  var anim = null;

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // Glide to a view: position moves linearly, zoom moves in log space so it
  // feels even, and the route (if any) draws in over the last part.
  function glide(to, withRoute, ms) {
    if (anim) cancelAnimationFrame(anim.raf);
    var from = { lon: view.lon, lat: view.lat, k: view.k };
    // Head for whichever copy of the target is nearer, the short way round.
    to = { lon: nearLon(to.lon, from.lon), lat: to.lat, k: to.k };
    var dist = Math.abs(Math.log(to.k / from.k)) + Math.hypot(to.lon - from.lon, to.lat - from.lat) / 60;
    var dur = reduced ? 0 : (ms || Math.min(1300, 520 + dist * 260));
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
      else { anim = null; view.lon = wrapLon(view.lon); settle(); }
    }
    anim.raf = requestAnimationFrame(frame);
  }

  function atHome() {
    return !chosen && Math.abs(view.k / homeView.k - 1) < 0.01 &&
      Math.abs(nearLon(view.lon, homeView.lon) - homeView.lon) < 0.5 && Math.abs(view.lat - homeView.lat) < 0.5;
  }

  function settle() {
    whole.hidden = atHome();
    var zoomed = view.k > kMin * 1.02;
    // With a mouse the map can always be dragged round, even zoomed all the way out.
    canvas.classList.add('can-drag');
    // Zoomed in, a finger on the map moves the map; zoomed out, it scrolls the page.
    canvas.classList.toggle('zoomed', zoomed);
    zoomIn.disabled = view.k >= kMax * 0.99;
    zoomOut.disabled = view.k <= kMin * 1.01;
  }

  /* Choosing a trip ------------------------------------------------------- */

  // The trips sit beside the map, newest first, one line each. Opening one
  // unfolds its stops and stories and sends the map there to draw its route;
  // opening another closes the first. Nothing moves on its own while you scroll.
  var chapters = [];

  function choose(t) {
    if (!t || chosen === t) { showAll(); return; }
    chosen = t;
    litLeg = null;
    lit = null;
    chapters.forEach(function (c) {
      var on = c.t === t;
      c.el.classList.toggle('is-on', on);
      c.body.hidden = !on;
      c.head.setAttribute('aria-expanded', String(on));
    });
    glide(fitTrip(t), true);
  }

  function showAll() {
    chosen = null;
    litLeg = null;
    chapters.forEach(function (c) { c.el.classList.remove('is-on'); c.body.hidden = true; c.head.setAttribute('aria-expanded', 'false'); });
    route = 0;
    glide(homeView, false);
  }

  // Glide in close on one place, or frame one leg.
  function focusPlace(p) {
    glide(clampView({ lon: p.lon, lat: p.lat, k: Math.min(kMax, W / 12) }), false, 700);
  }

  function focusLeg(lg) {
    var to = nearLon(lg.to.lon, lg.from.lon);
    var lon0 = Math.min(lg.from.lon, to), lon1 = Math.max(lg.from.lon, to);
    var lat0 = Math.min(lg.from.lat, lg.to.lat), lat1 = Math.max(lg.from.lat, lg.to.lat);
    var k = Math.min(W * 0.45 / Math.max(lon1 - lon0, 0.5), H * 0.45 / Math.max(lat1 - lat0, 0.5), kMax);
    glide(clampView({ lon: (lon0 + lon1) / 2, lat: (lat0 + lat1) / 2, k: k }), false, 700);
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

  // Photos for a stop, when there are some: { src, alt, caption }.
  function photos(list) {
    var box = el('div', 'j-photos' + (list.length > 1 ? ' is-many' : ''));
    list.forEach(function (ph) {
      var f = el('figure', 'j-photo');
      var img = el('img');
      img.src = ph.src; img.alt = ph.alt || ''; img.loading = 'lazy'; img.decoding = 'async';
      f.appendChild(img);
      if (ph.caption) f.appendChild(el('figcaption', null, ph.caption));
      box.appendChild(f);
    });
    return box;
  }

  // One plain line for the way there or back: "Drove to Kingston and Toronto,
  // flew to Vancouver." A stopover named 'home' reads as "drove home".
  var VERBS = { car: 'Drove', plane: 'Flew', train: 'Took the train', bus: 'Took the bus', boat: 'Sailed', walk: 'Walked' };
  function waySentence(legs) {
    var parts = [];
    legs.forEach(function (lg) {
      var verb = VERBS[lg.by] || 'Went';
      var prev = parts[parts.length - 1];
      if (prev && prev.verb === verb && !lg.to.home && !prev.home) prev.where.push(lg.to.name);
      else parts.push({ verb: verb, where: lg.to.home ? null : [lg.to.name], home: lg.to.home });
    });
    return parts.map(function (pt, i) {
      var v = i ? pt.verb.charAt(0).toLowerCase() + pt.verb.slice(1) : pt.verb;
      return v + (pt.home ? ' home' : ' to ' + joinNames(pt.where).replace(' & ', ' and '));
    }).join(', ') + '.';
  }

  function wayRow(legs, label, cls) {
    var li = el('li', 'j-way ' + cls);
    li.appendChild(el('span', 'j-mode', label));
    li.appendChild(el('span', 'j-span', waySentence(legs)));
    return li;
  }

  function itinerary(t) {
    var list = el('ol', 'itinerary');
    if (t.out.length) list.appendChild(wayRow(t.out, 'Getting there', 'is-out'));
    t.stops.forEach(function (p, i) {
      if (i > 0 && t.legs.length) {
        var lg = t.legs[i - 1], m = mode(lg.by);
        var li = el('li', 'j-leg by-' + (lg.by || 'other'));
        li.style.setProperty('--i', i - 1);
        var b = el('button', 'j-ride');
        b.type = 'button';
        if (m.label) b.appendChild(el('span', 'j-mode', m.label));
        b.appendChild(el('span', 'j-span', lg.from.name + ' to ' + lg.to.name));
        b.addEventListener('mouseenter', function () { if (chosen === t) { litLeg = lg; draw(); } });
        b.addEventListener('mouseleave', function () { if (litLeg === lg) { litLeg = null; draw(); } });
        b.addEventListener('focus', function () { if (chosen === t) { litLeg = lg; draw(); } });
        b.addEventListener('blur', function () { if (litLeg === lg) { litLeg = null; draw(); } });
        b.addEventListener('click', function () { if (chosen !== t) choose(t); focusLeg(lg); });
        li.appendChild(b);
        if (lg.story && lg.story.trim()) li.appendChild(story(lg.story));
        list.appendChild(li);
      }
      var si = el('li', 'j-stop' + (i === 0 || i === t.stops.length - 1 ? ' is-end' : ''));
      var sb = el('button', 'j-place');
      sb.type = 'button';
      sb.appendChild(el('span', 'j-city', p.name));
      if (p.area) sb.appendChild(el('span', 'j-area', p.area));
      sb.addEventListener('mouseenter', function () { setHover(p); });
      sb.addEventListener('mouseleave', function () { if (hovered === p) setHover(null); });
      sb.addEventListener('click', function () { if (chosen !== t) choose(t); focusPlace(p); });
      si.appendChild(sb);
      if (p.story && p.story.trim()) si.appendChild(story(p.story));
      if (p.photos && p.photos.length) si.appendChild(photos(p.photos));
      p.jel = si;
      list.appendChild(si);
    });
    if (t.back.length) list.appendChild(wayRow(t.back, 'Getting home', 'is-home'));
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
    var stopLine = t.stops.map(function (p) { return p.name; })
      .filter(function (n, i, a) { return i === 0 || n !== a[i - 1]; }).join(' · ');
    if (stopLine !== t.name) head.appendChild(el('span', 'ch-stops', stopLine));
    head.addEventListener('click', function () { choose(t); });
    head.addEventListener('mouseenter', function () { if (!chosen) { lit = t; draw(); } });
    head.addEventListener('mouseleave', function () { if (lit === t) { lit = null; draw(); } });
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

  // Picking a dot on the map opens its trip and brings it into view beside the map.
  function toChapter(t) {
    if (chosen !== t) choose(t);
    t.chapter.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }

  whole.addEventListener('click', showAll);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !atHome()) showAll();
  });

  /* Zooming by hand -------------------------------------------------------- */

  var zoomIn = $('zoom-in'), zoomOut = $('zoom-out');

  // Zoom by a factor around a point on the canvas (its center by default),
  // keeping that point still under the cursor or fingers.
  function zoomAt(f, mx, my, smooth) {
    if (mx == null) { mx = W / 2; my = H / 2; }
    var lon = view.lon + (mx - W / 2) / view.k;
    var lat = view.lat - (my - H / 2) / view.k;
    var k = Math.min(kMax, Math.max(kMin, view.k * f));
    var to = clampView({ lon: lon - (mx - W / 2) / k, lat: lat + (my - H / 2) / k, k: k });
    if (smooth) { glide(to, false, 380); return; }
    view = to;
    draw();
    settle();
  }

  zoomIn.addEventListener('click', function () { zoomAt(2, null, null, true); });
  zoomOut.addEventListener('click', function () { zoomAt(0.5, null, null, true); });

  /* The pin label ---------------------------------------------------------- */

  function coord(v, pos, neg) {
    return Math.abs(v).toFixed(2) + '° ' + (v >= 0 ? pos : neg);
  }

  var shownFor = null;
  var anchorLon = null;  // longitude under the pointer, so the label finds the right copy

  function placeTag() {
    var p = hovered;
    if (!p) { tag.classList.remove('shown'); shownFor = null; return; }
    if (shownFor !== p) {
      tag.querySelector('.pin-name').textContent = p.name;
      if (p.cluster) {
        tag.querySelector('.pin-meta').textContent = joinNames(p.places.map(function (q) { return q.name; }));
        shownFor = p;
      } else {
      var meta = p.home ? (p.meta || 'Home') : (p.area ? p.area + ', ' : '') + p.country + ' · ' + span({ start: p.m, end: p.mEnd });
      // A private home shows no coordinates.
      tag.querySelector('.pin-meta').textContent = meta + (p.private ? '' : ' · ' + coord(p.lat, 'N', 'S') + ', ' + coord(p.lon, 'E', 'W'));
      shownFor = p;
      }
    }
    // Over the copy of the dot nearest the pointer (or the middle of the map).
    var px = W / 2 + (nearLon(p.lon, anchorLon == null ? view.lon : anchorLon) - view.lon) * view.k, py = y(p.lat);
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
    var here = view.lon + (mx - W / 2) / view.k;   // the longitude under the pointer
    var all = (clustered() ? clusters.map(function (c) { return c.places.length === 1 ? c.places[0] : c; }) : PLACES).concat(HOMES);
    all.forEach(function (p) {
      var dx = x(nearLon(p.lon, here)) - mx, dy = y(p.lat) - my, d = dx * dx + dy * dy;
      // Dots of the trip on show win ties with dots behind them.
      if (chosen && p.t === chosen) d *= 0.6;
      if (d < bestD) { bestD = d; best = p; }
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
    hovered = p;
    if (p && p.el) p.el.classList.add('lit');
    if (p && p.jel) p.jel.classList.add('lit');
    canvas.classList.toggle('on-pin', !!p);
    if (!anim) draw();
  }

  // Fingers or a mouse button on the map. One pointer drags; two pinch.
  var down = {};      // pointerId -> {x, y}
  var gesture = null; // what the pointers started from
  var lastTap = 0;

  function pointers() { return Object.keys(down).map(function (id) { return down[id]; }); }

  function startGesture() {
    var ps = pointers();
    var v = { lon: view.lon, lat: view.lat, k: view.k };
    if (ps.length === 1) gesture = { kind: 'drag', x: ps[0].x, y: ps[0].y, view: v, moved: gesture && gesture.moved };
    else if (ps.length >= 2) {
      var a = ps[0], b = ps[1];
      gesture = { kind: 'pinch', view: v, moved: true,
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    } else gesture = null;
  }

  canvas.addEventListener('pointerdown', function (ev) {
    if (ev.button > 0) return;
    if (anim) { cancelAnimationFrame(anim.raf); anim = null; }
    down[ev.pointerId] = local(ev);
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    startGesture();
  });

  canvas.addEventListener('pointermove', function (ev) {
    var m = local(ev);
    if (!down[ev.pointerId]) {
      anchorLon = view.lon + (m.x - W / 2) / view.k;
      if (ev.pointerType === 'mouse') setHover(pinAt(m.x, m.y));
      return;
    }
    down[ev.pointerId] = m;
    var g = gesture;
    if (!g) return;
    if (g.kind === 'drag') {
      var dx = m.x - g.x, dy = m.y - g.y;
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      // Zoomed out on a touch screen, up-and-down swipes scroll the page (the
      // browser takes those); sideways ones spin the map round.
      var spinOnly = ev.pointerType !== 'mouse' && view.k <= kMin * 1.02;
      if (spinOnly && Math.abs(dy) > Math.abs(dx) && !g.moved) return;
      g.moved = true;
      canvas.classList.add('dragging');
      setHover(null);
      view = clampView({ lon: g.view.lon - dx / g.view.k, lat: spinOnly ? g.view.lat : g.view.lat + dy / g.view.k, k: g.view.k });
      draw();
      settle();
    } else {
      var ps = pointers();
      if (ps.length < 2) return;
      var a = ps[0], b = ps[1];
      var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      var cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      var k = Math.min(kMax, Math.max(kMin, g.view.k * d / g.d));
      // The point that was between the fingers stays between them.
      var lon = g.view.lon + (g.cx - W / 2) / g.view.k;
      var lat = g.view.lat - (g.cy - H / 2) / g.view.k;
      view = clampView({ lon: lon - (cx - W / 2) / k, lat: lat + (cy - H / 2) / k, k: k });
      setHover(null);
      draw();
      settle();
    }
  });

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
    // A double-tap zooms in (a mouse double-click is handled below).
    if (ev.pointerType !== 'mouse') {
      var now = performance.now();
      if (now - lastTap < 320) { lastTap = 0; zoomAt(2, m.x, m.y, true); return; }
      lastTap = now;
    }
    var p = pinAt(m.x, m.y);
    if (p && p.cluster) openCluster(p);
    else if (p && !p.home) { if (p.t === chosen) showAll(); else toChapter(p.t); }
    else if (ev.pointerType !== 'mouse' && p) setHover(p);
  });

  canvas.addEventListener('pointercancel', function (ev) { lift(ev); });

  canvas.addEventListener('pointerleave', function (ev) {
    if (ev.pointerType === 'mouse' && !down[ev.pointerId]) { setHover(null); anchorLon = null; }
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
      if (anim) { cancelAnimationFrame(anim.raf); anim = null; }
      setHover(null);
      view = clampView({ lon: view.lon + sx / view.k, lat: view.lat, k: view.k });
      draw();
      settle();
      return;
    }
    ev.preventDefault();
    if (anim) { cancelAnimationFrame(anim.raf); anim = null; }
    var m = local(ev);
    var dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    zoomAt(Math.exp(-dy * 0.01), m.x, m.y, false);
  }, { passive: false });

  // Safari reports trackpad pinches as gesture events instead.
  var gestureK = 0;
  canvas.addEventListener('gesturestart', function (ev) { ev.preventDefault(); gestureK = view.k; });
  canvas.addEventListener('gesturechange', function (ev) {
    ev.preventDefault();
    var m = local(ev);
    zoomAt(gestureK * ev.scale / view.k, m.x, m.y, false);
  });

  /* Start ------------------------------------------------------------------ */

  readColors();
  size();
  settle();

  // Arriving at the top of the page: start close in on home and open out to
  // the whole world, places lighting up as it reaches them.
  if (!reduced && window.scrollY < 40 && !location.hash) {
    var t0 = performance.now(), DUR = 2200;
    intro = 0;
    draw();
    setTimeout(function () {
      // Set here, after the first layout pass, so a resize can't undo it.
      view = clampView({ lon: HOME0.lon, lat: HOME0.lat, k: Math.min(kMax, kMin * 7) });
      t0 = performance.now();
      glide(homeView, false, DUR);
      (function tick(now) {
        intro = Math.min(1, (now - t0) / (DUR * 0.95));
        if (intro < 0) intro = 0;
        if (!anim) draw();
        if (intro < 1) requestAnimationFrame(tick);
      })(performance.now());
    }, 250);
  }
  if (window.ResizeObserver) new ResizeObserver(size).observe(wrap);
  else window.addEventListener('resize', size);
  document.addEventListener('themechange', function () { readColors(); draw(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);

  canvas.setAttribute('aria-label', 'A map of the places I\'ve been: ' +
    PLACES.map(function (p) { return p.name + ', ' + p.country; }).join('; ') + '.');
})();
