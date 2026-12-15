# Travel

Where I've been, at `/travel/`: a map of the world with a dot for each place,
and a card for each trip underneath.

The map is drawn on a canvas with no background, borders or labels, so it sits
on the page instead of in a box. Land is one soft, smooth shape with a fine
coastline, and the water is the page. The only dots are places I've been;
Philadelphia is a small ring. Hover a dot (or a stop's name on a card) for the
place, the month and its coordinates. Pick a trip and the map glides over to
it, draws the route between its stops in order and dims everything else;
"Whole map", Esc or picking the trip again goes back.

Zoom with the + and - buttons, a double-click or double-tap, a pinch (trackpad
or phone), or Ctrl/Cmd with the scroll wheel, then drag to move around. A plain
scroll still scrolls the page.

Colors are this room's own: the espresso masthead fades into a deep evergreen,
the land is sand-tinted and the places are sunset orange. In light mode:
sun-bleached paper, teal-tinted land, terracotta dots.

    index.html    the page
    places.js     the places: edit this to add one
    travel.css    this room's look
    travel.js     draws the map, works out the trips, handles hovering and picking
    land.js       the world's coastlines (generated, don't edit)
    tools/        the script that makes land.js (not deployed)

## Adding a place

Add an object to `places.js`, in the order I went:

    { name: 'Lisbon', country: 'Portugal', lat: 38.72, lon: -9.14, when: '2027-05' }

- Trips put themselves together: places next to each other in the list, a
  month or less apart, are one trip. It's named after its countries
  ("Poland & Austria") unless one of its places has a `trip` name.
- The route on the map follows the order in the file.
- A trip that starts after the current month shows as "Up next", with outlined
  pins and a dashed route.
- `lat` and `lon` are decimal degrees, north and east positive. Right-click a
  spot in Google Maps to copy them.

## The map data

`land.js` holds the world's coastlines from Natural Earth's public-domain 1:50m
land, simplified to about a third of its points and cut at the date line. It
only needs remaking to change the detail:

    cd travel/tools && npm install && npm run land

The map is equirectangular (longitude across, latitude up), cropped to
84°N-58°S.
