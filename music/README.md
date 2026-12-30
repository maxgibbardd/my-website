# Music

A turntable and a crate of six records: the year, and the top five songs. Look
and reasons: `DESIGN.md`.

    index.html, music.css      the page
    music.js                   the deck, the crate, the line of notes, the melody
    needle.js                  the 3D view from the side (a WebGL shader, no library)
    spotify.js                 plays songs through Spotify's embed player
    data.js                    totals per year, made by the script below
    tools/build-music.mjs      Spotify export in, data.js out
    tools/top-songs.json       my real top songs, used over the sample ones (only with --sample)
    tools/top-artists.json     the same for my top artists
    tools/make-sample.mjs      a made-up export, for trying the page

## The player's states

`music.js` is always in exactly one of these (`MOVES` lists the ways out of each). Everything, from the
play button to a message from Spotify, goes through `to(state)`.

| State | Sound | Arm | Leaves when |
| --- | --- | --- | --- |
| `paused` | silent | stays put | play, or another record |
| `changing` | silent | up, away, and down on the new one | the record lands: `waiting`, or `paused` if pause was pressed on the way |
| `waiting` | crackle, only here | down, record turning | the song starts, pause, or 12 seconds go by (`stuck`) |
| `playing` | the song | follows it | pause, the song ends (next record, or `paused` after the last), or a stall over 0.7 s (`waiting`) |
| `stuck` | silent | down | play again, Spotify's own play button, or another record |

- Picking several records quickly: the last one wins. A record you switch to starts from the beginning.
- `spotify.js` drops Spotify's late answers: ones about another song, and ones from before a jump. See its header.

## Putting in the real data

1. Request "Extended streaming history" at spotify.com/account/privacy and unzip it when it comes.
2. `node music/tools/build-music.mjs path/to/unzipped/folder`

Keep the export itself out of the repo: every play in it carries an IP address.

A song's versions count as one when only a "Remaster" note tells them apart, and the version played most is
the one that streams.

A play is 30 seconds or more. A skip is the next button (Spotify's own "skipped" mark is missing before
October 2022). Podcasts and private sessions are left out. Hours use Philadelphia
time, including while traveling (`--tz=` changes it).

## Songs

Songs always stream from Spotify; no audio files live here. A top song needs its Spotify track id
(`spotify` in `data.js`), which the export carries. Spotify's script loads only when someone reaches
for a song. Visitors who aren't signed in hear a preview. Where Spotify can't load, the page links to
the song instead.
