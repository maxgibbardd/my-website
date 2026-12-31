# Home

The front page: one fractal tree that is also the navigation. Live at [`/`](https://www.maxgibbard.com/). The page
itself is [`index.html`](../index.html) at the top of the repo.

| File | What it does |
| --- | --- |
| `grove.js` | Draws the tree; handles the lean, hover, taps, keyboard and the flight into a branch |
| `life.js` | The leaves, and the animals that live in the tree |
| `stump.js` | Music, on a stump beside the tree |
| `home.css` | The tree's colors, the glow, the section names |

## How it works

The trunk and roots are Family. The trunk splits three ways: Projects up the middle, Travel and Training on the left,
Kitchen and Library on the right. Above that, every branch splits in two.

- **Near the cursor**, the closest section leans toward it and brightens.
- **On hover**, a branch and its name light together, the rest dims, and a one-line note shows. Family's name only
  shows on hover or tap.
- **The names are the real links**, in `nav.limbs`. `placeNames()` puts each at its branch. Cmd/Ctrl-click opens a new
  tab, and tabbing to a name lights its part.
- **On a phone**, tapping a name goes there. A branch takes two taps: the first lights it and starts loading the page.
- **Picking a section** flies through its branch into the page, and coming back pulls out of it ("The dive" in
  `grove.js`).
- **With `prefers-reduced-motion`** nothing sways or leans. Brightening and hover still work.

Each section is drawn as one path per generation. If a frame takes over 18ms, the finest twigs drop out until there's
headroom.

## Adding or finishing a section

The tree reads `nav.limbs` left to right, in the order of `SECTIONS` in `grove.js`:

```html
<a href="projects/" data-note="Things I've built, and what they run on">Projects</a>
<a role="link" aria-disabled="true" tabindex="0" data-note="Swim, bike, run">Training</a>
```

A link with no `href` shows "coming soon". To finish one, add its `href` and drop `role`, `aria-disabled` and
`tabindex`. Nothing in `grove.js` changes. To swap which section gets which branch, reorder the links.

The trunk's label comes from `data-trunk` on the canvas, and `data-trunk-note` adds a line under it.

## Tuning the tree

Colors are at the top of `home.css` (`--tree`, `--tree-rest`, `--ground-line`), and the tree reads them. Its shape is at
the top of `grove.js`:

| Setting | What it sets |
| --- | --- |
| `FORK`, `FORK_LEN` | Angle and length of the trunk's three branches |
| `SECTIONS` | Which branch each section starts at. `grow` scales it, `lean` turns it |
| `STEMS` | The two side branches, and the two sections each carries |
| `TURN_L`, `TURN_R` | The two unequal turns at every fork, from the original sketch |
| `JITTER`, `SEED` | A small fixed wobble, so the tree looks grown rather than stamped |
| `TRUNK_SHOW` | How tall the trunk is drawn against the crown |

Pull strength is the `0.16` in the lean calculation in `frame()`, and `reach` is how far away a section notices the
cursor.

## The animals

When the page opens, one arrives on each section and lights its name as it lands:

| Section | Animal | What it does |
| --- | --- | --- |
| Travel | Arctic tern | Leaves after about 15 seconds |
| Training | Hummingbird | Comes and goes at a feeder |
| Projects | Red-bellied woodpecker | Drums, taps and climbs |
| Kitchen | Black squirrel | Buries an acorn. Click the bump to dig it up, and it buries it again |
| Library | Great horned owl | Watches the cursor |

They arrive once a visit. Going to a section and back finds them where they were, and a reload starts over. With
reduced motion only the owl, the woodpecker and the feeder are there, still.

To check one, use the URL: `?off=arrival` or `?off=owl` leaves something out (any name in `FEATURES`), and
`?visit=squirrel` makes it happen right away.

## The stump

Music isn't a branch, so Projects keeps the middle. Its link comes after the tree's five in `nav.limbs`, and `stump.js`
draws it: a sawn stump whose rings are a record's grooves, with a twig for a tonearm. Its colors are `--stump-*` and
`--leaf-music` in `home.css`. Keep `--music-ground` the same as `--ground` in `music/music.css`, since the camera drops
through the hole into that page.
