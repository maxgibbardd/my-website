# Shared

What more than one page uses.

    base.css    reset and base tokens; the private side uses it as-is
    house.css   what every public page shares: colors, type, the masthead
    tree.js     the original Processing fractal tree, ported (shown on Projects)
    theme.js    the light/dark switch in every masthead; remembers the choice
    arrive.js   lets a page show itself before its heavy scripts run (X8)
    skeleton.css  a page's shape while the rest is on the way (X9)
    way-home.js keeps the Home link above a section's title on screen
    icons/      the masthead's icons, from Font Awesome Free (CC BY 4.0), and
                the small tree beside Home

## Light and dark

Every public page loads `theme.js` in its `<head>`. It sets `data-theme` on
`<html>` before the page paints (dark by default, or whatever the visitor last
picked), adds a sun/moon button to the masthead links, and saves the choice so
it carries across pages and visits. Light mode lives under
`:root[data-theme="light"]`: the house tokens in `house.css`, plus each room's
own light look (cream for home and the Library, Terminal's Basic profile for
Projects, the cookbook's own light colors in the Kitchen). Script-drawn things
listen for the `themechange` event; the homepage tree uses it to recolor.

## The way home

Every section has the same link above its title: a small green tree and the word
Home. Once it reaches the top of the screen it stays there as a slim bar, with
the page's name across from it. Copy this, and load `way-home.js` with `defer`:

    <nav class="path" aria-label="Breadcrumb"><a class="way-home" href="../">Home</a><span class="here" aria-hidden="true">Travel</span></nav>

The look is in `house.css`. The bar takes the room's `--ground`. If the page fades
from another color at the top, name that gradient `--sky` on `body`, so the bar
matches it at rest. Anything else
that sticks to the top goes under it, at `top: var(--bar)`.

## One house, different rooms

Every public page loads `base.css`, then `house.css`, then its own
stylesheet. `house.css` holds what stays the same everywhere: espresso ground,
cream ink, green for anything you can follow, Fraunces (a soft, warm serif) for
the type, and the masthead (name top left linking back to the tree; icons for
GitHub, LinkedIn, Email and Private top right; stacked on a phone). Copy the masthead markup from
`projects/index.html` into each new page.

Each page then gets one or two twists of its own and nothing more. Projects
keeps the house masthead, then fades from espresso to black and switches to
macOS Terminal's Pro colors in monospace (SF Mono on a Mac, IBM Plex Mono
elsewhere), like an editor in dark mode. A new section should pick its own
small twist the same way rather than restyle the house.

Navigating between pages cross-fades in browsers that support view
transitions (`@view-transition` in `house.css`). Between the homepage
and a section, the tree flies into that section's branch and back out
(`home/grove.js`, "The dive").

## Skeletons

A page whose content is drawn by script shows its shape until that's ready. Put a
`.skel` just before the `data-late` part, built from the page's own containers
with `.bone` placeholders inside; `arrive.js` shows and removes it. Words that
never change (a title, a label) go in as they are. If the page's layout changes,
change its skeleton with it. `?skeleton` in the address holds it on screen.

## The tree

`tree.js` is the original Processing sketch, ported. It runs small on
the Projects page, under "This site". What carried over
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
