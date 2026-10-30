# maxgibbard-site

Personal site. Static HTML, no build step, no dependencies. Same shape as
`cookbook-site`: push to `main`, Vercel redeploys.

## Running it

Any static server. From the repo root:

    python3 -m http.server 8000     # then open http://localhost:8000
    # or
    npx serve .

Opening `index.html` straight off disk works too, since nothing uses ES modules
or `fetch`.

## Layout

    index.html          home, the section index
    projects.html       Projects, the blueprint sheet
    assets/tree.js      the fractal tree renderer (canvas 2D)
    assets/base.css     shared tokens, header, the tree panel
    assets/home.css     home only
    assets/blueprint.css  Projects only

Each section is its own page with its own stylesheet, and overrides the custom
properties in `base.css` (`--ground`, `--ink`, `--accent`, `--tree`, ...) rather
than restyling from scratch. That is what keeps six different looks from turning
into six unrelated codebases.

Still to build: `kitchen.html` (woodcut), `training.html` (telemetry),
`library.html` (card catalog), `travel.html` (treeline). The designs for all four
are in the Claude Design canvas. When each one lands, swap the matching `.band.soon`
block on the home page for an `<a class="band" href="...">`.

## The tree

`assets/tree.js` is the original Processing sketch, ported. What carried over
unchanged:

- two independent offsets seeded at `random(-1, 1)`, so the tree is never symmetric
- `random(-3, 3)` on click, as in `mousePressed`
- length ratio `0.67` per generation, recursion while `len > minLen` (the sketch used 2)
- branch width from `map(len, h/5, 1, 12, 0.5)`
- `rotation = PI * (x + y) * 4 / width + PI` from pointer position

What is different, and why:

- **Canvas, not SVG.** At `minLen: 2` a full tree is roughly 2,000 strokes, and the
  pointer moves constantly. DOM nodes would not survive that; a canvas does not care.
- **Redraws on change, not every frame.** The sketch's `draw()` ran at 60fps whether
  anything moved or not. Here a pointer move, a scroll, a resize or a re-roll queues
  one frame.
- **Device pixel ratio.** The canvas backing store is scaled so branches stay crisp
  on a retina screen.
- **Slow-device guard.** If a frame takes over 26ms, the stopping length rises so the
  tree sheds its finest generation, and it drops back when there is headroom again.
- **prefers-reduced-motion.** Pointer and scroll listeners are not attached; the tree
  is drawn once and holds still.

### Usage

    new FractalTree('#tree', {
      stroke: '#7fd4f5',      // branch color
      rerollOn: '#tree-hit',  // element whose click re-rolls the offsets
      swing: 0.7,             // damping on the pointer angle (1 = the original)
      minLen: 2,              // stop recursing below this branch length
      trunk: 0.26,            // trunk length as a fraction of canvas height
      rootY: 0.93,            // root position, fraction of height (sketch: 0.8)
      growWithScroll: true,   // reveal a generation at a time as the page scrolls
      fade: 0.05,             // optional: tips draw lighter
      onDraw: function (tree) { /* tree.rotation, offset1, offset2, branchCount */ }
    });

Instance methods: `reroll()`, `invalidate()`, `draw()`, `destroy()`.

The click target is a real `<button class="tree-hit">` wrapping the canvas, with
its chrome stripped in CSS. A canvas with a click handler is invisible to the
keyboard and to screen readers; the button keeps Tab and Enter working and
carries the label.

## Content left to fill

Bracketed placeholders are real gaps, not filler. Currently:
`[YOUR PUBLIC EMAIL]` in both footers. The four unbuilt pages have more
(race date, training volume, recipe timings, next books, next trip).
