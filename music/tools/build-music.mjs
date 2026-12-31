/*
 * build-music.mjs: turns Spotify's "Extended streaming history" download into
 * ../data.js, which is all the page reads.
 *
 *   node music/tools/build-music.mjs ~/Downloads/my_spotify_data
 *
 * Only totals leave this script. The raw export has an IP address, device and
 * country on every play, so keep it out of the repo.
 *
 * Options: --tz=America/New_York   the clock used for hours and dates
 *          --years=2022,2023,2024,2025,2026   which years to press
 *          --sample                marks the page as sample data
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const src = args.find(a => !a.startsWith('--'));
if (!src) { console.error('Usage: node build-music.mjs <export folder>'); process.exit(1); }
const tz = opt('tz', 'America/New_York');
const years = opt('years', '2022,2023,2024,2025,2026').split(',').map(Number);

// A skip is the next button. Spotify's own "skipped" mark is missing before October 2022.
const PLAY_MS = 30000;   // Spotify counts a play at 30 seconds
const WEEKS = 52;        // the last week takes the year's spare day or two
const DAY = 86400000;

const walk = d => readdirSync(d).flatMap(f => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : /^(Streaming_History_Audio|endsong).*\.json$/.test(f) ? [p] : [];
});
const files = walk(src);
if (!files.length) { console.error('No Streaming_History_Audio_*.json files in', src); process.exit(1); }

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
const local = ms => Object.fromEntries(fmt.formatToParts(ms).map(p => [p.type, +p.value]));

// "Wasted Time - 2013 Remaster" is still Wasted Time.
const plain = s => s.replace(/\s+-\s+(\d{4}\s+)?(digital\s+)?remaster(ed)?(\s+\d{4})?$/i, '').replace(/\s+\((\d{4}\s+)?remaster(ed)?(\s+\d{4})?\)$/i, '');

const seen = new Set();
const rows = [];
for (const f of files) for (const r of JSON.parse(readFileSync(f, 'utf8'))) {
  const song = plain(r.master_metadata_track_name || ''), artist = r.master_metadata_album_artist_name;
  if (!song || !artist || r.incognito_mode) continue;      // podcasts, private sessions
  const id = `${r.ts}|${r.spotify_track_uri}|${r.ms_played}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const start = Date.parse(r.ts) - r.ms_played;             // ts is when it stopped
  const t = local(start);
  const day = Date.UTC(t.year, t.month - 1, t.day);
  rows.push({ song, artist, uri: r.spotify_track_uri, key: `${song}\u0000${artist}`, ms: r.ms_played, start, day, year: t.year, hour: t.hour,
    week: Math.min(WEEKS - 1, Math.floor((day - Date.UTC(t.year, 0, 1)) / DAY / 7)), skipped: r.reason_end === 'fwdbtn', play: r.ms_played >= PLAY_MS });
}
rows.sort((a, b) => a.start - b.start);

const min = ms => Math.round(ms / 60000);
const iso = d => new Date(d).toISOString().slice(0, 10);
const top = (m, n) => [...m.values()].sort((a, b) => b.plays - a.plays || b.ms - a.ms).slice(0, n);
const add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const most = m => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];       // the version played most, the length it usually ran
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const tally = (m, k, r) => {
  let e = m.get(k);
  if (!e) m.set(k, e = { song: r.song, artist: r.artist, uri: r.uri, plays: 0, ms: 0, skips: 0, by: Array(WEEKS).fill(0), uris: new Map(), ends: new Map() });
  e.ms += r.ms;
  if (r.play) { e.plays++; e.by[r.week]++; add(e.uris, r.uri); add(e.ends, Math.round(r.ms / 1000)); }
  if (r.skipped) e.skips++;
};

// Two colors from each top song's album, if cover-colors.py has been run.
const beside = f => { try { return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), f), 'utf8')); } catch { return {}; } };
const inks = beside('cover-colors.json');
const versions = beside('other-versions.json');       // a track ID, and the ones to try for it in order, found by hand
const lastPlay = new Map(); for (const r of rows) if (r.play) lastPlay.set(r.uri, r.start);

const out = {};
for (const y of years) {
  const mine = rows.filter(r => r.year === y);
  if (!mine.length) continue;
  const songs = new Map(), artists = new Map(), wk = Array.from({ length: WEEKS }, () => new Map()), days = new Map();
  const grid = Array.from({ length: WEEKS }, () => Array(24).fill(0));
  for (const r of mine) {
    tally(songs, r.key, r); tally(artists, r.artist, r); tally(wk[r.week], r.key, r);
    grid[r.week][r.hour] += r.ms;
    if (r.play) { const k = `${r.day}|${r.key}`; const e = days.get(k) || { song: r.song, artist: r.artist, day: r.day, plays: 0 }; e.plays++; days.set(k, e); }
  }
  // The longest silence between two plays of a song that ended this year, and
  // stuck: at least three plays afterwards.
  const last = new Map(), after = new Map(), gaps = [];
  for (const r of rows) {
    if (!r.play || r.year > y) continue;
    if (last.has(r.key) && r.year === y) gaps.push({ key: r.key, song: r.song, artist: r.artist, days: Math.round((r.day - last.get(r.key)) / DAY), day: r.day });
    last.set(r.key, r.day);
  }
  for (const g of gaps) after.set(g, mine.filter(r => r.play && r.key === g.key && r.day >= g.day).length);
  const back = gaps.filter(g => after.get(g) >= 3).sort((a, b) => b.days - a.days)[0];
  const skip = [...songs.values()].sort((a, b) => b.skips - a.skips)[0];
  const binge = [...days.values()].sort((a, b) => b.plays - a.plays)[0];

  // Spotify swaps a song's ID when it's re-released, and the old one can stop playing. So: the version played
  // most recently (of those played at least three times), then the others for the page to fall back on.
  const ids = e => {
    const mine = [...e.uris].map(([u, n]) => ({ t: (/^spotify:track:(\w{22})$/.exec(u || '') || [])[1], n, last: lastPlay.get(u) })).filter(v => v.t).sort((a, b) => (b.n >= 3) - (a.n >= 3) || b.last - a.last).map(v => v.t);
    const own = mine[0], all = [...new Set(mine.flatMap(t => versions[t] || [t]))].slice(0, 3);
    return Object.assign(all, { own });
  };
  out[y] = {
    through: rows.at(-1).year > y ? `${y}-12-31` : iso(mine.at(-1).day),
    minutes: min(mine.reduce((s, r) => s + r.ms, 0)),
    plays: mine.filter(r => r.play).length,
    songs: new Set(mine.filter(r => r.play).map(r => r.key)).size,
    artists: new Set(mine.filter(r => r.play).map(r => r.artist)).size,
    grid: grid.map(w => w.map(min)),
    weeks: wk.map((m, i) => {
      const t = top(m, 1)[0];
      return { minutes: min(grid[i].reduce((a, b) => a + b, 0)), song: t?.song, artist: t?.artist, plays: t?.plays || 0, songs: [...m.values()].filter(e => e.plays).length };
    }),
    topSongs: top(songs, 12).map((e, i) => ({ e, i, t: ids(e) })).map(({ e: { song, artist, plays, by, ends }, i, t }) => ({ song, artist, plays, weeks: i < 5 ? by : undefined, length: clock(most(ends)), spotify: t[0], also: t.length > 1 ? t.slice(1) : undefined, art: t.own !== t[0] ? t.own : undefined, ink: i < 5 ? inks[t.own] : undefined })),
    topArtists: [...artists.values()].sort((a, b) => b.ms - a.ms).slice(0, 5).map(a => ({ artist: a.artist, minutes: min(a.ms), songs: top(new Map([...songs].filter(([, s]) => s.artist === a.artist)), 2).map(s => s.song) })),
    skipped: skip?.skips ? { song: skip.song, artist: skip.artist, times: skip.skips } : null,
    binge: binge && { song: binge.song, artist: binge.artist, plays: binge.plays, day: iso(binge.day) },
    back: back && { song: back.song, artist: back.artist, days: back.days, day: iso(back.day) },
    skipRate: Math.round(100 * mine.filter(r => r.skipped).length / mine.length)
  };
}
// Until the real export is in: my actual top songs and artists, over the
// sample ones. Artists carry no minutes or weeks, since I don't have those yet.
const here = dirname(fileURLToPath(import.meta.url));
if (args.includes('--sample')) {
  const read = f => JSON.parse(readFileSync(join(here, f), 'utf8'));
  const real = read('top-songs.json'), acts = read('top-artists.json');
  for (const y in real) if (out[y]) { out[y].topSongs = real[y]; out[y].real = true; }
  for (const y in acts) if (out[y]) out[y].topArtists = acts[y].map(artist => ({ artist }));
}
const file = join(here, '..', 'data.js');
writeFileSync(file, `/* Made by tools/build-music.mjs. Don't edit by hand. */\nwindow.MUSIC = ${JSON.stringify({ sample: args.includes('--sample'), years: out })};\n`);
for (const [y, d] of Object.entries(out)) console.log(y, d.minutes, 'minutes,', d.plays, 'plays,', d.songs, 'songs, through', d.through);
