# Design direction: Travel

Made with [Petal UI](https://github.com/maxgibbardd/petal-ui), inside the house rules in
[`shared/`](../shared/#one-house-different-rooms). Read it before changing how the page looks.

## Feeling

Turning a globe in your hands and following where someone went: an airport board's clarity with a traveler's warmth.

## Who and when

Someone curious about me, on a laptop or phone, reading top to bottom like an account of my travels.

## Restraint: what we leave out

- No trip cards and no long scroll. Each trip is one line that opens in place.
- Nothing moves on its own. The globe turns when you pick something.
- No country borders, shine, idle spin or city labels. Only the open trip's stops are named.
- No empty photo frames or "story coming soon". Photos and stories appear once they exist.
- No instructions. The page shows how it works by doing it.
- No label on a leg I don't know the details of.

## Signature

**The globe, and the route drawn on it** in the order it was traveled: the way there, the trip, the way home.

Where it recurs, loud to quiet:

1. The globe itself, with every flight as a faint arc.
2. An open trip: its arcs, a plane on each flight, icons on trains, buses, boats and drives, stop names.
3. The trip's line down the page: the same dots and icons, and a board line for each flight.

## Focus

| Screen | The person's main thing | How it survives |
| --- | --- | --- |
| Travel | Following one trip | The globe stays beside the list, or at the top of the screen on a phone; a stop lights its dot, and a dot opens its trip |

## Palette

- **Dark**: espresso into evergreen, sand land, sunset-orange places.
- **Light**: sun-bleached paper, teal land, terracotta.

## Type

- **Display**: Fraunces. Trip titles 30 to 42px, stops 21px.
- **Codes, dates, miles and names on the globe**: IBM Plex Mono, like an airport board.

## Motion

| Name | Used for | Duration | Easing |
| --- | --- | --- | --- |
| glide | Globe to a trip | 650 to 1250ms by distance | Ease in-out |
| draw | The route, in travel order | The last 55% of the glide | Linear |
| hand-over | The trip being left fades as the globe turns | 280ms | Linear |
| step aside | On a phone, the list fades out and back in on the new trip | 110ms, then 240ms | Ease |
| rise | On a phone, the page moving to a trip or stop | 380 to 420ms | Ease out |
| album | Photos fading in and out | 240ms, 160ms | cubic-bezier(.2, .7, .2, 1), ease in |

**The test for any motion: what does it tell you?** A glide says where you're going. A drawn route says which way, and in
what order. If the answer is "nothing, it's a nice touch", cut it.

## Details

- **Layout**: the house heading across the top with the numbers level with it; the globe on the left, one 420px column of
  trips on the right.
- **Icons** are solid, on one 24-unit grid. Planes are seen from above and shaped by the aircraft.
- **A trip's line**: an 11px dot per stop, a 24px icon per leg, a card with 10px corners per flight.
- **Photos**: 4px corners, 3:2.

## Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-16 | Trips sit in a short list beside the map and open in place | Tried the map pinned on top following the scroll first. It was too long, and moved too much |
| 2026-12-20 | The map wraps round east to west | It should never stop when you drag sideways. The globe replaced it five days later |
| 2026-12-21 | Trips show the way there and home, quieter than the trip itself | To see where each one started |
| 2026-12-25 | A globe instead of a flat map | The page should be more interactive |
| 2026-12-25 | Planes sit still on their arcs; the opening zoom-out is gone | Both were animation for its own sake |
| 2026-12-25 | Big airport codes, one line per flight, a few large numbers | Taken from Flighty: technical but easy to read. The room's colors and type stayed |
| 2026-12-25 | Land is drawn in small tiles, with detail fixed per zoom level | Land and sea swapped at some angles and the coast shimmered. After changing the drawing code, turn it slowly past the poles |
| 2026-12-26 | Heading and numbers across the top | To match the other pages |
| 2026-12-26 | On a phone the globe takes every touch on it, and the page is one plain scroll | iPhones hand off badly between scrolling panes |
| 2026-12-26 | A dot always opens its trip, never its photos. The nearest dot to a finger wins, and one thing moves the page at a time | Tapping a dot jumped straight to photos, and switching trips was messy |
| 2026-12-28 | Trips carry an arrow and a photo count, dots light their trip in the list, 44px targets | A human factors pass: signifiers, feedback, Fitts's law |
