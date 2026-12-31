# Home

The front page: one fractal tree that is also the navigation. The page itself is `index.html` at the top of the repo (Vercel serves it at `/`); this folder holds its stylesheet and the tree.

    home.css    the tree's colors, the leaf and pond colors, the warm glow, the section names
    grove.js    draws the tree, handles the lean, hover, taps and keyboard
    life.js     what lives in and around it: section leaves, falling leaves, the pond,
                reeds and grass, the owl, woodpecker, squirrel and the Library's bird
    stump.js    Music: a stump beside the tree, its rings a record's grooves
    DESIGN.md   the direction (experimental-ui branch)

The tree's own colors (`--tree`, `--tree-rest`, `--ground-line`) are at the
top of `home.css`; `grove.js` reads those plus `--accent` from CSS, so
changing them there recolors the tree too.

The whole page is one fractal tree, drawn by `grove.js`. The trunk and the
roots are Family. The trunk splits three ways: the middle branch is Projects,
rising up the center; the left branch splits into Travel and Training; the
right into Kitchen and Library. Above that every branch splits in two, out to
its tips. Each side branch lights along with whichever of its two sections is
hovered. GitHub, Email and Private sit top right (under the name on a
phone).

- As the cursor gets close, the nearest part leans toward it and brightens.
- Every section's name sits at its branch, faint, all the time. The names are
  the real links in `nav.limbs`; `placeNames()` in `grove.js` puts them there.
- Hovering a part, or its name, lights both, dims the rest and shows a one-line
  note under the name. Parts that link somewhere turn green; "coming soon"
  parts and Family turn cream. Family's name only shows on hover or tap.
- Click goes there in the same tab. Cmd/Ctrl-click or middle-click opens a new
  tab, like a normal link.
- On a phone, tapping a name goes there. On a branch, the first tap lights it
  and starts loading the page, the second goes. A tap within 22px of a branch
  counts (`TOUCH_TOL`), so targets are at least 44px across.
- The tree sways slightly, like a tree in a breeze. With `prefers-reduced-motion`
  it holds still (no sway, no lean); brightening and hover still work.
- Keyboard: Tabbing to one lights its part; Enter follows it.

## Adding or finishing a section

The tree reads its sections from `nav.limbs` in `index.html`, in the same
left-to-right order as `SECTIONS` in `grove.js`:

    <a href="projects/" data-note="Things I've built, and what they run on">Projects</a>
    <a role="link" aria-disabled="true" tabindex="0" data-note="Swim, bike, run">Training</a>

A link with no `href` shows "coming soon" and doesn't navigate. When
`training/` exists, give it `href="training/"` and drop the `role`,
`aria-disabled` and `tabindex` attributes. Nothing in `grove.js` changes.

To swap which section gets which part of the tree, reorder the links (left to
right: Travel, Training, Projects, Kitchen, Library).

The trunk's label comes from `data-trunk` on the canvas (add `data-trunk-note` for a line under it).

## Tuning the shape

In `grove.js`:

- `FORK` / `FORK_LEN`: the angle and length of the trunk's three first
  branches.
- `SECTIONS`: which branch each section starts at, named by generation (`depth`,
  trunk = 0) and position across that generation counted from the left
  (`path`; the first branches are 0, 1, 2, and above them branch p splits into
  2p and 2p + 1). `grow` scales a section, `lean` turns it where it starts.
- `STEMS`: the two side branches and which two sections each one carries.
- `TURN_L` / `TURN_R`: the two unequal turn angles at every fork, as in the
  original sketch. `JITTER` and `SEED` add a small fixed wobble per branch so
  the tree looks grown rather than stamped.
- `TRUNK_SHOW`: how tall the trunk is drawn relative to the crown.
- Pull strength is the `0.16` in the lean calculation in `frame()`; `reach` is
  how far away a part starts to notice the cursor. Only the nearest section
  leans, so the crown never pulls apart.

Every frame is drawn as one batched path per section per generation. If a frame
takes over 18ms the finest twigs drop out until there is headroom.

## Life around the tree (experimental-ui)

`life.js` draws on the same canvas, under and over the tree, through a small
hook in `grove.js` (`new Grove(canvas, nav, tag, new GroveLife())`). It reads
the tree's segments each frame, so everything on the tree sways with it.

- Leaf colors are `--leaf-travel` and friends in `home.css`; a lit section's
  name uses the same color. `PER_SECTION` in `life.js` sets how many twigs carry
  leaves.
- When the page opens, an animal arrives on each section and lights it (the
  arrival): tern, hummingbird, woodpecker, squirrel, owl.
  Reload to see it again; `?off=arrival` turns it off.
- For checking: `?visit=squirrel`, `?visit=bird` or `?visit=fall` makes that
  happen right away and often.
- The pond goes on whichever side of the roots has room, and is left out on a
  narrow phone.
