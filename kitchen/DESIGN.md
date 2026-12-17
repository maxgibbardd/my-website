# Design direction: Kitchen

<!-- Written with the petal-ui skill. Read this before changing the Kitchen page. It sits inside the
house rules in shared/README.md ("one house, differently decorated rooms"): same masthead, name
font and back-to-tree link; the room picks its own colors, texture and details. -->

## Feeling
A cook's notebook open on the counter on a quiet evening: soft paper under lamplight, dates and
times pencilled in the margin, nothing on the page that isn't useful.

## Who and when
Two moments. Browsing: a friend or Max on a laptop or phone, picking what to cook, scanning names,
photos and times. Cooking: Max on a phone propped on the counter, hands busy, glancing between
ingredients, steps and timers.

## Restraint: what we leave out
- No cover hero, no tagline under the title. The title, the plate row and the index are the page.
- No "most recently cooked" feature band. The date in the margin says what's new.
- No emoji stand-ins for photos. A dish without a photo gets an empty dashed frame, waiting for one.
- No Bodoni. The house serif (Fraunces) carries the display type.
- Descriptions on the index are one line. The full text lives on the recipe.
- Course colors only mark things (a pencil line, a tab, a number). They never fill large areas.

## Signature
Two voices from the same notebook. **Rosemary** is the flourish: a sprig pressed in the margin, a
cousin of the fractal tree on the homepage. **Pencil** is the everyday hand: every repeated mark
(underline, tick, strike) is a slightly wobbly graphite or colored-pencil line.

**Where it recurs (loud to quiet):**
1. Arrival on the index: the sprig grows in the margin beside the title (stem draws, then needles
   open from base to tip), once per visit; after that it sits still. The title's pencil underline
   draws in alongside it.
2. Finishing a recipe: ticking the last step grows a small sprig beside "Order up."
3. Between the courses and the cook days: a small still sprig as the divider. Loading: a sprig grows
   next to "Loading recipes".
4. Pencil, everywhere you touch: hovering a dish draws a line under its name in the course's pencil
   color; the selected course gets a pencil underline; tapping a step number replaces it with a
   pencil tick and strikes the step title.
5. Quietest: the browser tab icon is a tiny sprig.

**The plate row** (added after launch, Max's call): every dish with a photo sits on a round plate
rimmed in its course color, in an endless row under the title that you scroll, swipe or drag either way. It drifts very slowly on its
own (about 8px a second) and stops the moment you touch, hover or scroll it. Hovering a plate turns it straight and draws
the pencil line under the dish name. This brings back what the old page did best, the food, without
the big cover.

## Focus
| Screen | The person's main thing | How it survives navigation and state changes |
|---|---|---|
| Index | Finding a dish | Search and course filter stay put; results update in place |
| Recipe | Cooking it | Checked ingredients, done steps, servings and running timers survive going back to the index and returning; the timer tray stays on every screen |

## Palette
House espresso around the page, a notebook sheet on top of it.

| Token | Dark (default) | Light |
|---|---|---|
| ground (desk) | #1b140f | #f5efe4 |
| sheet (paper) | #261d16 | #fdfaf4 |
| ink | #f1e8da | #2b2119 |
| ink-2 (pencil, secondary) | #b9ab98 | #6e6152 |
| line (ruled lines) | #3a2e24 | #e6ddcd |
| margin (the red margin rule) | #8a4a40 | #d9a198 |
| accent (links, focus: house green) | #9cc27a | #4e7d2e |

Course colors are colored pencils, kept identical to `COURSES` in index.html and
tools/share-cards.mjs (Soups paprika, Bowls turmeric, Mains aubergine, and so on). Text and marks
use `--ct`: the course color mixed 60% with white on dark, 78% with black on light, so it passes AA.
Rosemary: stem #8a7553, needles #6f8f5e with a #a7b59c underside (a little deeper in light mode).

## Type
- Display: Fraunces (house serif, soft axis on), titles, dish names, step numbers
- Text: Hanken Grotesk, descriptions, steps, ingredients
- Labels: IBM Plex Mono, everything that reads like a note in the margin: dates, times, amounts,
  course names, timers
- Scale: 54 / 32 / 21 / 17 / 14.5 / 13 (ratio about 1.25)

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| quick | hover, press | 140ms | ease-out cubic-bezier(.2,.8,.2,1) |
| base | filters, panels, checking off | 280ms | same |
| slow | the signature on arrival | 700ms | same |

Exits are about 70% of entrances. Reduced motion shows the final state at once.

## Detail language
- Radii: 2px on photos, the sheet and buttons; nothing rounder
- Borders and lines: 1px ruled lines in `line`; the 1px margin rule in `margin`
- Shadows and depth: the sheet's shadow (paper on a desk), a small one under the taped hero photo and
  the sprig; nothing else. On a phone the sheet goes edge to edge and drops its shadow
- Icons and symbols: stroke icons at 2px, same weight as the pencil marks; no emoji
- The hero photo is taped in: a strip of translucent tape across its top edge, photo tilted 1.2°
- Micro-accents: focus ring in house green, offset 2px; selection in a soft house-green tint

## Decisions log
- 2026-12-16: Max picked "calm cook's notebook" as the feeling; what bugged him was "feels
  generic" and "hard to scan". Asked to see live options for the signature.
- 2026-12-16: Playground showed three signatures (A pencil, B index tabs, C rosemary). Max liked A
  and C. Combined them: rosemary for the arrival and the finish, pencil for every repeated mark.
- 2026-12-16: Dropped the cover hero, its tagline, the "most recently cooked" band, Bodoni and the
  emoji fallbacks. Added a course filter and dates made in the margin. The "Ask Claude to add it"
  footer now shows only where the page can edit (inside Claude), not to public visitors.
- 2026-12-16: Max missed the old plate photos. Showed taped photos vs the old plate row in the same
  spot; he chose the plates, as an endless row you can scroll either way.
- 2026-12-16: Turned off the plate row's drift; it only moves when you scroll it.
- 2026-12-17: Max changed his mind: the plate row drifts again, very slowly (8px a second, down from 22), smoothed below a pixel so it glides rather than ticks.
