# Travel

Where I've been, at `/travel/`: a globe, and beside it every trip, newest
first. The decisions behind the look are in `DESIGN.md`.

The globe is drawn on a canvas in `travel.js`, with no libraries. With no trip
open it shows every place I've been and every flight as a faint arc; homes are
little houses. The numbers beside it are worked out from `places.js`. Miles are
the shortest way between the two ends, so a flight with a connection I haven't
listed counts a bit short.

Opening a trip turns the globe to it, draws the route in the order it was
traveled, and names the stops. Flights are solid arcs with the plane on them;
trains, buses and drives are dashed with an icon; the drive to the airport is
gray and dotted. Hover or tap a plane for the flight, click it (or its line in
the list) to frame it. Click a dot to open its trip, and a dot of the open trip to
go to that stop in the list. Photos never open by themselves, only when you pick one
in the list. Places close together in one country share a ringed dot until you zoom in.

The heading and the numbers sit across the top, like every other page. On a phone
held upright they scroll away, the globe stays at the top of the screen, and the trips
scroll below it. A finger on the globe always turns the globe, never the page.

Drag to turn the globe, or swipe sideways on a trackpad. Zoom with + and -, a
double-click or double-tap, a pinch, or Ctrl/Cmd with the scroll wheel. A plain
scroll still scrolls the page.

In the list, a flight reads like a line on an airport board: codes at each end,
the plane, the airline and aircraft when I know them, and the miles. How I got
there from home and back is part of the same line. Stopovers (Toronto, JFK,
Newark...) live in WAYPOINTS in places.js; they don't count as places.

Colors are this room's own: the espresso masthead fades into a deep evergreen,
the land is sand-tinted and the places are sunset orange. In light mode:
sun-bleached paper, teal-tinted land, terracotta dots.

    index.html    the page
    places.js     the places: edit this to add one
    travel.css    this room's look
    travel.js     draws the globe, works out the trips, handles hovering and picking
    land.js       the world's coastlines (generated, don't edit)
    tools/        the script that makes land.js (not deployed)

## Adding a place or a story

Add an object to `places.js` for each stop, in the order I went. A place I
came back to gets a second entry.

    { name: 'Prague', country: 'Czechia', lat: 50.0755, lon: 14.4378, when: '2026-06',
      by: 'bus', gettingHere: '', story: '' }

- `by` is how I got there from the stop before: `train`, `bus`, `plane`, `car`,
  `boat` or `walk`.
- `story` is my story from that place; `gettingHere` is my story from the trip
  there. Both stay hidden until they have something in them. A blank line
  starts a new paragraph.
- `area` (optional) says where a place is, like "Tatra Mountains".
- `flight` goes with `by: 'plane'`: `flight: { airline: 'LOT', aircraft: 'Boeing 787-9' }`.
  Leave either one `''` until I know it. The aircraft picks the plane drawn on
  the map: wide-body, narrow-body, four-engine, regional jet or turboprop; a
  plain one when it's blank. A flight home goes in `back`:
  `homeVia('toronto', { airline: '', aircraft: '' })`.
- `code` (optional) is the city's airport code. Without one, its flights show
  the city's name. `noAirport: true` marks a stop that has none, so a flight
  home from it doesn't claim to leave from there.
- `photos` (optional) belong to a city: `photos: ['zakopane-1.jpg',
  { src: 'zakopane-2.jpg', alt: 'what it shows', caption: 'optional' }]`.
  The files go in `travel/photos/`. Use JPEGs about 2000px on the long side,
  and strip the location data phones put in them (`exiftool -all=` does it).
  A video is an `.mp4` with a still of the same name next to it (`x.mp4`,
  `x.jpg`); it plays without sound. Photos can also go inside a `flight`, for
  pictures out the window.
  The list shows up to four (a phone shows all of them, in a row to swipe);
  clicking one opens them full screen. Visits to the same city share one album.
- `unordered: true` on any stop of a trip means I don't remember the order:
  the trip shows its places but draws no route and lists no legs.
- A leg with no `by` shows just "Paris to Berlin", without a mode.
- `until` (optional) is the last month of a long stay, like a summer
  internship: `when: '2024-05', until: '2024-08'` shows as May – August 2024.
- Trips put themselves together: stops next to each other in the list, a
  month or less apart, are one trip. It's named after its countries
  ("Poland, Czechia & Austria") unless one of its stops has a `trip` name.
- A trip that starts after the current month shows as "Up next".
- `lat` and `lon` are decimal degrees, north and east positive. Right-click a
  spot in Google Maps to copy them.

Homes aren't trips. They're rings on the map, listed in `window.HOMES` in
`places.js` (Philadelphia and the Canada home). A home with `private: true`
shows no coordinates on hover, and its position is the lake rather than the
house, so the address isn't anywhere public.

## The map data

`land.js` holds the world's coastlines from Natural Earth's public-domain 1:50m
land, simplified to about a third of its points and cut at the date line. It
only needs remaking to change the detail:

    cd travel/tools && npm install && npm run land

