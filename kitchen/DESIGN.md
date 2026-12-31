# Design direction: Kitchen

Made with [Petal UI](https://github.com/maxgibbardd/petal-ui), inside the house rules in
[`shared/`](../shared/#one-house-different-rooms). Read it before changing how the page looks.

## Feeling

A cook's notebook open on the counter on a quiet evening: soft paper under lamplight, dates and times penciled in the
margin, nothing on the page that isn't useful.

## Who and when

- **Browsing**: on a laptop or phone, picking what to cook by name, photo and time.
- **Cooking**: a phone propped on the counter, hands busy, glancing between ingredients, steps and timers.

## Restraint: what we leave out

- No cover hero, tagline or "most recently cooked" band. The title, the plate row and the index are the page.
- No emoji standing in for photos. A dish without one gets an empty dashed frame.
- One line per dish on the index. The full text lives on the recipe.
- Course colors only mark things (a pencil line, a tab, a number). They never fill large areas.

## Signature

**Rosemary is the flourish**: a sprig pressed in the margin, a cousin of the homepage's tree. **Pencil is the everyday
hand**: every underline, tick and strike is a slightly wobbly line.

Where it recurs, loud to quiet:

1. Arriving: the sprig grows beside the title and the pencil underlines it, once per visit.
2. Finishing a recipe: ticking the last step grows a small sprig beside "Order up."
3. A still sprig divides the courses from the cook days, and one grows while recipes load.
4. Everything you touch is marked in pencil: a dish on hover, the picked course, a finished step.
5. The tab icon is a tiny sprig.

**The plate row** brings back what the old page did best, the food. Every dish with a photo sits on a plate rimmed in its
course color, in an endless row. It drifts about 8px a second and stops when you touch, hover or scroll it.

## Focus

| Screen | The person's main thing | How it survives |
| --- | --- | --- |
| Index | Finding a dish | Search and filter stay put; results update in place |
| Recipe | Cooking it | Ticks, servings and timers survive leaving and coming back; the timer tray is on every screen |

## Palette

House espresso around the page, a notebook sheet on top of it.

| Token | Dark (default) | Light |
| --- | --- | --- |
| ground (desk) | #1b140f | #f5efe4 |
| sheet (paper) | #261d16 | #fdfaf4 |
| ink | #f1e8da | #2b2119 |
| ink-2 (pencil, secondary) | #b9ab98 | #6e6152 |
| line (ruled lines) | #3a2e24 | #e6ddcd |
| margin (the red rule) | #8a4a40 | #d9a198 |
| accent (links, focus) | #9cc27a | #4e7d2e |

- **Course colors** are colored pencils, kept the same in `COURSES` and `tools/share-cards.mjs`. Text and marks use
  `--ct`, the course color mixed 60% with white on dark and 78% with black on light, so it passes AA.
- **Rosemary**: stem #8a7553, needles #6f8f5e with a #a7b59c underside, a little deeper in light mode.

## Type

- **Display**: Fraunces, soft axis on. Titles, dish names, step numbers.
- **Text**: Hanken Grotesk. Descriptions, steps, ingredients.
- **Labels**: IBM Plex Mono. Whatever reads like a note in the margin: dates, times, amounts, courses, timers.
- **Scale**: 54 / 32 / 21 / 17 / 14.5 / 13

## Motion

| Name | Used for | Duration | Easing |
| --- | --- | --- | --- |
| quick | Hover, press | 140ms | cubic-bezier(.2, .8, .2, 1) |
| base | Filters, panels, checking off | 280ms | Same |
| slow | The signature on arrival | 700ms | Same |

Exits take about 70% of the time entrances do. Reduced motion shows the final state at once.

## Details

- **Corners**: 2px on photos, the sheet and buttons. Nothing rounder.
- **Lines**: 1px, ruled in `line`, with the margin rule in `margin`.
- **Shadows**: the sheet on the desk, and a small one under the taped photo and the sprig. On a phone the sheet goes edge
  to edge with no shadow.
- **Icons**: 2px strokes, the same weight as the pencil marks.
- **The hero photo** is taped in and tilted 1.2°.

## Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-16 | A calm cook's notebook | The old page felt generic and was hard to scan |
| 2026-12-16 | Rosemary and pencil together | Picked from three live options: pencil, index tabs, rosemary. The sprig took the arrival and the finish, the pencil every repeated mark |
| 2026-12-16 | Dropped the hero, tagline, Bodoni and emoji; added a course filter and dates in the margin | The index was hard to scan |
| 2026-12-16 | "Ask Claude to add it" only shows where the page can edit | Visitors can't edit |
| 2026-12-16 | The plate row came back, endless | I missed the old plate photos. Tried against taped photos in the same spot |
| 2026-12-17 | The row drifts at 8px a second, down from 22, smoothed below a pixel | I changed my mind after a day of it holding still. This glides rather than ticks |
