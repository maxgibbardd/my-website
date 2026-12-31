# Travel

Where I've been. Live at [`/travel/`](https://www.maxgibbard.com/travel/). A globe, and beside it every trip, newest
first. [`DESIGN.md`](DESIGN.md) has the thinking.

| File | What it does |
| --- | --- |
| `places.js` | The places. Edit this to add one |
| `travel.js` | Works out the trips, draws the globe, handles picking |
| `travel.css` | This room's look |
| `land.js` | The coastlines. Generated, don't edit |
| `photos/` | Photos and videos |
| `tools/` | The script that makes `land.js` (not deployed) |
| `index.html` | The page |

## How it works

- **The globe** is a 2D canvas, with no libraries. With no trip open it shows every place and flight.
- **Opening a trip** turns the globe to it and draws the route in the order it was traveled. Flights are solid arcs with
  the plane on them; trains, buses and drives are dashed with an icon; the drive to the airport is gray and dotted.
- **A dot opens its trip.** In an open trip it goes to that stop in the list. Nearby places in one country share a
  ringed dot until you zoom in.
- **A plane** shows its flight on hover, and frames it on click.
- **Photos** only open from the list.
- **Turning and zooming.** Drag, or swipe sideways on a trackpad. Zoom with + and -, a double-click, a pinch, or Ctrl/Cmd
  and scroll. A plain scroll scrolls the page, but a finger on the globe always turns the globe.
- **The numbers** are worked out from `places.js`. Miles are the shortest way between two ends, so a flight with a
  connection I haven't listed counts a bit short.

## Adding a place

Add an object to `places.js` for each stop, in the order I went. A place I came back to gets a second entry.

```js
{ name: 'Prague', country: 'Czechia', lat: 50.0755, lon: 14.4378, when: '2026-06',
  by: 'bus', gettingHere: '', story: '' }
```

**Every field is listed at the top of [`places.js`](places.js).** A few things worth knowing:

- **Trips put themselves together.** Stops next to each other and a month or less apart are one trip, named after its
  countries unless a stop has a `trip` name.
- **Stories** (`story`, `gettingHere`) stay hidden until they have something in them. A blank line starts a paragraph.
- **`aircraft`** picks the plane that's drawn: wide-body, narrow-body, four-engine, regional jet or turboprop. Left
  blank, it's a plain one.
- **Getting there and home** go through stopovers in `WAYPOINTS`. For a flight home:
  `back: homeVia('toronto', { airline: '', aircraft: '' })`.
- **Homes** are in `HOMES`. One marked `private` shows no coordinates, and its position is the lake rather than the house.
- **`lat` and `lon`**: right-click a spot in Google Maps to copy them.

## Adding photos

Put files in `travel/photos/` and list them in the stop's `photos` (or a flight's, for pictures out the window). Visits
to the same city share one album.

- JPEGs, about 2000px on the long side.
- **Strip the location data** phones put in them: `exiftool -all= photo.jpg`.
- A video is an `.mp4` with a still of the same name beside it (`x.mp4`, `x.jpg`). It plays without sound.

## The map data

`land.js` is Natural Earth's public-domain 1:50m land, simplified to about a third of its points and cut at the date
line. It only needs remaking to change the detail:

```sh
cd travel/tools && npm install && npm run land
```
