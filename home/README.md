# Home

The front page: one fractal tree that is also the navigation. The page itself is `index.html` at the top of the repo (Vercel serves it at `/`); this folder holds its stylesheet and the tree.

    home.css    the tree's colors, the warm glow, the section names
    grove.js    draws the tree, handles the lean, hover, taps and keyboard
    life.js     the leaves, and the animals that live in the tree
    stump.js    Music: a stump beside the tree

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
  note under the name. Family's name only shows on hover or tap.
- Click goes there in the same tab. Cmd/Ctrl-click or middle-click opens a new
  tab, like a normal link.
- Picking a section flies through its branch and out the far side, into the page;
  coming back pulls out of it again ("The dive" in `grove.js`).
- On a phone, tapping a name goes there. On a branch, the first tap lights it
  and starts loading the page, the second goes.
- The tree sways slightly, like a tree in a breeze. With `prefers-reduced-motion`
  it holds still (no sway, no lean); brightening and hover still work.
- Keyboard: tabbing to a name lights its part; Enter follows it.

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

## The stump

Music isn't a branch, so Projects keeps the middle. It's the link after the
tree's five in `nav.limbs`, drawn by `stump.js`: a sawn stump left of the roots
whose rings are a record's grooves, with a twig for a tonearm. Pointed at, it
plays; picked, the camera drops through the spindle hole into the Music page.
Its colors are `--stump-*` and `--leaf-music` in `home.css`. Keep
`--music-ground` the same as `--ground` in `music/music.css`.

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

## The animals

`life.js` draws on the same canvas, over the tree. When the page opens an animal
arrives on each section, one at a time, and lights its name as it lands:

- Travel: an Arctic tern. It leaves after about 15 seconds.
- Training: a hummingbird, hovering at a feeder. It comes and goes.
- Projects: a red-bellied woodpecker. It drums, taps and climbs.
- Kitchen: a black squirrel. It picks an acorn and buries it; click the bump to
  dig it up, and it buries it again.
- Library: a great horned owl, which watches the cursor.

They arrive once a visit. Going to a section and back finds them where they
were (kept in the tab's session storage); a reload starts over. With
`prefers-reduced-motion` only the owl, the woodpecker and the feeder are there, still.
`?off=arrival` in the URL leaves them out, and `?off=owl` or any other name in
`FEATURES` leaves out one.
