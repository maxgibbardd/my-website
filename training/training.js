/*
 * training.js: the rotation wheel and the runner on the river trail.
 *
 * Wheel: three arcs (upper, lower, full) around a loop. A dot runs the loop and
 * lights each day as it passes. The tabs pick the wave the whole rotation runs
 * in; until someone picks one, the waves take turns on their own.
 *
 * River: a dot jogs along the dashed trail beside the water.
 *
 * With reduced motion nothing moves; the wheel shows all three days and the
 * first wave, and the tabs still work.
 */
(function () {
  'use strict';

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var WAVES = [
    { name: 'Heavy', color: '--strength', text: 'Gym weights, fewer reps. Weighted pull-ups and dips, deep presses, split squats under load.' },
    { name: 'Volume', color: '--cardio', text: 'Lighter and more reps. Lots of push-ups, more sets, more time under tension.' },
    { name: 'Slow tempo', color: '--mobility', text: 'Slow, controlled reps through the full range, with time spent in the deep positions.' }
  ];

  /* Wheel ------------------------------------------------------------------ */

  var wheel = document.getElementById('wheel');
  if (wheel) {
    var CX = 120, CY = 120, R = 92, GAP = 0.16; // radians left between arcs
    var segs = wheel.querySelectorAll('.seg');
    var labels = wheel.querySelectorAll('.seg-label');
    var dot = wheel.querySelector('.runner-dot');
    var nameEl = document.getElementById('wave-name');
    var textEl = document.getElementById('wave-text');
    var tabs = document.querySelectorAll('.wave-tabs button');

    function pt(a, r) {
      // Angle 0 at the top, clockwise.
      return [CX + Math.sin(a) * r, CY - Math.cos(a) * r];
    }

    var third = (Math.PI * 2) / 3;
    for (var i = 0; i < 3; i++) {
      var a0 = i * third + GAP / 2, a1 = (i + 1) * third - GAP / 2;
      var p0 = pt(a0, R), p1 = pt(a1, R);
      segs[i].setAttribute('d', 'M' + p0[0] + ',' + p0[1] + ' A' + R + ',' + R + ' 0 0 1 ' + p1[0] + ',' + p1[1]);
      var lp = pt(i * third + third / 2, R + 30);
      labels[i].setAttribute('x', lp[0]);
      labels[i].setAttribute('y', lp[1]);
    }

    var wave = 0, auto = !reduced, last = 0, waveTimer = 0;

    function setWave(w) {
      wave = w;
      var c = 'var(' + WAVES[w].color + ')';
      wheel.style.setProperty('--wave', c);
      document.querySelector('.waves').style.setProperty('--wave', c);
      nameEl.textContent = WAVES[w].name;
      textEl.textContent = WAVES[w].text;
      tabs.forEach(function (t, k) { t.setAttribute('aria-selected', k === w ? 'true' : 'false'); });
    }

    tabs.forEach(function (t, k) {
      t.addEventListener('click', function () { auto = false; setWave(k); });
    });
    setWave(0);

    if (reduced) {
      segs.forEach(function (s) { s.classList.add('is-now'); });
      dot.style.display = 'none';
    } else {
      var LAP = 6000; // ms per loop
      (function spin(now) {
        if (!last) last = now;
        var a = ((now % LAP) / LAP) * Math.PI * 2;
        var p = pt(a, R);
        dot.setAttribute('cx', p[0]);
        dot.setAttribute('cy', p[1]);
        var day = Math.floor(a / third) % 3;
        segs.forEach(function (s, k) { s.classList.toggle('is-now', k === day); });
        // On its own, the next wave starts each time the dot finishes a lap.
        if (auto && now - waveTimer > LAP) {
          if (waveTimer) setWave((wave + 1) % WAVES.length);
          waveTimer = now - (now % LAP);
        }
        requestAnimationFrame(spin);
      })(performance.now());
    }
  }

  /* River runner ----------------------------------------------------------- */

  var river = document.getElementById('river');
  if (river && !reduced) {
    var trail = document.getElementById('trail');
    var runner = river.querySelector('.trail-runner');
    var len = trail.getTotalLength();
    var PACE = 14000; // ms to run the visible stretch
    (function jog(now) {
      var t = (now % PACE) / PACE;
      var p = trail.getPointAtLength(t * len);
      runner.setAttribute('cx', p.x);
      runner.setAttribute('cy', p.y);
      requestAnimationFrame(jog);
    })(performance.now());
  } else if (river) {
    var tr = document.getElementById('trail');
    var mid = tr.getPointAtLength(tr.getTotalLength() * 0.4);
    var rn = river.querySelector('.trail-runner');
    rn.setAttribute('cx', mid.x);
    rn.setAttribute('cy', mid.y);
  }
})();
