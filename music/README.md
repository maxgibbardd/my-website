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

## Putting in the real data

1. Request "Extended streaming history" at spotify.com/account/privacy and unzip it when it comes.
2. `node music/tools/build-music.mjs path/to/unzipped/folder`

Keep the export itself out of the repo: every play in it carries an IP address.

A play is 30 seconds or more. Podcasts and private sessions are left out. Hours use Philadelphia
time, including while traveling (`--tz=` changes it).

## Songs

Songs always stream from Spotify; no audio files live here. A top song needs its Spotify track id
(`spotify` in `data.js`), which the export carries. Spotify's script loads only when someone reaches
for a song. Visitors who aren't signed in hear a preview. Where Spotify can't load, the page links to
the song instead.
