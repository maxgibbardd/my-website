# Music

My years of listening, on a stereo. Live at [`/music/`](https://www.maxgibbard.com/music/). A turntable, a receiver, and
a shelf of six records: the year and its top five songs. [`DESIGN.md`](DESIGN.md) has the thinking.

| File | What it does |
| --- | --- |
| `music.js` | The player, the shelf, the dial, the meters, the melody |
| `deck.js` | The turntable in 3D (WebGL 2), and a flat one where that's missing |
| `needle.js` | The view beside the needle, from `deck.js`'s camera |
| `spotify.js` | Plays songs through Spotify's embed player |
| `data.js` | Totals per year. Generated, don't edit |
| `index.html`, `music.css` | The page |
| `tools/` | The scripts that make `data.js` (not deployed) |

## The player

`music.js` is always in exactly one of these states. Every button, record and message from Spotify goes through
`to(state)`, and `MOVES` lists the ways out of each.

| State | Sound | Arm | Leaves when |
| --- | --- | --- | --- |
| `paused` | None | Stays put | Play, or another record |
| `changing` | None | Up, away, and down on the new one | The record lands |
| `waiting` | Crackle, for up to 4 s | Down, record turning | The song starts, pause, or 22 s go by (`stuck`) |
| `playing` | The song | Follows it | Pause, the song ends, or it stalls for over 0.7 s (`waiting`) |
| `stuck` | None | Down | Play again, Spotify's own play button, or another record |

Pick several records quickly and the last one wins. A record you switch to starts from the beginning.

## Songs

Songs stream from Spotify. No audio or cover art is stored here. Spotify's script loads only when someone reaches for a
song, and visitors who aren't signed in hear a preview.

### When a song won't play

The embed skips some songs: an old ID after a re-release, or no preview for someone who isn't signed in.

1. `build-music.mjs` picks the version I played most recently, and lists the others in `also`.
2. The page tries them in turn.
3. If none plays, it says so and links to Spotify.

IDs found by hand go in `tools/other-versions.json`, in the order to try them.

## Updating the data

1. Request "Extended streaming history" at [spotify.com/account/privacy](https://www.spotify.com/account/privacy), and
   unzip it when it comes.
2. Run `node music/tools/build-music.mjs path/to/unzipped/folder`.
3. For cover colors taken from the albums, run `python3 music/tools/cover-colors.py` (needs Pillow), then step 2 again.

> **Keep the export out of the repo.** Every play in it carries an IP address.

What counts:

- **A play** is 30 seconds or more. Podcasts and private sessions are left out.
- **Hours** use Philadelphia time, even while I was traveling (`--tz=` changes it).
- **Versions** of a song count as one when only a "Remaster" note tells them apart.
- **Genres** are shares of minutes. Spotify's export has none, so `tools/genres.json` sorts the artists by hand. That
  covers 85 to 87% of each year's minutes, and the rest is left out of the percentages.

With no export, `tools/make-sample.mjs` makes one up. Build with `--sample` to put my real top songs and artists
(`tools/top-songs.json`, `tools/top-artists.json`) over it.
