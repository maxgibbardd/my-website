/*
 * places.js: where I've been. The map, the trip cards and each trip's journal
 * are built from this.
 *
 * One object per stop, in the order I went. A place I came back to (ending a
 * trip where it started) gets a second entry. Fields:
 *   name        what to call it on the map
 *   area        optional: the region or what it's near ("Tatra Mountains")
 *   country     used to name the trip ("Poland & Austria")
 *   code        optional: its airport code ("WAW"), shown on flights. Without
 *               one the flight shows the city's name.
 *   noAirport   optional: true for a stop with no airport, when a flight here
 *               leaves from it but I haven't said which airport. Better: add
 *               the airport to WAYPOINTS and the trip there as a step.
 *   lat, lon    decimal degrees (north and east are positive)
 *   when        "YYYY-MM", the month I was there
 *   by          how I got here from the stop before: "train", "bus", "plane",
 *               "car", "boat" or "walk". Leave it off the first stop.
 *   flight      for a leg by plane: { airline: 'LOT', aircraft: 'Boeing 787-9' }.
 *               Either can stay '' until I know it. The aircraft picks the plane
 *               drawn on the map (a 787 gets a wide-body, an ATR a turboprop).
 *               `photos` works in here too, for pictures out the window.
 *   photos      optional: my photos from here, files in travel/photos/:
 *               ['zakopane-1.jpg', { src: 'zakopane-2.jpg', caption: '...' }]
 *   story       my story from this place, in my words. "" until I write one.
 *   gettingHere my story from the trip here from the stop before. "" until I
 *               write one.
 *   unordered   optional: true on any stop of a trip whose order I don't
 *               remember; that trip shows its places but no route
 *   until       optional: "YYYY-MM", the last month of a long stay
 *   trip        optional: a name for the trip, if the countries don't say it
 *   from        optional, on a trip's first stop: how I got there from home,
 *               as steps { at, by, flight } through WAYPOINTS below. The first step
 *               is where I set off ({ at: 'home' }); the first stop's own `by`
 *               is how I reached it from the last step.
 *   back        optional, on a trip's last stop: how I got home, as steps
 *               { at, by }, ending with { at: 'home', by: ... }.
 *
 * Trips put themselves together: stops next to each other in this list, a
 * month or less apart, are one trip, and the route on the map follows the
 * order here. A trip that starts after this month shows as "Up next".
 */
window.HOME = { name: 'Philadelphia', code: 'PHL', country: 'United States', lat: 39.9526, lon: -75.1652 };

// Other homes, drawn as rings like Philadelphia. `private` hides the
// coordinates on hover; the position is the lake, not the house.
window.HOMES = [
  window.HOME,
  { name: 'Canada home', country: 'Canada', meta: 'Canada', lat: 44.54, lon: -76.44, private: true }
];

// Stopovers on the way to a trip and back. They get a small gray dot while
// their trip is open, and don't count as places I've been.
window.WAYPOINTS = {
  kingston: { name: 'Kingston', lat: 44.2312, lon: -76.486 },
  toronto: { name: 'Toronto', code: 'YYZ', lat: 43.6777, lon: -79.6248 },
  jfk: { name: 'JFK', code: 'JFK', lat: 40.6413, lon: -73.7781 },
  newark: { name: 'Newark', code: 'EWR', lat: 40.6895, lon: -74.1745 },
  geneva: { name: 'Geneva', code: 'GVA', lat: 46.2381, lon: 6.109 },
  nairobi: { name: 'Nairobi', code: 'NBO', lat: -1.3192, lon: 36.9278 },
  nampula: { name: 'Nampula', code: 'APL', lat: -15.1056, lon: 39.2818 },
  lilongwe: { name: 'Lilongwe', code: 'LLW', lat: -13.7894, lon: 33.781 },
  seattle: { name: 'Seattle', code: 'SEA', lat: 47.4502, lon: -122.3088 },
  zurich: { name: 'Zurich', code: 'ZRH', lat: 47.4582, lon: 8.5555 }
};

// The usual ways out and home. The way back takes the flight home's details.
var VIA_TORONTO = [{ at: 'home' }, { at: 'toronto', by: 'car' }];
var VIA_JFK = [{ at: 'home' }, { at: 'jfk', by: 'car' }];
var VIA_NEWARK = [{ at: 'home' }, { at: 'newark', by: 'car' }];
function homeVia(airport, flight) {
  return [{ at: airport, by: 'plane', flight: flight }, { at: 'home', by: 'car' }];
}

// To Malawi through Nairobi. The way back stops in Mozambique first: Nairobi,
// Lilongwe and Nampula are one triangle.
var TO_MALAWI = VIA_JFK.concat([{ at: 'nairobi', by: 'plane', flight: { airline: 'Kenya Airways', aircraft: 'Boeing 787-8' } }]);
var FROM_MALAWI = [
  { at: 'lilongwe', by: 'bus' },
  { at: 'nampula', by: 'plane', flight: { airline: 'Kenya Airways', aircraft: '' } },
  { at: 'nairobi', by: 'plane', flight: { airline: 'Kenya Airways', aircraft: '' } }
].concat(homeVia('jfk', { airline: 'Kenya Airways', aircraft: 'Boeing 787-8' }));

window.PLACES = [
  {
    name: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    story: ''
  },
  {
    name: 'Berlin', country: 'Germany', lat: 52.52, lon: 13.405, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'train', gettingHere: '',
    story: ''
  },
  {
    name: 'Quedlinburg', country: 'Germany', lat: 51.7892, lon: 11.147, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'car', gettingHere: '',
    story: ''
  },
  {
    name: 'Brussels', country: 'Belgium', lat: 50.8503, lon: 4.3517, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'car', gettingHere: '',
    story: ''
  },
  {
    name: 'Amsterdam', country: 'Netherlands', lat: 52.3676, lon: 4.9041, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'car', gettingHere: '',
    story: ''
  },
  {
    name: 'Berlin', country: 'Germany', lat: 52.52, lon: 13.405, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'car', gettingHere: '',
    story: ''
  },
  {
    name: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522, when: '2017-07', until: '2017-08', trip: 'Summer 2017',
    by: 'train', gettingHere: '',
    story: ''
  },

  {
    name: 'Vancouver', code: 'YVR', country: 'Canada', lat: 49.2827, lon: -123.1207, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    from: [{ at: 'home' }, { at: 'kingston', by: 'car' }, { at: 'toronto', by: 'car' }], by: 'plane', flight: { airline: '', aircraft: '' },
    story: ''
  },
  {
    name: 'Maui', code: 'OGG', area: 'Hawaii', country: 'United States', lat: 20.7984, lon: -156.3319, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', flight: { airline: '', aircraft: '' }, gettingHere: '',
    story: ''
  },
  {
    name: 'Bangkok', country: 'Thailand', lat: 13.7563, lon: 100.5018, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', flight: { airline: '', aircraft: '' }, gettingHere: '',
    story: ''
  },
  {
    name: 'Princess Cave', area: 'Railay, Krabi', country: 'Thailand', lat: 8.0046, lon: 98.8403, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'boat',
    gettingHere: "We took a ferry, drove a little, then took boats the rest of the way. You can't get to Princess Cave by road, only on these really long wooden boats. Kind of a scary ride, to be honest.",
    story: ''
  },
  {
    name: 'Bangkok', country: 'Thailand', lat: 13.7563, lon: 100.5018, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'boat', gettingHere: '',
    story: ''
  },
  {
    name: 'Istanbul', country: 'Turkey', lat: 41.0082, lon: 28.9784, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', flight: { airline: '', aircraft: '' }, gettingHere: '',
    story: ''
  },
  {
    name: 'Santorini', code: 'JTR', country: 'Greece', lat: 36.4166, lon: 25.4316, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', flight: { airline: '', aircraft: '' }, gettingHere: '',
    story: ''
  },
  {
    name: 'Paros', country: 'Greece', lat: 37.0853, lon: 25.1515, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    gettingHere: '',
    story: ''
  },
  {
    name: 'Athens', country: 'Greece', lat: 37.9838, lon: 23.7275, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    gettingHere: '',
    story: ''
  },
  {
    name: 'Istanbul', country: 'Turkey', lat: 41.0082, lon: 28.9784, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    gettingHere: '', back: homeVia('toronto', { airline: '', aircraft: '' }),
    story: ''
  },

  {
    name: 'Lilongwe', code: 'LLW', country: 'Malawi', lat: -13.9626, lon: 33.7741, when: '2022-06',
    from: TO_MALAWI, by: 'plane', flight: { airline: 'Kenya Airways', aircraft: '' },
    story: ''
  },
  {
    name: 'Dzaleka', area: 'Dzaleka refugee camp', country: 'Malawi', lat: -13.6656, lon: 33.8693, when: '2022-06',
    by: 'bus', gettingHere: '', back: FROM_MALAWI,
    story: ''
  },

  {
    name: 'Lilongwe', code: 'LLW', country: 'Malawi', lat: -13.9626, lon: 33.7741, when: '2023-06',
    from: TO_MALAWI, by: 'plane', flight: { airline: 'Kenya Airways', aircraft: '' },
    story: ''
  },
  {
    name: 'Dzaleka', area: 'Dzaleka refugee camp', country: 'Malawi', lat: -13.6656, lon: 33.8693, when: '2023-06',
    by: 'bus', gettingHere: '', back: FROM_MALAWI,
    story: ''
  },

  {
    name: 'El Segundo', country: 'United States', lat: 33.9192, lon: -118.4165, when: '2024-05', until: '2024-08',
    trip: 'El Segundo', story: ''
  },

  {
    name: 'Zurich', code: 'ZRH', country: 'Switzerland', lat: 47.3769, lon: 8.5417, when: '2025-03',
    from: VIA_NEWARK, by: 'plane', flight: { airline: '', aircraft: '' },
    story: ''
  },
  {
    name: 'Innsbruck', country: 'Austria', lat: 47.2692, lon: 11.4041, when: '2025-03',
    by: 'train', gettingHere: '',
    story: ''
  },
  {
    name: 'Hintertux', area: 'Zillertal', country: 'Austria', lat: 47.1094, lon: 11.6814, when: '2025-03',
    by: 'train', gettingHere: '', back: [{ at: 'zurich', by: 'train' }].concat(homeVia('newark', { airline: '', aircraft: '' })),
    story: ''
  },

  {
    name: 'Warsaw', code: 'WAW', country: 'Poland', lat: 52.2297, lon: 21.0122, when: '2026-06',
    from: VIA_TORONTO, by: 'plane', flight: { airline: '', aircraft: '' },
    photos: [
      { src: 'warsaw-01.jpg', alt: 'The glass roof over the University of Warsaw Library, ivy climbing the walls' },
      { src: 'warsaw-02.jpg', alt: 'The library\'s green roof and a glass dome, seen from the rooftop garden' },
      { src: 'warsaw-03.jpg', alt: 'Looking up through vines at a steel and glass canopy in the rooftop garden' },
      { src: 'warsaw-04.mp4', alt: 'Down the library\'s sloping garden roof to water pouring into a stream' },
      { src: 'warsaw-05.jpg', alt: 'Ivy spilling over the library walls into a courtyard below the garden' },
      { src: 'warsaw-06.jpg', alt: 'A glass dome framed by ivy-covered pillars in the rooftop garden' },
      { src: 'warsaw-07.jpg', alt: 'The Palace of Culture and Science from the steps, banners between its columns' },
      { src: 'warsaw-08.jpg', alt: 'Skyscrapers and the city spread out below, seen from high up the Palace of Culture' },
      { src: 'warsaw-09.jpg', alt: 'An old street lamp under tall trees in a park' },
      { src: 'warsaw-10.jpg', alt: 'The Tomb of the Unknown Soldier and its white arcade' },
      { src: 'warsaw-11.jpg', alt: 'The Polish flag with the Palace of Culture and Science behind it' },
      { src: 'warsaw-12.jpg', alt: 'Castle Square and the Old Town houses in the evening, Sigismund\'s Column on the left' },
      { src: 'warsaw-13.jpg', alt: 'A cobbled Old Town street at dusk, a red brick church on the right' },
      { src: 'warsaw-14.mp4', alt: 'Panning across the painted houses and cafe tables of the Old Town Market Square' },
      { src: 'warsaw-15.jpg', alt: 'Flower arches on a dim Old Town street, the sky glowing at the end' },
      { src: 'warsaw-16.jpg', alt: 'The Warsaw Uprising Monument in front of the green columns of the Supreme Court' },
      { src: 'warsaw-17.jpg', alt: 'A street at sunset, lamps lit on the buildings and orange streaks in the sky' },
      { src: 'warsaw-18.jpg', alt: 'A curved building lit up at sunset, street lamps running down the road' }
    ],
    story: ''
  },
  {
    name: 'Katowice', country: 'Poland', lat: 50.2649, lon: 19.0238, when: '2026-06',
    by: 'train', gettingHere: '',
    photos: [
      { src: 'katowice-01.jpg', alt: 'Me at an outdoor table with dumplings, red cabbage and a beer' },
      { src: 'katowice-02.jpg', alt: 'Me and a friend riding a chairlift past a stadium' },
      { src: 'katowice-03.jpg', alt: 'A red brick arcade looking out on a street hung with ribbons' },
      { src: 'katowice-04.jpg', alt: 'Cafe tables under brick arches, ribbons strung across the street outside' },
      { src: 'katowice-05.jpg', alt: 'A bowl of soup with dark bread' },
      { src: 'katowice-06.jpg', alt: 'Me pointing at an old silver BMW' },
      { src: 'katowice-07.jpg', alt: 'Iron bed frames and small white figures in a bare concrete hall' },
      { src: 'katowice-08.jpg', alt: 'A white room covered floor to ceiling in black letters' },
      { src: 'katowice-09.jpg', alt: 'A painting in a gold frame of a man with a woman pouring from a jug' },
      { src: 'katowice-10.jpg', alt: 'A dark, detailed painting of a face among towers and pipes' },
      { src: 'katowice-11.jpg', alt: 'A museum room of carved altarpieces and church silver' },
      { src: 'katowice-12.jpg', alt: 'A case of gold and silver chalices and a monstrance' },
      { src: 'katowice-13.jpg', alt: 'An old film camera in a worn leather case' },
      { src: 'katowice-14.jpg', alt: 'A church spire over old tenement houses on a gray day' },
      { src: 'katowice-15.jpg', alt: 'Pink and purple petunias in a window box' },
      { src: 'katowice-16.jpg', alt: 'A rainy square in the evening, a glass mall lit pink and purple' }
    ],
    story: ''
  },
  {
    name: 'Prague', country: 'Czechia', lat: 50.0755, lon: 14.4378, when: '2026-06',
    by: 'bus', gettingHere: '',
    story: ''
  },
  {
    name: 'Vienna', country: 'Austria', lat: 48.2082, lon: 16.3738, when: '2026-06',
    by: 'train', gettingHere: '',
    story: ''
  },
  {
    name: 'Katowice', country: 'Poland', lat: 50.2649, lon: 19.0238, when: '2026-06',
    by: 'bus', gettingHere: '',
    story: ''
  },
  {
    name: 'Zakopane', area: 'Tatra Mountains', country: 'Poland', lat: 49.2992, lon: 19.9496, when: '2026-06',
    by: 'bus', gettingHere: '',
    story: ''
  },
  {
    name: 'Warsaw', code: 'WAW', country: 'Poland', lat: 52.2297, lon: 21.0122, when: '2026-06',
    by: 'bus', gettingHere: '', back: homeVia('toronto', { airline: '', aircraft: '' }),
    story: ''
  },

  {
    name: 'Seattle', code: 'SEA', country: 'United States', lat: 47.6062, lon: -122.3321, when: '2026-08', trip: 'Seattle',
    from: [{ at: 'home' }], by: 'plane',
    flight: {
      airline: 'American', aircraft: '',
      photos: [
        { src: 'phl-sea-01.jpg', alt: 'Clouds below the plane, their edges pink in the evening sun' },
        { src: 'phl-sea-02.jpg', alt: 'Tall clouds up close, lit from one side' },
        { src: 'phl-sea-03.mp4', alt: 'Another plane passing below, over pink clouds' },
        { src: 'phl-sea-04.jpg', alt: 'A sea of clouds at dusk with a gap in the middle' },
        { src: 'phl-sea-05.jpg', alt: 'A tower of cloud glowing orange' },
        { src: 'phl-sea-06.jpg', alt: 'A half moon over pink and orange clouds' },
        { src: 'phl-sea-07.jpg', alt: 'Soft pink light across the tops of the clouds' },
        { src: 'phl-sea-08.jpg', alt: 'A storm cloud lit gold by the sunset' },
        { src: 'phl-sea-09.jpg', alt: 'A half moon in a dark blue sky, the last red light on the clouds' },
        { src: 'phl-sea-10.mp4', alt: 'Passing a storm cloud lit orange' },
        { src: 'phl-sea-11.jpg', alt: 'Storm clouds with orange tops running to the horizon' },
        { src: 'phl-sea-12.mp4', alt: 'Storm clouds against the sunset' }
      ]
    },
    story: ''
  },
  {
    name: 'Mount Rainier', area: 'Washington', country: 'United States', lat: 46.7867, lon: -121.7353, when: '2026-08', trip: 'Seattle',
    by: 'car', gettingHere: '',
    photos: [
      { src: 'rainier-01.jpg', alt: 'The three of us in the parking lot below Mount Rainier' },
      { src: 'rainier-02.jpg', alt: 'Me with jagged peaks behind, early in the morning' },
      { src: 'rainier-03.mp4', alt: 'Low clouds in the valley below the peaks' },
      { src: 'rainier-04.jpg', alt: 'Blue mountains and drifting cloud over a forest of firs' },
      { src: 'rainier-05.mp4', alt: 'A waterfall under the glacier, then the whole mountain' },
      { src: 'rainier-06.mp4', alt: 'Fog moving through the firs' },
      { src: 'rainier-07.jpg', alt: 'A buck standing in the path between wildflowers' },
      { src: 'rainier-08.jpg', alt: 'An old tree with drooping bare branches and hanging lichen' },
      { src: 'rainier-09.jpg', alt: 'White wildflowers in front of foggy firs' }
    ],
    back: [{ at: 'seattle', by: 'car' }, { at: 'home', by: 'plane', flight: { airline: 'American', aircraft: '' } }],
    story: ''
  },

  {
    name: 'Tokyo', code: 'HND', country: 'Japan', lat: 35.6762, lon: 139.6503, when: '2027-01',
    from: VIA_JFK, by: 'plane', flight: { airline: '', aircraft: '' }, back: homeVia('jfk', { airline: '', aircraft: '' }),
    story: ''
  },

  {
    name: 'Chamonix', country: 'France', lat: 45.9237, lon: 6.8694, when: '2027-03', trip: 'Chamonix',
    from: VIA_NEWARK.concat([{ at: 'geneva', by: 'plane', flight: { airline: '', aircraft: '' } }]),
    back: [{ at: 'geneva' }, { at: 'newark', by: 'plane', flight: { airline: '', aircraft: '' } }, { at: 'home', by: 'car' }],
    story: ''
  }
];
