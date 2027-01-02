# Experiments (experimental-ui branch)

**This branch, `experimental-ui`, is the one permanent home for UI experiments
on this site.** Every new UI idea starts here, never on `main` and never on a
new one-off branch. Nothing here is live: `main` is what www.maxgibbard.com
serves, and only features Max has picked go there.

Everything on this branch that isn't on `main`, one entry per feature, so any
of them can be picked and brought over on its own. Preview:
https://my-website-git-experimental-ui-maxs-projects-d237e724.vercel.app

How this file works:

- Every change gets an ID (H = home, P = projects, L = library, T = travel, M = music, X = shared), its own commit
  starting with that ID, and an entry here saying what it does, where it
  lives, what it depends on, and how to bring it to `main`.
- Home features in `home/life.js` can be switched off one by one, either in
  `FEATURES` at the top of the file or with `?off=` in the URL, e.g.
  `/?off=owl,squirrel`. Useful for seeing the page without something.
- Before starting something new, merge `main` in, so experiments are always
  tried against the current site. Never merge this whole branch into `main`.
- To bring features over: say which IDs. Each is applied to a fresh branch off
  `main` using the steps below, checked, and then merged or pushed to `main`.
  Its status here changes to "on main".

Status: **trying** (on this branch only), **on main**, or **dropped**.

---

## Home

### H0. Scene layer and feature switches (needed by H2 to H8)
Status: on main (77c6265), with only `leaves` and `falling` switched on

What: `grove.js` accepts an optional fourth argument, a scene object, and
calls it each frame to draw under and over the tree. `life.js` is that scene;
`FEATURES` at its top turns each piece on or off, and `?off=` does the same
from the URL.

Where:
- `home/grove.js`: the `life` parameter on `Grove(...)`; the `view` object
  (block starting "What the scene layer (home/life.js) sees each frame"); calls
  to `life.reset()` in `fit()`, `life.colors()` on `themechange`,
  `life.update(view)` in `frame()`, `life.under()` / `life.over()` in `draw()`,
  and `life.busy()` in the last line of `frame()`.
- `home/life.js`: the whole file (shell, `FEATURES`, animal drawings).
- `index.html`: `<script src="home/life.js"></script>` and `new GroveLife()`
  as the fourth argument to `new Grove(...)`.

To port: copy `home/life.js`; apply the `grove.js` hook lines above; update
`index.html`. Then set `FEATURES` to only the H2 to H8 features being brought
over (or delete the code for the others).

Commits: 2f3b210 (hook), b8b0c06 (switches)

### H1. Tree shape: shorter trunk, fuller crown, each section its own habit
Status: trying (v2)

What: each section grows with its own turn angles, length ratio and "curl"
(a pull back toward vertical), plus a small fixed wobble in branch lengths.
The trunk is shorter so the crown gets more of the screen, and the outer limbs
arc over instead of curling under. v1 (the droopy, lopsided version) was
replaced by v2 after feedback.

Where: `home/grove.js` only:
- `SHAPES` and `LEN_JITTER` (new, after `TRUNK_SHOW`)
- `TRUNK_SHOW` 0.72 to 0.48, `FORK` [-0.66, 0.03, 0.62] to [-0.6, 0.03, 0.56]
- in `grow()`, the block from `var sh = g < TRUNK_G ? SHAPES[g] : null;` to the
  two `branch(...)` calls (replaces the old `var next = len * RATIO;` lines)

Depends on: nothing. Works with or without the leaves.

To port: copy those three changes into `main`'s `grove.js`.

Commits: 2f3b210 (v1), 7e77dc1 (v2)

### H2. Section-colored leaves
Status: on main (77c6265)

What: leaves hang from each section's twigs in that section's color (Travel
ochre, Training apricot, Projects green, Kitchen paprika, Library plum). They
bud in one section at a time on load, sway, and shiver when their section is
hovered. The hover label's name takes the same color. v2: about 50% more
leaves (`PER_SECTION` 16/14/20/16/15 to 24/21/30/24/22) and about 25% bigger
(`L` from `scale * 6`, 8 to 17px, to `scale * 7.4`, 10 to 21px). A separate
`twig` size keeps them on the same generation of twigs as v1.

Where:
- `home/life.js`: `FEATURES.leaves`; `PER_SECTION`; leaf setup in `anchor()`
  (the `for (var g = 0; g < v.SECTIONS && FEATURES.leaves ...` loop);
  `leafAngle()`; `drawLeaf()`; the "Leaves on the tree" block in `over()`;
  the shiver lines at the top of `update()`.
- `home/home.css`: `--leaf-travel` to `--leaf-library` in both `:root` blocks;
  `.tag-name { color: var(--leaf, var(--ink)); }` (replaces the old
  `.tag.is-link .tag-name` green).
- `home/grove.js`: one line in `setHover()` that sets `--leaf` on the tag.

Depends on: H0.

To port: H0 with `leaves: true`, plus the CSS and the `setHover()` line.

Commits: 2f3b210 (v1), e6117a2 (v2)

### H3. Falling leaves
Status: on main (77c6265); lands on the ground only, since the pond (H4) is off

What: every 5 to 11 seconds a leaf lets go, rocks down, and lands on the
ground (fades after a few seconds) or in the pond (floats, ripples, fades).
A new leaf buds where it was. A light breeze nudges them toward the pond.

Where: `home/life.js`: `FEATURES.falling`; the "Now and then a leaf lets go"
block and the `fallers` loop in `update()`; ripples in `under()`; "Falling and
fallen leaves" in `over()`.

Depends on: H0, H2. Ripples only show with H4.

Commit: 2f3b210

### H4. Pond, reeds, stones and grass
Status: trying

What: a small pond on the ground beside the roots (whichever side has room;
left out on narrow phones), cattails and reeds at its edges, two stones on the
bank, a few tufts of grass along the ground.

Where:
- `home/life.js`: `FEATURES.pond` and `FEATURES.grass`; pond, reed, stone and
  tuft setup in `anchor()`; the pond and grass drawing in `under()`.
- `home/home.css`: `--pond-top`, `--pond-deep`, `--pond-line`, `--reed`,
  `--stone` in both `:root` blocks.

Depends on: H0.

Commit: 2f3b210

### H5. Owl
Status: replaced by H22, which is on main (e06683e)

What: an owl on a fairly level low branch on the left or right of the crown.
It watches the cursor, blinks, and tilts its head now and then.

Where: `home/life.js`: `FEATURES.owl`, `OWL` drawing, `placeOwl()`,
`updateOwl()`, `drawOwl()`.

Depends on: H0.

Commit: 2f3b210

### H6. Woodpecker
Status: replaced by H21, which is on main (e06683e)

What: a downy woodpecker clinging to the trunk; pecks in short bursts every
6 to 14 seconds and sometimes hitches up or down the bark.

Where: `home/life.js`: `FEATURES.woodpecker`, `PECKER` drawing,
`updatePecker()`, `drawPecker()`, `trunk()`.

Depends on: H0.

Commit: 2f3b210

### H7. Squirrel
Status: replaced by H19 and H20, which are on main (e06683e)

What: every 30 to 55 seconds a squirrel runs in from the side away from the
pond, sits up by the trunk, and climbs into the crown; next time it comes back
down and runs off. `?visit=squirrel` brings it right away.

Where: `home/life.js`: `FEATURES.squirrel`, `SQUIRREL` drawing,
`updateSquirrel()`, `drawSquirrel()`, `trunk()`.

Depends on: H0.

Commit: 2f3b210

### H8. The Library's bird visits
Status: trying

What: the bird from the Library page (same drawing) flies in every 35 to 70
seconds, lands on a twig, fidgets, and leaves. `?visit=bird` brings it right
away.

Where: `home/life.js`: `FEATURES.bird`, `BIRD` drawing, `updateBird()`,
`drawBird()`.

Depends on: H0.

Commit: 2f3b210

### H9. Family shows just its name
Status: on main (6bb1a8d)

What: hovering the trunk shows "Family" with no line under it (was "Where
all of it grows from"). An empty note no longer leaves a gap.

Where: `index.html` (`data-trunk-note` removed from the canvas);
`home/home.css` (`.tag-note:empty { display: none; }`); one line in
`home/README.md`.

Depends on: nothing. Safe to port alone.

Commit: b0f7da7

### H10. A visible way into Projects
Status: on main (a875d83)

What: "Projects" in green italic above the top of the crown, with a small
hand-drawn arrow down into it. It follows the sway, is a real link (tappable
on a phone), and fades out while any part of the tree is hovered, since the
hover label takes over. Tried against two other versions (the name in the
middle branch's fork, and a masthead link); Max picked this one.

Where:
- `index.html`: `<a class="limb-label" data-limb="Projects">` with the arrow
  SVG, after `nav.limbs`.
- `home/grove.js`: `limbLabels` and `placeLabels()` (before the frame loop),
  and the `placeLabels()` call after `placeTag()` in `frame()`.
- `home/home.css`: "The Projects label on the tree (H10)" block at the end.

v2: sits 16px higher (`bx[1] - h - 10`), and never higher than just under the
name and its line when they overlap horizontally (narrow screens). On main as 8548651.

Depends on: nothing; uses `--leaf-projects` if H2 is in, else the house green.

Commits: 8af4fd3 area (three versions), then the arrow-only version; on main
as a875d83.

### H11. Section names always on the tree
Status: on main (b843fe6), on the original tree shape, without H12

What: all five section names sit at the ends of their branches as real links,
at 70% strength (78% in light mode; contrast is at least 7:1). Hovering or
focusing a name or its branch brings the name to full strength in its leaf
color, lights the branch, and shows the one-line note under the name. The names
hold still while the tree sways. On narrow screens Travel and Library go under
their limbs instead of beside them. Replaces the "hover a branch to explore"
hint and the hover label that followed the cursor; Family still uses that
label.

Where:
- `index.html`: the hint removed; `#tag` is a `div`; comment on `nav.limbs`.
- `home/grove.js`: `placeNames()` (called from `fit()`), `secTips`, the notes
  added where `items` is set up, `setHover()`, and the listeners on `links`.
- `home/home.css`: "Section names on the tree (H11)"; `--label-rest` in both
  `:root` blocks; the `.limb-label` and hint styles removed.

Depends on: nothing. On main's tree shape (without H1) the names place
themselves, but look at them there before shipping. Uses the leaf colors (H2).

To port: take the three files' H11 changes, leaving H1 and the pond colors here.

### H12. Bigger targets
Status: trying (one tap on a branch: dropped)

What: a finger within 22px of a branch counts, so targets are 44px across;
names are at least 44px tall on touch. Coming back with the back button starts
unlit. One tap on a branch used to open the section too; Max wanted the two taps
back (the first lights the branch, the second goes). A name still takes one.

Where: `home/grove.js`: `TOUCH_TOL`, the `pageshow` listener. `home/home.css`:
the `(pointer: coarse)` block under H11.

Depends on: H11.

### H13. Birds fly in and land on the tree
Status: replaced by H14 (same idea and same lighting code, five different animals)

What: each time the homepage opens, five birds sweep in from the left, over
the crown, and land left to right, one on each section, all within about 3.2
seconds. Each bird's breast is its section's leaf color. As it lands, that
section's branch, leaves and name light up for about a second, so the eye goes
from the birds to the tree to the names. The squirrel runs in and up the trunk at
the same time, and the owl watches the birds. They sit for 9 to 18 seconds, then
leave one at a time. Nothing waits for them: every link works from the
start. With reduced motion they don't come. `?off=arrival` turns them off.

Where:
- `home/life.js`: `FEATURES.arrival`; `makeFlock()`, `perchFor()`,
  `birdSize()`, `updateFlock()`; `paintBird()` (split out of `drawBird()`); the
  squirrel, bird and flock lines in `anchor()`; the "It watches the birds" lines
  in `updateOwl()`.
- `home/grove.js`: `GREET_MS`, `greeted`, the "A bird just landed" block in
  `frame()`, and `names` and `greet()` on `view`.
- `home/home.css`: `.is-greeted`.

Depends on: H0, H2 (leaf colors), H11 (the names that light up). The squirrel
part needs H7 and the owl part H5; without them the birds still work.

### H14. A different animal for each section
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: H13's five matching birds are now five animals, each a quiet hint at its
section, each moving its own way:
- Travel: an Arctic tern, the longest migration of any animal. Long, easy wingbeats.
- Training: a hummingbird, throat in Training's apricot. Darts, hovers, darts.
- Projects: a woodpecker (green at first, a red-bellied since H21). Bounds in, clings to the main limb and starts tapping.
- Kitchen: a squirrel carrying an acorn (red at first, black since H19). Runs in, climbs up and sits nibbling it.
- Library: the owl, a little plum in its wings. Glides in and settles.

They land left to right in about 3.4 seconds, each lighting its branch and
name. The tern, hummingbird and squirrel leave after 8 to 20 seconds; the owl
and woodpecker stay, and replace the ones that sat there before (H5, H6). With
reduced motion only those two are there, sitting still. `?off=arrival` brings
back the old cast; `?off=owl`, `woodpecker` or `squirrel` drops one.

Where: `home/life.js`: `TERN`, `HUMMER`, `OWLWING`; `makeFlock()`, `arriving()`,
`bark()`, `wayIn()`, `scamper()`, `spotFor()`, `updateFlock()`, `FLIGHT`,
`updateGatherer()`, `PAINT`, `paintOwl()`, `paintSquirrel()`. Lighting as in H13.

Depends on: H0, H2, H5, H6, H7, H11, and H13's lines in `grove.js` and `home.css`.

### H15. Leaves like the Library's little tree
Status: trying

What: the leaves are the ones on the sapling in the Library's bookcase (L4).
Each twig ends in a cluster of five small, plain ovals fanned along the way it
grows, in three tones of the section's color, so the crown reads as foliage.
They used to hang one or two to a twig. Still tinted by section, still bud in,
rustle, shiver on hover, and fall one at a time.

Where: `home/life.js` only: `PER_SECTION`, the leaf setup in `anchor()` and
`sorted`, `leafAngle()`, `tone()` and `oval()` (replace `drawLeaf()`), the
"Leaves on the tree" and "Falling and fallen leaves" blocks in `over()`, and
where a falling leaf starts in `update()`.

Depends on: H0, H2, H3. Works without the animals or H1.

To port: apply those pieces to `main`'s `life.js`.

### H16. Quieter tern and hummingbird
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: Travel's tern is about a quarter smaller and Training's hummingbird a
little over half its old size. Both lose the dark rim around them and wear softer,
warmer colors. The other animals are unchanged.

Where: `home/life.js`: `PAINT.tern`, `PAINT.hummer`; `rim()` is gone.

Depends on: H14, and `tone()` from H15.

To port: with H14.

### H17. A feeder for the hummingbird
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: a small sugar water feeder hangs on a wire from Training's branches, in
the emptiest spot there. The hummingbird flies to it when the page opens,
instead of to a twig, and never lands: it hovers with its bill in the flower,
slips back, and comes in again, a bubble going up the bottle. It leaves after 8 to 10 seconds and comes back for 7 to 12
every 16 to 32. Only the first visit lights Training's name. With reduced motion the feeder hangs
still, without the bird. `?off=feeder` puts the bird back on its twig;
`?visit=hummer` brings it back after 2 seconds.

Where: `home/life.js`: `FEEDER`, `placeFeeder()`, `hanging()`, `drawFeeder()`,
the hummer lines in `spotFor()`, `land()` and `updateFlock()` (including the
'away' state).

Depends on: H14, H16.

To port: with H14.

### H18. The tern flies like a tern
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: a jointed wing (arm and longer hand) worked out in three dimensions, in
place of one flat shape stretched up and down. Near true proportion: the span is
over twice the body. What's from measurements:
- 3.7 wingbeats a second: common tern, 3.7 +/- 0.7 (Wakeling & Hodgson 1992, J Exp
  Biol 169). No measured rate for the Arctic tern turned up; it's close in size.
  Pennycuick's 1996 formula gives about 4 for an Arctic tern.
- Steady flapping, not gliding: what Hedenstrom & Akesson 2016 tracked (9.8 m/s).
- Fastest beats at take-off, body and tail near upright to brake for landing:
  pigeons (Berg & Biewener 2010, J Exp Biol).
The body bobs about 2 px a beat, from gravity over the beat rate squared. By eye:
how far the wrist folds and the hand lags on the upstroke, the raised wings after
landing. Not to scale: its speed. At 9.8 m/s it would cross the page in under a
second, so it flies in slower.
It comes in under the name (over it on a phone), swings up to the twig, rears
back, fans its tail, reaches with its feet, holds its wings up, then folds them.

Where: `home/life.js`: `FLIGHT.tern`, `beat()`, `stroke()`, `between()`,
`PAINT.tern`, the tern lines in `updateFlock()`, `b.reared` in `land()`.

Depends on: H14, H16.

To port: with H14.

### H19. A black squirrel
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: the Kitchen's squirrel is now a southern Ontario black squirrel, which is
an eastern gray squirrel in its black form. A bit bigger than the red one was,
with a longer, fuller tail, rounded ears, a dark belly and rusty brown in the
tail. On the dark theme the coat is a lighter brown-black with a soft sheen
along the back and tail, or it would vanish; on the light theme it's near black.
The tail streams out behind when it runs. The later visits use it too.

Where: `home/life.js`: `SQUIRREL`, `paintSquirrel()`, its size and tail angle in
`PAINT.squirrel` and `drawSquirrel()`.

Depends on: H7, H14.

To port: with H14.

### H20. The squirrel buries an acorn, and you can dig it up
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: the squirrel runs in, climbs to the Kitchen's limb, tugs an acorn off its
twig, nibbles it, carries it down head first, digs, drops it in and pats the
soil into a little bump. Then it goes home to its limb and stays. Click, tap or
press Enter on the bump and the acorn pops out; the squirrel comes down, picks
it up and buries it again, as often as you like. A new acorn grows on the twig.
The bump stirs when you point at it. This replaces the squirrel leaving after
16 to 20 seconds, and the separate later visits (H7). It's a real button ("Dig up
the acorn"), 52 by 44px. With reduced motion there's no squirrel or bump, as
before. `?off=acorn` goes back to a visiting squirrel only.

Where: `home/life.js`: `updateGatherer()`, `along()` (was `scamper()`),
`throwSoil()`, `digUp()`, `updateBump()`, `drawTreeAcorn()`, `drawStash()`,
`paintAcorn()`, `PAINT.squirrel`. `home/home.css`: `.bump`.

Depends on: H14, H19.

To port: with H14.

### H21. A red-bellied woodpecker that moves like one
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: the green woodpecker was a European bird. It's now a male red-bellied
woodpecker, a year-round bird around Philadelphia: red from bill to nape, zebra
back, pale face, a blush on the belly. How it moves, from measurements:
- Flight: bursts of flapping, then wings shut and a coast. 12.2 beats a second,
  0.44 s flapping, 0.42 s coasting: a hairy woodpecker's (Tobalske 1996, Auk 113,
  via Birds of the World). No figures for a red-bellied turned up; same weight.
- Drumming: 18.5 strikes a second for about a second; reported 18 to 19.
- Climbing: hitches, both feet letting go at once, propped on its stiff tail;
  backs down tail first.
- Pecking swings the whole body from the hips with the tail braced (Antonson et
  al., J Exp Biol, on downy woodpeckers).
By eye: how far it leans, the slow foraging taps (about 3 a second), how high it
bounds, and the time between bouts. It lands higher on the limb than before, and
is drawn in front of the squirrel climbing past.

Where: `home/life.js`: `PECKER`, `FLIGHT.pecker`, `updatePecker()`,
`peckerLean()`, `drawPecker()`, `paintPecker()`, `PAINT.pecker`. `beat()` takes a
rate. `paintBird()` is only the Library's bird again.

Depends on: H14, H18 (`stroke()`, `between()`).

To port: with H14.

### H22. A great horned owl, flying quietly
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What: the owl is now a great horned owl, Pennsylvania's most common and largest:
barred belly, white bib, rusty face with a dark edge, yellow eyes. It used to
slide in facing you; now it flies side on, seen a little from above, and turns to
face you once it's down. From measurements of a great horned owl flying perch to
perch (Beratlis et al. 2020, Integr Comp Biol): 4 beats a second, the wingtip
moving about 0.4 of a wing's length each way, a longer upstroke than downstroke,
wings of 57 cm with a 19 cm chord, drawn to scale with the body. Then a long
glide, and it rears up to brake at the end of it, as other raptors do. It comes
from below the branch, stops as it arrives, folds its wings and shakes its
feathers down. By eye: the length of the glide, the split of the stroke (44% down),
and the bob. Quiet: it barely moves the leaves when it lands, where the others
shake them. Its speed is slower than the 5.2 m/s measured. It lands last.
The plum in its wings is gone; it's the real bird's browns.

Where: `home/life.js`: `OWL`, `FLIGHT.owl`, `owlStroke()`, `GLIDE`, `drawOwl()`,
`paintOwl()`, `PAINT.owl`, the owl lines in `land()`, its times in `makeFlock()`.

Depends on: H14, H18 (`beat()`, `between()`).

To port: with H14.

### H23. One at a time, and they stay where they were
Status: on main (e06683e), on main's tree shape and hanging leaves (without H1, H4, H15)

What:
- The five arrive one after another, left to right, landing about every 1.25
  seconds (1.8 to 6.8 s) instead of all inside three and a half. The hummingbird
  returns every 45 to 90 seconds instead of 16 to 32.
- Going to a section and back leaves everything in place: who's where, the
  acorn, the leaves. Nobody arrives twice. If you leave before someone has
  arrived, they're there when you return. Time stops while you're away, also in
  another tab. A reload, a new tab, or half an hour away starts over.
- Resizing the window no longer makes the leaves bud again or resets the
  woodpecker.
- Faster: fixed wobble, sway and roots are remembered instead of worked out for
  every branch every frame (the tree is identical, pixel for pixel); a twig's
  leaves share their maths; four leaves to a cluster, was five.
  Script per frame, desktop / phone size, in headless Chromium: main 4.1 / 1.3 ms,
  before 7.5 / 3.5, now 4.0 / 1.3. Script and painting in software: main 9.8 / 3.1, before
  18 to 28 / 9, now 13.3 / 5.7. What's left over main is painting the leaves.

Where: `home/life.js`: times in `makeFlock()`, `keep()`, `restore()`, `shifted()`,
`KEEP`, the `kept` lines in `anchor()`, `aim()`, `oval()`, `where()`.
`home/grove.js`: `seen` in `frame()`, `jitter()`, `sway()`, `keepRoots` in
`build()`, `gap()` asks `life.where()`.

Depends on: H14 to H22. The `grove.js` caching stands alone and could go to
`main` by itself.

To port: with H14.

### H24. Music, on a stump beside the tree
Status: on main (d772de9), on main's tree shape

What: the way to the Music page that leaves the tree and Projects alone. A sawn
stump on the ground left of the roots; its rings are a record's grooves, with a
blue label and a twig grown over as the tonearm. Its name sits under it, faint
like the others. Pointed at or focused: the rings light, the twig comes down and
it turns at 33 1/3. Picked: the camera rises over it and drops through the
spindle hole, which is the Music page's background; coming back pulls out of it.
The label darkens on the way in, so nothing bright fills the screen.

Where:
- `home/stump.js` (new): the drawing, where it goes, where the camera goes.
- `home/grove.js`: `STUMP`, `off`, `placeStump()`, one line in `gap()`, `draw()`
  and `drawDive()`, and its own few lines in `frame()`.
- `home/life.js`: `acornReach()`, so the stump keeps clear of the squirrel's mound.
- `home/home.css`: `--stump-*`, `--leaf-music`, `--music-ground` (keep that one the
  same as `--ground` in `music/music.css`), `.on-ground`.
- `index.html`: the sixth link in `nav.limbs`, `stump.js` in `afterPaint`, and
  `new GroveStump()`.

Depends on: X7, and the Music page (M1 to M3). Works with either tree shape.

To port: all of the above.

### H-docs. Home design notes
`home/DESIGN.md` (new) and the "Life around the tree" section of
`home/README.md`. Port along with whatever H features go over, trimmed to
match.

---

## Projects

### P1. Projects open into a full-width stage
Status: on main (134b623)

What: when a project expands, its writing stays in the column, and a `.stage`
holding the demo and pictures widens out of the column to nearly the full
screen (up to 1200px).

Where:
- `projects/index.html`: in each `.more`, a `<div class="stage">` wrapping a
  `.showcase` (demo or images, then `<p class="caption">`); the inline expand
  script at the bottom (replaced: now plays the widening with `stage.animate`).
- `projects/projects.css`: the block under "The stage: when a project opens"
  (`body.pro { overflow-x: clip }`, `.stage`, `.caption`), and "Wider demos
  once they have the room" (`.stage .gps`, `.stage .ba`, `.cards`, and the
  900px and 640px media queries after it).

Depends on: nothing. P2 and P3 sit inside it.

To port: copy the CSS blocks and expand script; wrap each project's demo in
`.stage > .showcase`, moving its old `.demo-note` text into `.caption`.

Commit: 78d9b3e

### P2. Numbered decisions
Status: on main (134b623)

What: under each stage, up to four numbered decisions: optional picture or
small live figure, a short name, one or two sentences on why. Copy is a first
draft from the READMEs. The cycling computer's decisions were removed in P9,
This site's in P14, the Cookbook's in P15, and Folio's are titles only since P13.

Where:
- `projects/index.html`: `<ol class="decisions">` inside each `.stage`.
- `projects/projects.css`: `.decisions` block, `.d-shot`, `.d-type` (with
  `d-raw` / `d-out` keyframes), `.d-files`, and their reduced-motion rules.

Depends on: P1 (layout). Could live in the column without it, narrower.

Commit: 78d9b3e

### P3. Folio working miniature
Status: on main (134b623)

What: a hi-fi, working copy of Folio in its own colors and Inter: typing,
word count (and selection count), Markdown-style shortcuts, toolbar
formatting, outline sidebar, light and dark, focus mode that fades the whole
page (Esc to leave). Replaces the old textarea pad.

Where:
- `projects/folio-demo.js` (new) and its `<script>` tag in `index.html`.
- `projects/index.html`: the `<div class="fo" data-folio ...>` block in the
  Folio stage; Inter added to the Google Fonts link in `<head>`.
- `projects/projects.css`: everything under "Folio, in miniature" (`.fo`
  tokens, chrome, page, checklist, focus mode, 760px query).

Depends on: P1 for its width (works in the column, cramped). The old pad
(`folioPad()` in `projects.js` and `.pad` CSS) is unused once this is in;
remove it when porting.

Commit: 78d9b3e

### P4. Folio screenshots in the decisions
Status: on main (134b623)

`projects/img/folio-focus.webp`, `folio-dark.webp`, `folio-light.webp`
(copied from Folio's website assets), used by two of Folio's decisions.
Depends on P2.

Commit: 78d9b3e

### P5. Leaf-shaped status light
Status: on main (134b623)

What: the green "live" dot is a tiny leaf, tying back to the home tree.

Where: `projects/projects.css`, "The status light is a small leaf" rule.

Depends on: nothing.

Commit: 78d9b3e

### P6. Bigger tap areas
Status: on main (134b623)

What: the small mono links (site, source, open), breadcrumb `~`, "Back to the
tree", and the expand button (44px on phones) get comfortable tap areas
without moving visually.

Where: `projects/projects.css`: "Bigger tap areas for the small monospace
links", "Breadcrumb and footer links get a comfortable tap area", and
`.expand` / `.project` in the 640px query.

Depends on: nothing. Worth porting regardless.

Commit: 78d9b3e

### P7. Copy edits that came with the stages
Status: on main (134b623)

- Cycling computer "Next": removed entirely in P9 (the status already says
  in progress).
- Folio "How it works": autosave, crash recovery and the Word warning moved
  here from the decisions.
- This site: "How it works" folded into the decisions (and both the
  decisions and "Next" removed in P14).
- Cookbook "How it works": trimmed to one line (then removed in P15, with
  its decisions and "Next").
- Petal UI: the old "How it works" paragraph folded into the decisions.

Depends on: P2 (otherwise the trimmed text loses information).

Commit: 78d9b3e

### P8. Projects close the way they open
Status: on main (134b623)

What: collapsing a project plays the opening backwards: the stage narrows
back into the column and fades (420ms), the writing under it fades, then the
project folds away. Reopening mid-close just stays open. Applies to every
project with a stage.

Where:
- `projects/index.html`: the inline expand script (closing branch with
  `more._closing`, the `folded()` / `full` keyframes shared with opening).
- `projects/projects.css`: `.more.is-closing > :not(.stage)` at the end.

Depends on: P1.

Commit: 0e1fdf1

### P9. Cycling computer: labeled panels
Status: on main (134b623)

What: each of the three panels has its own label and one line right under
it: "Raw GPS feed" (click a sentence to decode it), "Planned screen", and
"Decoded sentence". Replaces the old caption that said left and right (which
didn't match the layout) and the three decision cards. The "Next" section is
gone; the caption is now just "A simulated ride up Kelly Drive, running in
the browser."

Where:
- `projects/index.html`: the `#more-bike` block; each panel wrapped in
  `<figure class="gps-part">` with a `<figcaption><b>Label</b> text</figcaption>`.
  `projects.js` needs no change (it finds `.feed` and `.decoded` inside
  `[data-gps]`).
- `projects/projects.css`: the "Cycling computer (P9)" block at the end.

Depends on: P1 for the three-across layout (on main's narrow column the
panels would stack, which still works).

Commit: 1978fd5

### P10. Folio miniature follows the site's theme
Status: on main (134b623)

What: the miniature opens in light if the site is in light mode and dark if
dark, and flips when the site's switch is used. Its own button still flips it
independently. Caption now says "switch between light and dark".

Where: `projects/folio-demo.js`, `setTheme()` and the `themechange` listener
(replaces the old click handler); the caption in `projects/index.html`.

Depends on: P3.

Commits: 05cfb08, 01add1e

### P11. Sun and moon on Folio's theme button
Status: on main (134b623)

What: a sun in light mode, a moon in dark (was a plain circle in light).

Where: two inline SVGs (`.fo-sun`, `.fo-moon`) inside the
`[data-fo-theme]` button in `projects/index.html`; the "Sun in light, moon in
dark (P11)" rules in `projects/projects.css` (replace the old
`.fo-mode::before` rules).

Depends on: P3.

Commit: 8de0b56

### P12. Softer shadow on the Folio miniature
Status: on main (134b623)

What: `box-shadow` on `.fo` from `0 30px 80px rgba(0,0,0,0.45)` to
`0 8px 24px rgba(0,0,0,0.28)`, so it no longer spills over the caption.

Where: `.fo` in `projects/projects.css`.

Depends on: P3.

Commit: 5c773ee

### P13. Folio decisions: titles only
Status: on main (134b623)

What: the four Folio cards keep their pictures and titles, no paragraph:
Focus mode, Formatting from the keyboard, Multiple file support (was "Your
files, not an account"), Light and dark. Folio's "Next" is now "I'll keep
using it for my own writing, iterating on it and releasing new versions."

Where: the `ol.decisions` and the last `<p>` in `#more-folio`,
`projects/index.html`.

Depends on: P2, P4.

Commit: f8a972f

### P14. This site: no decisions, no Next
Status: on main (134b623)

What: the "This site" project shows just the original tree sketch and its
caption when opened.

Where: `#more-site` in `projects/index.html` (the `ol.decisions` and the
`Next` heading and paragraph removed).

Depends on: P1.

Commit: 3358ae3

### P15. Cookbook: share cards only
Status: on main (134b623)

What: opening the Cookbook shows the three share cards and one caption:
"Every recipe has its own look when you share it: the dish, the details that
matter, in the style of the cookbook." Its decisions, "How it works" and
"Next" are gone.

Where: `#more-cook` in `projects/index.html`.

Depends on: P1 (the cards and `.cards` CSS live in the stage).

Commit: 57f2acf

### P16. Folio miniature starts blank
Status: on main (f54141d)

What: the sample document ("The quiet draft") is gone. The page starts empty
with the placeholder "Start writing. What you type stays local."
and the title reads Untitled.folio. Whatever is typed is saved to
localStorage (`folio-demo`) and comes back next visit; clearing the page
clears it. Shortcuts still work from the first line.

Where:
- `projects/index.html`: the empty `.fo-page` with `data-placeholder`, and
  the title in `.fo-top`.
- `projects/folio-demo.js`: `KEY` and the restore line, `checkEmpty()`, the
  save in `touched()`, the `focus` handler that adds a first paragraph.
- `projects/projects.css`: `.fo-page { position: relative; }` and
  `.fo-page.is-empty::before`.

Depends on: P3.

Commit: fe49a42

### P17. Folio miniature: Paragraph style and Font menus work
Status: on main (13db544)

What: the two dropdowns were labels only. Now they open menus like the
app's: Paragraph style (Normal text, Title, Heading 1 to 4, each shown at its
size, with its shortcut) changes the current paragraph; Font (Folio's ten:
Inter, Arial, Georgia, Lora, Source Serif, Times New Roman, Verdana, Trebuchet
MS, Courier New, JetBrains Mono, each in its own face) changes the selection.
Both show the current style and font as you move around. Headings in the page
now use Folio's Inter instead of picking up this site's heading font.

Where:
- `projects/index.html`: the two `button.fo-select[data-fo-menu]`, the
  `.fo-menu` element, and Lora, Source Serif 4 and JetBrains Mono added to the
  Google Fonts link.
- `projects/folio-demo.js`: "Paragraph style and Font menus (P17)" section,
  `savedRange` / `restoreSelection()`, `refreshMenus()` called from
  `refreshState()`.
- `projects/projects.css`: `button.fo-select`, `.fo-menu`, `.fo-page h2-h5`
  font reset, `.fo-page h5`.

Depends on: P3.

Commit: b6f3cd6 (with P18)

### P18. Folio miniature: hover labels and shortcuts
Status: on main (13db544)

What: hovering (or tabbing to) any toolbar button shows a small label with
its name and shortcut, written for the visitor's computer (⌘B on a Mac,
Ctrl+B elsewhere). The shortcuts match Folio's menus and all work in the
demo: Bold ⌘B, Italic ⌘I, Underline ⌘U, Strikethrough ⇧⌘X, Bulleted list
⇧⌘8, Numbered list ⇧⌘7, Checklist ⇧⌘9, Normal text ⌥⌘0, Heading 1 to 4
⌥⌘1 to ⌥⌘4, Document outline ⌥⌘A, Focus mode ⇧⌘F.

Where:
- `projects/index.html`: `data-tip` / `data-kbd` on each toolbar button, the
  `.fo-tip` element.
- `projects/folio-demo.js`: "Hover labels and keyboard shortcuts (P18)"
  section (`kbdText()`, `showTip()`, the shortcut `keydown` handler);
  `setTheme()` updates the theme button's label.
- `projects/projects.css`: `.fo-tip`.

Depends on: P3, P17 (style shortcuts).

Commit: b6f3cd6 (with P17)

### P19. When the first tree was built
Status: on main (13db544)

What: the This site caption now reads "One of the first things I ever built,
in 2021, was a fractal tree in Processing." A year instead of "six years ago"
so it doesn't go out of date.

Where: the `.caption` in `#more-site`, `projects/index.html`.

Depends on: nothing.

Commit: f9c81b0

### P20. Cookbook entry removed
Status: on main (7add6aa)

What: the Cookbook is no longer listed on the Projects page. The Kitchen itself
is untouched, and Petal UI still links to it.

Where: `projects/index.html`; the `.cards` styles in `projects/projects.css`.

### P21. Petal UI above This site
Status: on main (7add6aa)

What: the order is now Cycling computer, Folio, Petal UI, This site, H-47.

Where: `projects/index.html`.

### P-docs. Projects design notes
`projects/DESIGN.md` (new) and "The stage" section of `projects/README.md`.

---

## Library

### L1. Books you can read and hit on a phone
Status: on main (1b23cbf)

What: on a phone the spines are as tall as on a desktop and about 60% thicker
than before, all by the same factor, so a thin book still looks thin. The smallest
title goes from 8.75px to 11px. Each book's target is 44px wide or more on a
phone; a thin book borrows room from its neighbors, and targets never overlap.
(With a mouse the thinnest, The Transparency Society, gets 24px.) The
"tree" and "Back to the tree" links are 44px tall on touch.

Where: `library/library.js`: `SPINE`, `measure()`, `titleSize()`, and the
block "Every book aims for a target". `library/library.css`: `.spine > .hit`,
the `(pointer: coarse)` block, and the phone `.shelf` height removed.

Depends on: nothing.

### L2. The book under the cursor says its name
Status: on main (1b23cbf)

What: hovering a book, or reaching it by keyboard, shows its title level above
the shelf and dims the other books, like the names on the tree (H11).

Where: `library/library.js`: `showName()`, `hideName()` and their listeners.
`library/library.css`: `.shelf.is-choosing`, `.spine-name`, and
`position: relative` on `.shelf-wrap`.

Depends on: nothing.

### L3. You can see which book is open, and how to put it back
Status: on main (1b23cbf)

What: an open book used to leave a blank gap. Its place is now a tint of the
book with its title, and pressing it puts the book back. "Put it back" is
drawn as a button instead of small italic text.

Where: `library/library.css` only: `.spine.is-out` and `.close`.

Depends on: nothing.

### L4. A whole bookcase
Status: on main (80f3509)

What: the plank is now a low wooden bookcase with depth, legs, two plants and
bookends. Top shelf: reading now and up next. Below: finished. Labels sit on
the shelves' front edges. Full shelves spill onto new ones; plants give up
their room first. Spines read top to bottom, with rounded hardcovers and flat
paperbacks. Up next is wrapped in brown paper instead of a dashed outline.
Books tip out on hover and slide toward you when taken. The mouse runs inside
its shelf. The line under the heading says which shelf is which.

Where: all in `library/`: `library.js` ("The bookcase" block, `letter()`,
`pulled` in `fly()`), `library.css` ("The bookcase" block, covers, `.run`),
`critters.js` (`perches()`, `wander()`, `mouse()`), `index.html`, both docs.

Depends on: L1 to L3 (on main).

To port: copy the `library/` folder.

### L5. Books tilt off the shelf
Status: on main (4f34d25)

What: a hovered book leans off the shelf toward you on its bottom edge and shows
the tops of its pages, instead of swelling. Taking one leans it further, then it
glides to the desk; putting it back does the reverse. The shelves are 14px
taller so a leaning book clears its name.

Where: `library/library.css`: `.spine-top`, `.spine:hover`, `:focus-visible`.
`library/library.js`: `TILT`, `LIFTED`, `TAKEN`, `pose()`, `fly()`, `take()`, `OPENING`.

Depends on: L4 (on main).

To port: copy the `library/` folder.

---

## Travel

### T1. Trips look like they open, and say what's inside
Status: on main (2b7a437)

What: every trip in the list has a small arrow that turns up while it's open,
the same one as "About me" on the home page. A trip with photos says how many
photos and videos it has. The stops line no longer starts a line with a dot.

Where: `travel/travel.js`: the "Newest first" loop (`stopLine`, `pics`).
`travel/travel.css`: `.ch-head::after`, `.ch-pics`.

Depends on: nothing.

### T2. A dot lights its trip in the list
Status: on main (2b7a437)

What: with the whole globe showing, hovering a dot also lights the trips it
belongs to, so you can see where a click goes. The list already lit the globe;
now it works both ways, like the tree (H11).

Where: `travel/travel.js`: the end of `setHover()`. `travel/travel.css`: `.chapter.lit`.

Depends on: T1 for the arrow's color.

### T3. 44px targets
Status: on main (2b7a437)

What: the zoom and "Whole globe" buttons go from 40 to 44px, and "tree" and
"Back to the tree" get 44px on touch. Dots already took a finger within 24px.

Where: `travel/travel.css`: `.zoom button`, `.whole`, the `(pointer: coarse)` block.

Depends on: nothing.

---

## Music

### M1. Music page: the crate
Status: on main (f52b44f), without the skeleton (X9)

What: a new page at `/music/`. A turntable beside a crate of six records. The
first is the year: a groove a week, once around is a day, and it plays as a
melody, one note a week. The other five are the top songs, streamed through
Spotify's embed player; each cover is a fractal tree grown from the song's
length. Click a record or drag it onto the deck. The line of notes scrubs the
year. "Down to the needle" swoops to a 3D view from the side.

The 2026 top songs and artists are real. Every other number is sample data
until the Spotify history arrives (`music/README.md`). Nothing links here from
the tree yet.

Where:
- `music/`: the whole folder (new).
- `vercel.json`: the `/music` to `/music/` redirect.
- `.vercelignore`: `music/tools`.

Depends on: nothing. Uses `shared/` as it is.

To port: copy the folder and those two lines. Before it goes live: real data,
a place on the tree, a line in `sitemap.xml`, a row in the README.

### M2. Music page: the stereo
Status: on main (f52b44f), without the skeleton (X9)

What: the Music page as one hi-fi cabinet. The turntable is real 3D, seen from
the front at an angle, with working light and shadows; a record slides out of
its cover, flies over, tilts and lands. The receiver holds the year as a lit
tuner dial (drag it, turn the knob, or use the arrow keys), two meters with real
numbers, and Spotify's player in a drawer. Totals are a tape counter, top
artists are level meters. With a song on, the dial lights the weeks it was
played. Changing the year dips the lamp and trades the records. Light mode is
the silver-faced version.

Where: `music/`: `deck.js` (new), `index.html`, `music.css`, `music.js`,
`needle.js` (takes its camera from `deck.js`), `tools/build-music.mjs` and
`data.js` (songs per week; weeks per top song).

Depends on: M1.

To port: with M1, the whole folder.

### M3. Music page: midnight blue
Status: on main (f52b44f), without the skeleton (X9)

What: the Music page in midnight blue with blue lights and an orange pointer, in
dark and light. Max picked it over the oxblood original and a honey one, which
are gone (all three: 78eee73).

Where: `music/`: the variables at the top of `music.css`, `look` in `music.js`,
`icon.svg`.

Depends on: M2.

To port: with M2, the whole folder.

---

## Shared

### X2. A tab icon for every page
Status: on main (066afcf)

What: each page gets its own browser tab icon, like the Kitchen's sprig:
- Home: a small fractal tree, its five limbs tipped with leaves in the
  section colors (`home/icon.svg`)
- Projects: a green prompt on a black terminal tile (`projects/icon.svg`)
- Library: book spines on a shelf, in the Library's spine colors
  (`library/icon.svg`)
- Travel: an orange pin over a dashed route (`travel/icon.svg`)
- Private (login, hub, finance): three bands in the private side's colors
  (`private/assets/icon.svg`, which the login page can load since
  `/private/assets/` is open in `middleware.js`)

Where: the five SVGs above, and one `<link rel="icon" type="image/svg+xml">`
at the top of `<head>` in `index.html`, `projects/index.html`,
`library/index.html`, `travel/index.html`, `private/login.html`,
`private/index.html` and `private/finance/index.html`. The Kitchen keeps its
script-drawn sprig.

Depends on: nothing. Safe to port alone; the home tree icon doesn't need the
leaves on the page.

Commit: fab0c2e

### X3. Vercel Web Analytics
Status: on main (c2ec9bb)

What: Web Analytics switched on for the project, and its script added to the
public pages, so visits, page views, referrers, countries and devices show up
in the Vercel dashboard (and can be asked about here). No cookies. Not added
to the private pages (login, hub, finance, workouts) or to the Kitchen's
`/kitchen/r/...` share pages, which redirect straight to the Kitchen.

Where: three lines before `</head>` in `index.html`, `kitchen/index.html`,
`library/index.html`, `projects/index.html` and `travel/index.html`. A new
public page needs the same three lines.

Commit: c2ec9bb

### X4. Share links on maxgibbard.com
Status: on main (c7a124f)

What: every shared link preview (each recipe's share page and the home page)
and the share-card tool now use https://www.maxgibbard.com instead of the old
vercel.app address. README too.

Where: `kitchen/r/*/index.html` (canonical, og:url, og:image, twitter:image),
`index.html` (og:url, og:image, twitter:image), `kitchen/tools/share-cards.mjs`
(`SITE`), `README.md`.

Commit: c7a124f

### X5. This branch is the UI lab, and says so
Status: stays on this branch, never goes to main

What: the note at the top of `README.md`, `CLAUDE.md` (the rules, for Claude),
and the opening of this file. Also brought the branch up to date with `main`
(35 commits).

---

### X6. The tree travels between pages
Status: dropped, replaced by X7

The crown shrank into a small tree beside the "tree" link and grew back. Max:
"kind of a basic motion"; wanted something that plays into the fractal maths. The
code is in 1ee0140.

### X7. Fly through the branch
Status: on main (608c2b9), on the original tree shape

What: every branch is a smaller copy of the whole tree, so picking a section
flies into that section's branch. The other sections fall away, the branch
unfolds into a tree of its own, and the camera goes through a gap between its
twigs, so everything rushes past the edges of the screen and is gone. The next
page is there. Turning and zooming at once around one point is a logarithmic
spiral. The tree isn't enlarged like a picture: its own rule (stop when a
branch is too short to see) runs again every frame, so new twigs keep growing in.
Going home, the branches come in from the edges and pull back until that branch
is one of five. The leaves come along; the animals fade out early. With reduced
motion, or from a page that isn't on the tree (Music, for now), the page just
changes.

v1 aimed at the tip of a twig, so the tree never left the screen and the page had
to fade in over it. It also lagged: a slow start, full Retina resolution, more to
draw the deeper it went, and a frozen screen while the next page loaded. v2 moves
from the first frame, draws at most `DIVE_PIXELS`, gets lighter as it goes, and
has the browser build the next page during the flight (Chrome and Edge; in others
the wait, if any, falls after the tree has left the screen).

Where:
- `home/grove.js`: `DIVE_MS`, `RISE_MS`, `DIVE_ZOOM`, `DIVE_PIXELS`, `DIVE_DEPTH`,
  `REACH`; the "The dive (X7)" section (`gap()`, `around()`, `clearance()`,
  `diveDepth()`, `sharpness()`, `drawDive()`, `enter()`, `load()`, `leave()`);
  `walk` in `grow()`; `look()` split out of `draw()`; `least` in `widthFor()`;
  `still`; the dive lines in `frame()` and `fit()`; the `click` listener on the
  names; `go()` calls `enter()`.
- `home/life.js`: the `v.dive`, `v.away`, `v.into` and `v.leaves` lines in `over()`.
- `home/home.css`: `.is-diving`, `.is-rising`.
- `index.html`: `var grove`, the `pagereveal` listener, `#grown` and its
  `expect` link, the `speculationrules` prefetch.
- `shared/house.css`: the block after `@view-transition`.

Depends on: H11 (the names). H12, H1 and the animals aren't needed.

To port: all of the above. On main, tapping a branch the second time calls `go()`,
so it works there as it is.

### X8. Pages show themselves first
Status: on main (608c2b9)

What: the end of a flight looked frozen on a phone. Between two pages the browser
holds the old one still until the new one's first frame, and every page did its
heavy work (the globe, the shelf, the cookbook, the tree) before that frame. Now
the page shows itself, then does the work, and what the work fills in fades in.
Also, the homepage fetches the sections ahead of time (on the first tap, on
pointing at a name, and all of them once it has settled, unless the visitor is
saving data), files may stay in the browser's cache for five minutes, and if a
page still isn't ready the flight drifts among the branches until it is.
Measured on a simulated phone (4x slower processor, 150ms per request): the
freeze went from 250 to 470ms to 100 to 150ms going in, and from about 500 to 90
going home.

Where:
- `shared/arrive.js` (new) in every public page's `<head>`; `afterPaint([...])`
  in place of the script tags at the end; `data-late` on what they fill in, and
  its rules in `shared/house.css`. Kitchen's script starts with `afterPaint(`.
- `home/grove.js`: `warm()`, `warmAll()`, `DRIFT_FROM`, `DRIFT_TO`, `diveDepth()`.
- `vercel.json`: the two `Cache-Control` entries. After a deploy a returning
  visitor can see the old version for up to five minutes.

Depends on: nothing, except that the `grove.js` part belongs to X7.

### X9. Skeleton screens
Status: trying

What: while a page is still being built, its shape is already there: the empty
bookcase, the bare globe and trip list, the turntable and crate, the cookbook's
sheet (a recipe's page when the link names one), the bare tree on the homepage,
and the log, books and watchlist on the private side. Each uses the page's own
containers, so nothing moves when the real thing fades in over it. Only the
placeholders breathe, slowly; nothing with reduced motion. It waits 140ms before
showing, so a fast load never flashes one. Flying home (X7) skips the bare tree.
Projects has no skeleton: its words are in the HTML and show at once, so only
its screenshots get a tinted place. Photos in the Kitchen and Travel's album
hold their place too.

To look at one: add `?skeleton` to any public page to hold it, or
`?skeleton=2000` for two seconds.

Also fixed: a private app that couldn't load could sit on "Loading" for good;
every tab now says so.

Where:
- `shared/skeleton.css` (new), linked after `house.css` (private: after `app.css`
  or `base.css`); the `hold`, `filled()`, `aria-busy` and `is-arriving` parts of
  `shared/arrive.js`.
- A `.skel` block in `index.html`, `library/`, `travel/`, `music/` and
  `kitchen/index.html`, and a "Before the ... in" block at the end of each
  stylesheet. Travel's `#tally` holds its labels from the start.
- `home/tools/skeleton-tree.mjs` (new) draws the homepage's bare tree from
  `grove.js`. Run it again whenever the tree changes shape.
- `library/critters.js`, and the `#main` selectors in `kitchen/index.html`: so
  they find the real page, not the skeleton. In `music.css`, `#artists` rules
  became `.acts` ones so both can use them.
- Private: `private/assets/skeleton.js` (new); `data-skeleton` blocks in the two
  apps' `index.html`; `waitIn()` and `waitingRows()` in `finance/js/`; the catch
  blocks in `hub.js` and both `app.js` files.

Depends on: X8. The Music part needs M1.

To port: all of the above without `music/`, then run
`node home/tools/skeleton-tree.mjs` on `main`, whose tree has its original shape
(H1 stays here). Add `home/tools` to `.vercelignore`.

### X10. Home stays on screen
Status: on main (232a2a2), except the sign-in page, which keeps its plain link there

What: a friend couldn't find the way back from a section. The link said "tree"
(or `~` on Projects), was small and muted, and scrolled away. Now every section
has a green tree and the word "Home" above its title. When it reaches the top of
the screen it stays there as a 48px bar, with the page's name across from it. On
a recipe or cook day, "Kitchen" sits beside it and goes back to the recipe list.
The link at the bottom says "Back to home". It's one link the whole time, 48px
tall, and the tree is the same green in every room.

Where:
- `shared/house.css`: `--bar`, `--way-home` and the "way home" block at the end.
  The rooms' own `.path` rules are gone; Projects keeps its name in mono, the
  Kitchen its width.
- `shared/way-home.js` (new) says where the link rests, so its background can
  match the page there, and when to show the page's name.
  `shared/icons/tree.svg` (new).
- The `.path` nav, the script tag and the footer link in `travel/`, `library/`,
  `music/`, `projects/` and `kitchen/index.html`, `crumbs()` in the Kitchen, and
  the nav in `private/login.html` (no bar there, it doesn't scroll).
- `--sky` in `travel.css`, `music.css` and `projects.css`: the page's fade, named
  so the bar can wear it too. In `library.css` the glow starts below the bar.
- Travel: the globe sticks under the bar (`--bar` in `travel.css`; `overGlobe()`
  and `underGlobe()` in `travel.js`).

The bar is the link itself with a plain solid background. Keep it that way:
Safari doesn't paint a `border-image` on an element with no border (Chrome does),
and anything that has to turn solid on scroll loses to a fast flick. Check
changes here in WebKit, not only Chrome (`apt install webkit2gtk-driver`).

Depends on: nothing.

To port: all of the above. No part of it needs another experiment.

To test: hand someone the phone halfway down Travel and ask them to get home.

## Log

- 2026-12-17: Branch created. H0, H1 v1, H2 to H8; P1 to P7.
- 2026-12-17: Max: the tree looked awkward; wanted a shorter trunk, more room
  for branches, a crown that doesn't fizzle at the top; likes the leaves. H1 v2.
  Added feature switches and this file.
- 2026-12-17: Max: more leaves, slightly bigger. H2 v2.
- 2026-12-17: Max likes the full-width expand. Wants it to animate back in on
  close (P8). Cycling computer: the left/right caption was wrong; label the
  three panels with text beside each label instead, drop the cards and the
  Next section (P9).
- 2026-12-17: Folio: start in the site's theme (P10), a real sun icon (P11), a
  lighter shadow (P12), cards with titles only, third renamed Multiple file
  support, new Next line (P13). This site: drop its cards and Next (P14).
- 2026-12-17: Cookbook: drop its cards, How it works and Next; new caption
  under the share cards (P15). Max is close to bringing this to main; not yet.
- 2026-12-17: Projects page (P1 to P15) pushed to main as 134b623, with the
  old Folio textarea pad removed. Home (H0 to H8) stays here.
- 2026-12-17: Family's hover note removed (H9). A tab icon for every page,
  like the Kitchen's (X2).
- 2026-12-17: Max approved the icons. X2 and H9 cherry-picked to main (066afcf, 6bb1a8d).
- 2026-12-18: Folio miniature: sample text out, placeholder in, like the old pad (P16).
- 2026-12-18: Placeholder now "What you type stays local." P16 on main (f54141d).
- 2026-12-18: Max worried the home page might hide Projects. Three versions of a visible Projects link to compare (H10).
- 2026-12-18: Max picked the arrow version of H10. Others removed; on main (a875d83).
- 2026-12-18: H10 label moved a little higher; on main (8548651).
- 2026-12-18: Web Analytics on, script on the public pages (X3), straight to main.
- 2026-12-18: Share links on maxgibbard.com, straight to main (X4). Folio menus working (P17) and hover labels with shortcuts (P18), on the branch for a look first.
- 2026-12-18: First tree sketch dated 2021 in the This site caption (P19).
- 2026-12-18: P17, P18 and P19 on main (13db544).
- 2026-12-18: Leaves and falling leaves on main (77c6265) on the original tree shape; pond, grass and animals stay off (switched off in FEATURES on main). Max: leaves are functional, no bells and whistles.
- 2026-12-26: Music page (M1), on the branch to try Spotify's player for real.
- 2026-12-26: Music: the year is a dropdown now, on every screen size (M1).
- 2026-12-26: Music: no orange ring on the year dropdown, just a brighter edge (M1).
- 2026-12-26: Music: the needle view draws about 1.4 to 4 times faster, same look (M1).
- 2026-12-26: Music: player rebuilt as clear states (no skipped songs, no static while paused); the needle view follows the arm and lights the grooves already played (M1).
- 2026-12-28: Max: make this branch the standing place for UI experiments, and make that obvious in the code (X5). Merged main in.
- 2026-12-28: Section names always on the tree (H11), one tap goes there with 44px targets (H12). To test: hand a friend the phone, ask them to find Projects, don't help.
- 2026-12-28: Max: do the same for the Library. Readable, tappable spines on a phone (L1), titles on hover (L2), the open book's place marked and a real "Put it back" button (L3).
- 2026-12-28: Max: animals should animate as soon as the homepage opens and land on the tree, to catch the eye and lead it to the tree (H13).
- 2026-12-28: Max loves the Library on his laptop. L1 to L3 on main (1b23cbf).
- 2026-12-28: Max: take the Cookbook off Projects (P20), Petal UI above This site (P21). Straight to main (7add6aa).
- 2026-12-28: Max: apply the same ideas to Travel. T1, T2 and T3, on the branch for a look first.
- 2026-12-28: Max: five different animals, each one subliminally matching its section (H14, replaces H13's birds).
- 2026-12-28: Max: make the Travel changes public. T1 to T3 on main (2b7a437).
- 2026-12-28: Max: put the homepage labels on main. H11 ported alone (b843fe6): the original tree shape, no animals or pond, and on a branch the first tap still lights and the second goes (H12 stays here).
- 2026-12-28: From You Zhang's portfolio (portfolio.atom63.io): one object that carries you between pages, small quick motion around it. The homepage tree does that here (X6).
- 2026-12-28: Max found X6 kind of basic and asked for something that plays into the fractal maths. X7: fly into the branch, which is itself a whole tree. X6 dropped.
- 2026-12-28: Max: likes zooming into infinite branches, but it lags, and the tree should zoom off the screen rather than fade. X7 v2.
- 2026-12-29: Max: still freezes as the next page loads. Pages now show themselves before their heavy work (X8). Two taps on a branch are back (H12).
- 2026-12-29: Max: push the animation to main. X7 and X8 ported (608c2b9) without H1, H12, H13, the pond or Music.
- 2026-12-30: Max: the Library's shelf should be more realistic and whole: multi-shelf furniture, plants, calm and warm, human factors like the other pages (L4). On the branch for a look first.
- 2026-12-30: Max likes the leaves on the Library's small tree more than the homepage's. The homepage tree wears them now (H15), in the section colors.
- 2026-12-30: Max: the birds should be more subtle, mainly Travel's and Training's; didn't like the hummingbird's size or the black outline (H16). The others are fine.
- 2026-12-30: Max: give the hummingbird a sugar water feeder to land on and use periodically (H17).
- 2026-12-30: Max: no perch; hummingbirds hover and feed (H17).
- 2026-12-30: Max: make the Arctic tern's movement realistic, with a scientifically accurate flight animation (H18).
- 2026-12-30: Max: much better on the tern. Make the squirrel a black one, the southern Ontario kind (H19).
- 2026-12-30: Max: have the squirrel pick an acorn off the tree and plant it under a little bump; click the bump and the acorn comes out, and the squirrel puts it back (H20).
- 2026-12-30: Max: which woodpeckers live in eastern PA? Give the woodpecker the same realistic treatment (H21).
- 2026-12-30: Max: now the owl too: from eastern PA, with quiet, smooth flight (H22).
- 2026-12-30: Max: push the Library changes to main. L4 on main (80f3509).
- 2026-12-30: Max: instead of the books expanding, make them tilt slightly off the shelf toward you (L5).
- 2026-12-30: Max: looks good, push it. L5 on main (4f34d25).
- 2026-12-30: Max: stagger the entrances; when you visit a page and come home, everyone should be where they were, not enter again; and don't slow the site down (H23).
- 2026-12-30: Max: put just the animals on the live site. H14 and H16 to H23 on main (e06683e), with main's own leaves and tree shape; the pond (H4), tree shape (H1), new leaves (H15) and 44px targets (H12) stay here.
- 2026-12-30: Music: my real Spotify history for 2025 and 2026 replaces the sample data (M1).
- 2026-12-30: Music: 2022, 2023 and 2024 join the year dropdown (M1).
- 2026-12-30: Max: skeleton screens across the whole site (X9). On the branch for a look first.
- 2026-12-30: Music: the page is a stereo now, with the turntable in 3D (M2).
- 2026-12-31: Music: a year opens like a box set, its melody is a soft piano, each year has its own cover colors, and the flicker by the needle and the vanishing pause button are fixed (M2).
- 2026-12-31: Music: songs Spotify's player wouldn't play get newer IDs, fallbacks and an honest message (M2).
- 2026-12-31: Music: Habits is now Top genres, on a graphic equalizer (M2).
- 2026-12-31: Music: two more color schemes to try, Midnight and Honey (M3).
- 2026-12-31: Music: Max picked Midnight; the swatches and the other two are gone (M3).
- 2026-12-31: M1 to M3 are on main (f52b44f): the Music page is live, without its skeleton. Nothing on the tree links to it yet.
- 2026-12-31: Home: a stump beside the tree leads to Music (H24). Max wants Projects to stay the center, so the middle branch isn't split.
- 2026-12-31: H24 is on main (d772de9). The stump also keeps clear of the squirrel's mound, on both branches.
- 2027-01-01: Max: a friend had a hard time finding the way back to the homepage. Of a clearer label, a bar that stays and a floating button, he picked the bar (X10).
- 2027-01-01: Max likes the bar, but text showed through it on a fast scroll. It no longer waits for a script or a fade (X10).
- 2027-01-01: Max: still transparent on his iPhone. Safari never painted the bar's background, in either version. Now a plain background on the link itself, checked in WebKit (X10).
- 2027-01-01: Max: merge it. X10 on main (232a2a2), without the sign-in page: it had just been put back to how it was.
- 2027-01-01: The bar's page name and line didn't show on screens with a visible scrollbar; fixed here and on main (d993fbb) (X10). Test with scrollbars on.
