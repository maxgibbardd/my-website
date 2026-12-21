/*
 * places.js: where I've been. The map, the trip cards and each trip's journal
 * are built from this.
 *
 * One object per stop, in the order I went. A place I came back to (ending a
 * trip where it started) gets a second entry. Fields:
 *   name        what to call it on the map
 *   area        optional: the region or what it's near ("Tatra Mountains")
 *   country     used to name the trip ("Poland & Austria")
 *   lat, lon    decimal degrees (north and east are positive)
 *   when        "YYYY-MM", the month I was there
 *   by          how I got here from the stop before: "train", "bus", "plane",
 *               "car", "boat" or "walk". Leave it off the first stop.
 *   story       my story from this place, in my words. "" until I write one.
 *   gettingHere my story from the trip here from the stop before. "" until I
 *               write one.
 *   unordered   optional: true on any stop of a trip whose order I don't
 *               remember; that trip shows its places but no route
 *   until       optional: "YYYY-MM", the last month of a long stay
 *   trip        optional: a name for the trip, if the countries don't say it
 *
 * Trips put themselves together: stops next to each other in this list, a
 * month or less apart, are one trip, and the route on the map follows the
 * order here. A trip that starts after this month shows as "Up next".
 */
window.HOME = { name: 'Philadelphia', country: 'United States', lat: 39.9526, lon: -75.1652 };

// Other homes, drawn as rings like Philadelphia. `private` hides the
// coordinates on hover; the position is the lake, not the house.
window.HOMES = [
  window.HOME,
  { name: 'Canada home', country: 'Canada', meta: 'Canada', lat: 44.54, lon: -76.44, private: true }
];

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
    name: 'Vancouver', country: 'Canada', lat: 49.2827, lon: -123.1207, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    story: ''
  },
  {
    name: 'Maui', area: 'Hawaii', country: 'United States', lat: 20.7984, lon: -156.3319, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', gettingHere: '',
    story: ''
  },
  {
    name: 'Bangkok', country: 'Thailand', lat: 13.7563, lon: 100.5018, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', gettingHere: '',
    story: ''
  },
  {
    name: 'Princess Cave', area: 'Railay, Krabi', country: 'Thailand', lat: 8.0046, lon: 98.8403, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    gettingHere: '',
    story: ''
  },
  {
    name: 'Istanbul', country: 'Turkey', lat: 41.0082, lon: 28.9784, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', gettingHere: '',
    story: ''
  },
  {
    name: 'Santorini', country: 'Greece', lat: 36.4166, lon: 25.4316, when: '2018-07', until: '2018-08', trip: 'Summer 2018',
    by: 'plane', gettingHere: '',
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
    gettingHere: '',
    story: ''
  },

  {
    name: 'Lilongwe', country: 'Malawi', lat: -13.9626, lon: 33.7741, when: '2022-06',
    story: ''
  },
  {
    name: 'Dzaleka', area: 'Dzaleka refugee camp', country: 'Malawi', lat: -13.6656, lon: 33.8693, when: '2022-06',
    by: 'bus', gettingHere: '',
    story: ''
  },

  {
    name: 'Lilongwe', country: 'Malawi', lat: -13.9626, lon: 33.7741, when: '2023-06',
    story: ''
  },
  {
    name: 'Dzaleka', area: 'Dzaleka refugee camp', country: 'Malawi', lat: -13.6656, lon: 33.8693, when: '2023-06',
    by: 'bus', gettingHere: '',
    story: ''
  },

  {
    name: 'El Segundo', country: 'United States', lat: 33.9192, lon: -118.4165, when: '2024-05', until: '2024-08',
    trip: 'El Segundo', story: ''
  },

  {
    name: 'Zurich', country: 'Switzerland', lat: 47.3769, lon: 8.5417, when: '2025-03',
    story: ''
  },
  {
    name: 'Innsbruck', country: 'Austria', lat: 47.2692, lon: 11.4041, when: '2025-03',
    by: 'train', gettingHere: '',
    story: ''
  },
  {
    name: 'Hintertux', area: 'Zillertal', country: 'Austria', lat: 47.1094, lon: 11.6814, when: '2025-03',
    by: 'train', gettingHere: '',
    story: ''
  },

  {
    name: 'Warsaw', country: 'Poland', lat: 52.2297, lon: 21.0122, when: '2026-06',
    story: ''
  },
  {
    name: 'Katowice', country: 'Poland', lat: 50.2649, lon: 19.0238, when: '2026-06',
    by: 'train', gettingHere: '',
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
    name: 'Zakopane', area: 'Tatra Mountains', country: 'Poland', lat: 49.2992, lon: 19.9496, when: '2026-06',
    by: 'bus', gettingHere: '',
    story: ''
  },
  {
    name: 'Warsaw', country: 'Poland', lat: 52.2297, lon: 21.0122, when: '2026-06',
    by: 'bus', gettingHere: '',
    story: ''
  },

  {
    name: 'Seattle', country: 'United States', lat: 47.6062, lon: -122.3321, when: '2026-08', trip: 'Seattle',
    story: ''
  },

  {
    name: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503, when: '2027-01',
    story: ''
  },

  {
    name: 'Chamonix', country: 'France', lat: 45.9237, lon: 6.8694, when: '2027-03', trip: 'Chamonix',
    story: ''
  }
];
