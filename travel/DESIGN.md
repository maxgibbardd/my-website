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
- No trip cards and no long scroll. Each trip is one line beside the map (date, name, stops);
  it opens in place.
- Nothing moves on its own while you scroll. The map changes when you pick something.
- No mode label on a leg I don't know ("Then" is gone).
- No empty photo frames or "story coming soon". Photos and stories appear only once they exist.
- One lede line, no instructions. The page shows how it works by doing it.
- The map keeps its look: no borders, labels or background. No east or west edge either: it
  wraps round like a globe.

## Signature
**The line, drawn as you go.** The route of the trip you open draws itself on the map, and the
same legs draw down the rail beside its stops.

**Where it recurs (loud to quiet):**
1. Arrival: the map starts close on home and opens out to the world; each place lights up as the
   view reaches it (about two seconds, only when landing at the top, never with reduced motion).
2. Opening a trip: the map glides there and draws the route, and the trip's rail draws in.
   Hovering a closed trip previews its route on the map.
3. Leg styles everywhere: trains solid, buses and drives dashed, flights dotted arcs, on the map
   and on the rail alike.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Travel | Following one trip | The map stays beside the list (on top on a phone); hovering a stop lights its dot; clicking a dot opens its trip |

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

## Detail language
- The rail: an 11px dot per stop with a soft glow, a 2px line per leg in the leg's style
- Photos: 4px radius, 3:2, captions in mono
- Map left (about 60%), trips right; the map is shaped to fit every place at once (300 degrees
  across); on a phone it sits on top and stays there while the list scrolls

## Decisions log
- 2026-12-16: Max asked for a cleaner page that tells the story of each trip and opens up a
  world, with room for photos and stories later; he likes the map as it is.
- 2026-12-16: Showed three ways to read it: map pinned on top and following the scroll (A), map
  beside the chapters (B), map on top moving only on click (C). He chose A, and kept the
  opening-out arrival.
- 2026-12-16: After living with A, Max found the map on top and the long scroll odd, and the
  scroll-following a bit much. Moved the map beside a short list of trips, one line each, that
  open in place; the map only moves when he picks a trip or a dot. Kept the opening-out arrival.
- 2026-12-20: Max wanted the map to be a continuous wheel, never stopping when he scrolls or
  drags sideways. The map now wraps east-west (drawn once per copy of the world in view), a
  sideways trackpad swipe or phone swipe spins it, and Pacific legs draw as one line.
- 2026-12-21: Max asked to show where each trip started. Trips now carry the way there and
  back from home (drives gray and dotted, flights as fainter arcs, a "Getting there" and
  "Getting home" line in the itinerary). The trip itself stays the loudest thing on the map.
  Summer 2017 and El Segundo have none, by his call.
