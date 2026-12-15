# Travel

Where I've been, at `/travel/`: a dot map of the world with a pin for each
place, and a card for each trip underneath.

The map is drawn on a canvas with no background, borders or labels, so it sits
on the page instead of in a box. Land is a field of dots; Philadelphia is a
small ring. Hover a pin (or a stop's name on a card) for the place, the month
and its coordinates. Pick a trip and the map glides over to it, draws the route
between its stops in order and dims everything else; "Whole map", Esc or
picking the trip again goes back. With a mouse you can drag the map once it's
zoomed in, and pinch on a trackpad to zoom. A plain scroll still scrolls the
page.

Colors are this room's own: the espresso masthead fades into a deep evergreen,
the land is sand-colored and the places are sunset orange. In light mode:
sun-bleached paper, teal dots, terracotta pins.

    index.html    the page
    places.js     the places: edit this to add one
    travel.css    this room's look
    travel.js     draws the map, works out the trips, handles hovering and picking
    land.js       which patches of the world are land (generated, don't edit)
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

`land.js` is a quarter-degree grid of the world (84°N to 58°S) with one bit per
cell for land, made from Natural Earth's public-domain outlines. It only needs
remaking to change the resolution:

    cd travel/tools && npm install && npm run land

The map is equirectangular: longitude across, latitude up. Zoomed out, the dots
are a couple of degrees apart; zooming in fades in the dots between them, so the
field gets finer instead of the dots getting bigger.
