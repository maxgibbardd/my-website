# Travel

Where I've been, at `/travel/`: a map of the world, and under it the story of
every trip, newest first. The decisions behind the look are in `DESIGN.md`.

The map is drawn on a canvas with no background, borders or labels, so it sits
on the page instead of in a box. Land is one soft, smooth shape with a fine
coastline, and the water is the page. The only dots are places I've been;
homes (Philadelphia, the Canada home) are small rings. Arriving at the top of
the page, the map starts close in on home and opens out to the whole world,
each place lighting up as the view reaches it.

The trips are listed beside the map, newest first, one line each (on a phone
the map sits on top). Opening one unfolds its stops, the legs between them
(train, bus, flight...) and my stories and photos once I add them, while the
map glides there, draws its route, and the rail beside the stops draws in to
match. Hovering a trip previews its route. Trains are solid lines, buses and
drives dashed, flights dotted arcs. Click a dot to open its trip, a stop to
zoom to it, or a leg to frame that stretch. Zoomed out, places
close together in one country share a ringed dot (Greece: Santorini, Paros &
Athens); click it and the map zooms in until they come apart.

Zoom with the + and - buttons, a double-click or double-tap, a pinch (trackpad
or phone), or Ctrl/Cmd with the scroll wheel, then drag to move around. A plain
scroll still scrolls the page.

The map has no east or west edge: it wraps round like a globe. Drag it, swipe
sideways on a trackpad or phone, or Shift + scroll, and it keeps going. Legs
across the Pacific (Vancouver to Maui to Bangkok) draw as one unbroken line.

Each trip also shows how I got there from home and back: a quiet "Getting
there" line above the first stop and "Getting home" below the last, and on the
map the drive to the airport (or to Toronto) as a thin gray dotted line and the
flights as fainter dotted arcs. Stopovers (Toronto, JFK, Newark...) live in
WAYPOINTS in places.js and get a small gray dot; they don't count as places.
A trip to one place (Seattle, Tokyo) frames the whole way there.

Colors are this room's own: the espresso masthead fades into a deep evergreen,
the land is sand-tinted and the places are sunset orange. In light mode:
sun-bleached paper, teal-tinted land, terracotta dots.

    index.html    the page
    places.js     the places: edit this to add one
    travel.css    this room's look
    travel.js     draws the map, works out the trips, handles hovering and picking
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
- `photos` (optional) go under a stop in its chapter:
  `photos: [{ src: 'photos/zakopane-1.jpg', alt: 'what it shows', caption: 'optional' }]`.
  Keep them in `travel/photos/`; two or more sit side by side.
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

The map is equirectangular (longitude across, latitude up), cropped to
84°N-58°S.
