/*
 * make-sample.mjs: a made-up export in Spotify's own format, for trying the page.
 *
 *   node music/tools/make-sample.mjs <folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
mkdirSync(dir, { recursive: true });
let s = 20261226;
const R = () => (s = (s * 48271) % 2147483647) / 2147483647;
const tracks = [];
for (let a = 1; a <= 180; a++) for (let k = 0; k < 9; k++) tracks.push({ a, n: tracks.length + 1 });
const rows = [];
for (const y of [2025, 2026])
  for (let d = 0; d < (y === 2026 ? 359 : 365); d++) {
    const date = Date.UTC(y, 0, 1 + d),
      dow = new Date(date).getUTCDay(),
      wkend = dow % 6 === 0,
      w = Math.floor(d / 7);
    const mood = 0.65 + 0.35 * Math.sin(w / 4.1 + y) + ([11, 29, 30].includes(w) ? -0.55 : 0) + (y === 2026 ? 0.12 : 0);
    // Listening shifts from late nights to early mornings partway through 2026.
    const early = y === 2026 && w > 24;
    const slots = wkend
      ? [
          [11, 2.2, 1],
          [16, 2.5, 1],
          [21, 2, 1.1]
        ]
      : early
        ? [
            [6.8, 0.7, 1.5],
            [12.2, 0.6, 0.4],
            [17.6, 1, 1.5]
          ]
        : [
            [9.5, 1, 0.8],
            [14, 2, 0.9],
            [18, 1.2, 0.8],
            [23, 1.4, 1.4]
          ];
    for (const [c, sd, wt] of slots) {
      let n = Math.max(0, Math.round((R() * 9 + 5) * wt * mood)),
        t = date + (c + (R() + R() - 1) * sd) * 36e5 + 5 * 36e5;
      const obsession = ((Math.floor(w / 3) * 37) % 400) + (y - 2025) * 60;
      while (n-- > 0) {
        const i = R() < 0.16 ? obsession : Math.floor(Math.pow(R(), 2.3) * tracks.length),
          T = tracks[i];
        const skip = R() < (i % 13 === 4 ? 0.6 : 0.14),
          ms = Math.round(skip ? 3000 + R() * 24000 : 150000 + R() * 110000);
        t += ms;
        rows.push({
          ts: new Date(t).toISOString().slice(0, 19) + 'Z',
          ms_played: ms,
          master_metadata_track_name: `Song ${T.n}`,
          master_metadata_album_artist_name: `Artist ${T.a}`,
          spotify_track_uri: `spotify:track:${T.n}`,
          skipped: skip,
          incognito_mode: false
        });
      }
    }
  }
writeFileSync(`${dir}/Streaming_History_Audio_2025-2026_0.json`, JSON.stringify(rows));
