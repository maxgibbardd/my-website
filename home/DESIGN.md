# Design direction: Home

<!-- Written with the petal-ui skill on the experimental-ui branch. Read this before changing the
homepage. It sits inside the house rules in shared/README.md. -->

## Feeling
An old tree by a pond at dusk: at first glance just a tree, then you notice things living in it,
and you want to look closer and click around.

## Who and when
A recruiter, engineer or friend landing for the first time. They should come away thinking
"creative, and technically sound", and want to explore further. Each page past this one shows more
of the technical side and its own kind of creativity.

## Restraint: what we leave out
- The only words on the tree are the five section names, faint until touched (H11). No notes,
  no Family label, until you hover or tap.
- No tagline, no intro paragraph. The name, the line under it, the tree.
- The animals are small, natural colors, and mostly still. One squirrel run every 30 to 55
  seconds, one bird visit every 35 to 70. They never cover a label. The one thing
  you can click is the squirrel's bump (H20).
- One big moment, on opening: five animals arrive (H14). It happens once a visit, one at a time, over about seven seconds,
  and every landing points at a section. Nothing waits for it.
- After that, nothing loops loudly; the busiest thing is a leaf falling every 5 to 11 seconds.

## Signature
**The living tree.** The fractal tree stays the heart of the page; it now grows each section with
its own habit and carries leaves in each section's color.

Where it recurs:
1. Home: leaves bud in, one section at a time, then sway; a touched section's leaves shiver;
   leaves let go, rock down, land on the ground or float in the pond with a ripple.
2. Home: a section's name on hover is in its leaf color.
3. Projects: the "live" status light is a small green leaf (Projects' color).

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Home | Finding a section and going there | Names always showing, one tap goes there, keyboard works; nothing alive ever covers a branch's label or steals the pointer |

## Palette
House colors unchanged. Leaves, chosen to sit on espresso and on cream, warm and slightly muted
like autumn, each distinct from its neighbors:

| Section | Dark | Light |
|---|---|---|
| Travel | ochre #d9a64c | #a5711c |
| Training | apricot #e08a5c | #b45a2e |
| Projects | house green #9cc27a | #4e7d2e |
| Kitchen | paprika #e0675a | #b23d2f |
| Library | plum #b994cf | #7d5698 |

Pond: #1f2d2c to #111a1a with a #5f817b surface line (light: #a9c4c0 to #86a9a4). Reeds #7f7b52.

## Type
Fraunces, unchanged.

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| bud | leaves appearing on load, section by section | 0.9s each, staggered 0.18s per section | smoothstep |
| sway | hanging leaves | about 4s period, two layered sines, gusting | sine |
| shiver | leaves of a section just hovered | decays over about 1s | damped sine |
| fall | a leaf letting go | 6 to 12s to the ground, rocking about horizontal | pendulum |
| ripple | a leaf landing in the pond | 1.8s, two rings | linear fade |
| peck | woodpecker bursts | 95ms per peck, 4 to 7 pecks, every 6 to 14s | sine |
| run / climb | squirrel | 190px/s on the ground, 120px/s on the bark | bounding |
| arrive | five animals reaching the tree on load, left to right, each moving like itself | 1.6 to 2.95s each | quick in, slowing to a flared landing |
| dive | flying through a section's branch, until it has left the screen | 620ms | log of the zoom, moving at once and gathering speed |
| rise | the branches coming in from the edges and pulling back | 1000ms | log of the zoom, ease out |
| bound | the Library bird flying in and out | 1.1 to 2s | ease out in, ease in out |

## Detail language
- Animals stand exactly on what they're on: the owl's feet on its branch, the woodpecker's on the
  bark with its tail braced, the squirrel belly-in on the trunk
- Everything that lives on the tree moves with the tree's sway
- With reduced motion: leaves hang still, nothing falls, no visitors

## Decisions log
- 2026-12-17: Max: keep the tree as the heart; it can be more creatively shaped than exact copies
  of one fractal; a slight indication of where sections are, e.g. leaves dangling off in slightly
  different colors per section; leaves that swing and sometimes fall; a little pond; a bit of
  vegetation; an owl, a woodpecker, a squirrel, the Library's bird. Flavor without overdoing it.
- 2026-12-17: Each section grows with its own turn angles, length ratio and curl (SHAPES in
  grove.js), plus a small fixed length wobble per branch.
- 2026-12-17: Max: v1 of the shape looked awkward (droopy, lopsided). v2: trunk shown at 0.48
  instead of 0.72 so the crown gets the room, higher length ratios so the top doesn't fizzle, and a
  curl that pulls each limb back toward vertical the further it has turned, so outer limbs arc
  over instead of curling under. Asymmetry stays small: left and right are near-mirrors.
- 2026-12-17: Built on the experimental-ui branch; the playground step was skipped because the
  branch preview is where options get tried.
- 2026-12-28: Navigation was hidden in the branches. Names now always show, faintly (Norman's
  signifiers; recognition over recall), one tap goes straight there (a tap should do what people
  expect), and finger targets are 44px (Fitts's law). The names hold still while the tree sways,
  because a moving target is harder to hit.
- 2026-12-28: Max: open on animals that catch the eye, land on the tree and bring attention to it.
  One bird per section, in its leaf color, each landing lighting its branch and name, so the
  motion teaches the menu rather than decorating it.
- 2026-12-28: Max: a different animal per section, subliminally like that section. Tern (Travel),
  hummingbird (Training), green woodpecker (Projects), red squirrel with an acorn (Kitchen), owl
  (Library). No words explain it; how each one moves does the hinting.
- 2026-12-28: Going to a section flies into its branch (X7). A branch of a fractal is the whole tree
  again, so going deeper into the site is going deeper into the tree, and home is pulling back until
  that branch is one of five. Twigs are drawn by the same rule at every depth, never enlarged.
- 2026-12-28: Max: the tree should zoom off the screen, not fade. The camera now goes through a gap
  between the twigs instead of at one, so the tree leaves by the edges and the next page has the
  screen to itself.
- 2026-12-30: Max prefers the leaves on the Library's sapling. The homepage's hanging leaves became
  fanned clusters of plain ovals in three tones (H15). Section colors stay: they match the names.
- 2026-12-30: Max: quieter birds, especially Travel's and Training's; no dark outline, smaller
  hummingbird. They're now sized to sit among the leaves (H16).
- 2026-12-30: Max: the hummingbird gets a sugar water feeder to use now and then (H17). No perch:
  hummingbirds hover to feed.
  It's the one animal that keeps coming back, so later visits stay quiet: no name lighting up.
- 2026-12-30: Max: the tern should fly the way terns do. Its wingbeat is a measured rate and its
  wing has a wrist; sources and what's by eye are in EXPERIMENTS.md, H18.
- 2026-12-30: Max: a black squirrel instead of the red one, the kind in southern Ontario (H19).
- 2026-12-30: Max: the squirrel buries an acorn and you can dig it up (H20). It's the page's one toy: no
  words point to it, but it's a real button with a hand cursor, and it stirs when you point at it.
- 2026-12-30: Max: a woodpecker from eastern Pennsylvania, moving realistically: a red-bellied (H21).
  It gives up the Projects green; the leaves and the name still carry it.
- 2026-12-30: Max: a local owl with quiet, smooth flight: a great horned (H22). Few beats, a long
  glide, a soft landing that hardly stirs the leaves.
- 2026-12-30: Max: entrances one at a time, and only once: coming home from a section finds everyone
  where you left them (H23). About seven seconds in all; the names work from the start.
- 2026-12-31: Max: Music needs a way in, but Projects stays the center of attention. It isn't a sixth
  branch: it's a stump on the ground whose rings are a record (H24). It's quiet until pointed at.
