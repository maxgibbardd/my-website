# Design direction: Travel

<!-- Written with the petal-ui skill. Read this before changing how the Travel page looks.
It sits inside the house rules in shared/README.md: same masthead, name font and path back to
the tree; the room keeps its own colors (evergreen night, sand land, sunset-orange places). -->

## Feeling
Unfolding a map of everywhere you've been: the world opens out from home, then you're carried
through each trip as it happened, place by place, as if you were along for it.

## Who and when
Someone curious about Max, on a laptop or phone, reading top to bottom like an account of his
travels. Later, Max adding photos and stories to each stop.

## Restraint: what we leave out
- No trip cards. Each trip is a chapter, read in order, newest first.
- No mode label on a leg I don't know ("Then" is gone).
- No empty photo frames or "story coming soon". Photos and stories appear only once they exist.
- One lede line, no instructions. The page shows how it works by doing it.
- The map keeps its look: no borders, labels or background.

## Signature
**The line, drawn as you go.** The route of the trip you're reading draws itself on the map,
and the same legs draw down the chapter's rail beside the stops.

**Where it recurs (loud to quiet):**
1. Arrival: the map starts close on home and opens out to the world; each place lights up as the
   view reaches it (about two seconds, only when landing at the top, never with reduced motion).
2. Each chapter as it reaches the reading line: the map glides there and draws the route, the
   chapter's rail draws in, and the other chapters step back.
3. Leg styles everywhere: trains solid, buses and drives dashed, flights dotted arcs, on the map
   and on the rail alike.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Travel | Following one trip | The map stays pinned while reading; hovering a stop lights its dot; clicking a dot scrolls its chapter up |

## Palette
Unchanged from the room's colors in travel.css (dark: espresso into evergreen, sand land, orange
places; light: sun-bleached paper, teal land, terracotta).

## Type
- Display: Fraunces (house), chapter titles 30 to 42px, stops 21px
- Labels: IBM Plex Mono for dates, modes and the tally

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| open | the arrival zoom-out | 2200ms | ease in-out cubic |
| glide | map to a trip | 520 to 1300ms by distance | same |
| draw | rail legs | 520ms, staggered 140ms | cubic-bezier(.2,.7,.2,1) |
| step back | other chapters dimming | 400ms | ease |

## Detail language
- The rail: an 11px dot per stop with a soft glow, a 2px line per leg in the leg's style
- Photos: 4px radius, 3:2, captions in mono
- The map band fades softly into the chapters scrolling under it

## Decisions log
- 2026-12-16: Max asked for a cleaner page that tells the story of each trip and opens up a
  world, with room for photos and stories later; he likes the map as it is.
- 2026-12-16: Showed three ways to read it: map pinned on top and following the scroll (A), map
  beside the chapters (B), map on top moving only on click (C). He chose A, and kept the
  opening-out arrival.
