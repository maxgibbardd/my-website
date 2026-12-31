# Shared

What more than one page uses.

| File | What it does |
| --- | --- |
| `base.css` | The reset and base tokens |
| `house.css` | What every public page shares: colors, type, the masthead |
| `theme.js` | The light/dark switch, remembered across pages and visits |
| `arrive.js` | Lets a page show itself before its heavy scripts run |
| `tree.js` | The original Processing fractal tree, ported (shown on Projects) |
| `icons/` | The masthead's icons, from Font Awesome Free (CC BY 4.0) |

## One house, different rooms

Every public page loads `base.css`, `house.css`, then its own stylesheet. (The Kitchen carries its own reset, so it skips
`base.css`.)

**The house stays the same everywhere**: espresso ground, cream ink, green for anything you can follow, Fraunces for the
type, and the masthead. Copy the masthead's markup from `projects/index.html`.

**Each room gets one or two twists of its own** and nothing more. Projects, for example, fades from espresso to black and
switches to macOS Terminal's Pro colors, like an editor in dark mode.

Moving between pages cross-fades in browsers that support view transitions. From the homepage, the tree does the flying
([`home/`](../home/#how-it-works)).

## Light and dark

`theme.js` sets `data-theme` on `<html>` before the page paints. Dark is the default. Light mode lives under
`:root[data-theme="light"]`: the house's in `house.css`, each room's in its own stylesheet. Anything drawn in script
listens for the `themechange` event.

## The tree

`tree.js` is the first fractal tree I made, a Processing sketch, ported to the browser.

**Kept from the sketch**

- two independent offsets, seeded at `random(-1, 1)`, so the tree is never symmetric
- `random(-3, 3)` on click
- each branch `0.67` the length of the last, down to `minLen` (the sketch used 2)
- branch width from `map(len, h/5, 1, 12, 0.5)`
- `rotation = PI * (x + y) * 4 / width + PI`, from the pointer

**Changed, and why**

- **Canvas, not SVG.** A full tree is about 2,000 strokes and the pointer moves constantly, which is too much for DOM
  nodes.
- **Redraws on change**, not 60 times a second whether anything moved or not.
- **Scaled for the screen's pixel ratio**, so branches stay crisp.
- **A slow-device guard.** If a frame takes over 26ms the finest generation goes, and comes back when there's headroom.
- **`prefers-reduced-motion`** draws it once and holds still.

### Usage

```js
new FractalTree('#tree', {
  stroke: '#7fd4f5',      // branch color
  rerollOn: '#tree-hit',  // clicking this re-rolls the offsets
  swing: 0.7,             // damping on the pointer's angle (1 = the original)
  minLen: 2,              // stop below this branch length
  trunk: 0.26,            // trunk length, as a fraction of the height
  rootY: 0.93,            // root position, as a fraction of the height
  steady: true,           // the trunk stays planted while the crown turns
  wild: true,             // start from the (-3, 3) range, for stranger shapes
  growWithScroll: true,   // reveal a generation at a time as the page scrolls
  fade: 0.05,             // tips draw lighter
  onDraw: function (tree) { /* tree.rotation, offset1, offset2, branchCount */ }
});
```

Methods: `reroll()`, `invalidate()`, `draw()`, `destroy()`.

Wrap the canvas in a real `<button class="tree-hit">`. A canvas with a click handler is invisible to the keyboard and to
screen readers; the button keeps Tab and Enter working and carries the label.
