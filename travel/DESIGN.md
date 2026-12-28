# Design direction: Travel

<!-- Written with the petal-ui skill. Read this before changing how the Travel page looks.
It sits inside the house rules in shared/README.md: same masthead, name font and path back to
the tree; the room keeps its own colors (evergreen night, sand land, sunset-orange places). -->

## Feeling
Turning a globe in your hands and following where someone went: an airport board's clarity with
a traveler's warmth.

## Who and when
Someone curious about Max, on a laptop or phone, reading top to bottom like an account of his
travels. Later, Max adding photos and stories to each stop.

## Restraint: what we leave out
- No trip cards and no long scroll. Each trip is one line beside the map (date, name, stops);
  it opens in place.
- Nothing moves on its own while you scroll. The map changes when you pick something.
- No mode label on a leg I don't know ("Then" is gone).
- No empty photo frames or "story coming soon". Photos and stories appear only once they exist.
- No instructions. The page shows how it works by doing it.
- The globe has no country borders, no shine and no idle spin. Only the open trip's stops are named. No east or west edge either: it
  wraps round like a globe.

## Signature
**The globe, and the route drawn on it** in the order it was traveled: the way there, the trip,
the way home.

**Where it recurs (loud to quiet):**
1. The globe itself, with every flight as a faint arc.
2. An open trip: its arcs, the plane on each flight, icons on trains, buses and drives, stop names.
3. The trip's line down the page: the same dots and icons, and a board line for each flight.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Travel | Following one trip | The globe stays beside the list (held at the top of the screen on a phone); hovering a stop lights its dot; clicking a dot opens its trip |

## Palette
Unchanged from the room's colors in travel.css (dark: espresso into evergreen, sand land, orange
places; light: sun-bleached paper, teal land, terracotta).

## Type
- Display: Fraunces (house), chapter titles 30 to 42px, stops 21px
- Codes, dates, miles and names on the globe: IBM Plex Mono, like an airport board

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| glide | map to a trip | 650 to 1250ms by distance | same |
| draw | the route, in travel order | last 55% of the glide | same |
| hand-over | the trip being left fades as the globe starts to turn | 280ms | linear |
| step aside | on a phone, the list fades out and back in on the new trip | 110ms, then 240ms | ease |
| rise | on a phone, the page moving to a trip or stop | 380 to 420ms | ease out |
| album | photos fading in and out | 240ms, 160ms | cubic-bezier(.2,.7,.2,1), ease in |

**The test for any motion:** what does it tell you? A glide says where you're going; a drawn
route says which way and in what order. If the answer is "nothing, it's a nice touch", cut it.

## Detail language
- The house heading across the top with the numbers level with it; under it, globe left and one
  420px column of trips right
- Icons (house, train, bus, car, boat, photo) are solid, drawn on one 24-unit grid; planes are
  seen from above and shaped by the aircraft
- The line down a trip: 11px dot per stop, 24px icon per leg, a 10px-radius card per flight
- Photos: 4px radius, 3:2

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
- 2026-12-25: Max wanted the page more interactive: the plane he flew on each arc, and photos by
  city. Planes are seen from above, drawn in the route's color, shaped by the aircraft when it's
  known. They only show with a trip open, so the world view stays clean. A dot with photos opens
  the city's album; without, it opens the trip as before.
- 2026-12-25: Max found the plane's flight and the arrival zoom-out tacky: animation for its own
  sake. Cut both, plus the rail drawing itself. The page now opens on the whole map, still.
  Planes sit on their arcs. The route draws in the order he traveled it.
- 2026-12-25: Max pointed to Flighty (the flight tracker) as the guide: technical but easy to
  read, more on the map, better spacing, without looking like an Apple app. Took from it: the map
  leads and a narrow column carries the details, airport codes set large, one line per flight,
  a few big numbers. Kept ours: the room's colors, Fraunces, no status colors or glass.
- 2026-12-25: Max wanted a globe instead of the flat map. This replaces the wrap-around map.
- 2026-12-25: Turning the globe was glitchy: at some angles land and sea swapped for a frame, the
  coast shimmered, names hopped sides, and on a phone it slid over the list. Land is now drawn in
  small tiles, detail is fixed per zoom level, planes and names hold their place, and a phone gets
  two separate panes. To check after changing the drawing code: turn it slowly past the poles.
- 2026-12-26: Max wanted the title and numbers on top like the rest of the site, with the globe
  below. They had been at the head of the trips column.
- 2026-12-26: On a phone, one finger on the globe scrolled the page. Now the globe takes every
  touch on it, and the page is one plain scroll: no scrolling panes inside the page, which
  iPhones hand off badly.
- 2026-12-26: On his phone, tapping Seattle went straight to its photos, and tapping Vancouver
  after closing one was messy. Max wants the globe and the trip on screen together, photos only
  when he picks one, and smooth between taps. A dot now always opens its trip. The nearest dot to
  a finger wins (the open trip's used to take taps meant for its neighbors). One thing moves the
  page at a time. On a phone every photo sits in one row to swipe, so a trip stays short.
- 2026-12-28: The site's human factors pass. Trips carry an arrow and a photo count (signifiers),
  a dot lights its trip in the list as well as the other way round (feedback), 44px targets
  (Fitts's law). No place names on the resting globe: Max wants it free of city labels.
