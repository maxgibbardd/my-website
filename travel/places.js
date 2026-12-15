/*
 * places.js: where I've been. The map and the trip list are built from this.
 *
 * One object per place, in the order I went. Fields:
 *   name        what to call it on the map
 *   country     used to name the trip ("Poland & Austria")
 *   lat, lon    decimal degrees (north and east are positive)
 *   when        "YYYY-MM", the month I was there
 *   trip        optional: a name for the trip, if the countries don't say it
 *
 * Trips put themselves together: places next to each other in this list, a
 * month or less apart, are one trip, and the route on the map follows the
 * order here. A trip that starts after this month shows as "Up next".
 */
window.HOME = { name: 'Philadelphia', country: 'United States', lat: 39.9526, lon: -75.1652 };

window.PLACES = [
  { name: 'Tatra Mountains', country: 'Poland', lat: 49.23, lon: 19.98, when: '2026-06' },
  { name: 'Kraków', country: 'Poland', lat: 50.0647, lon: 19.945, when: '2026-06' },
  { name: 'Katowice', country: 'Poland', lat: 50.2649, lon: 19.0238, when: '2026-06' },
  { name: 'Vienna', country: 'Austria', lat: 48.2082, lon: 16.3738, when: '2026-06' },

  { name: 'Chamonix', country: 'France', lat: 45.9237, lon: 6.8694, when: '2027-03', trip: 'Chamonix' }
];
