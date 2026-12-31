# Design direction: Music

<!-- Written with the petal-ui skill. Read this before changing how the Music page looks. It sits
inside the house rules in shared/README.md. -->

## Feeling
Late evening, a dark room, a hi-fi cabinet with its lamps on: warm, weighty and precise.

## Who and when
Someone curious about Max, or someone who builds music products for a living, giving it a minute.

## Restraint: what we leave out
- No story slides, share cards, confetti or slogans. That's Spotify's Wrapped; this is one object.
- Every part of the stereo does its real job or isn't there. No volume knob (Spotify's player has its own
  volume), no speakers pretending to move, no meter that isn't showing a number.
- No real cover art and no audio files. Covers are trees; songs stream from Spotify.
- No moods, location or play-by-play. Only totals leave the build script.

## Signature
**A year pressed onto a record, on a turntable you could reach out and touch.** 52 grooves, one a week,
January at the edge. Around a groove is 24 hours, midnight at the back. Brighter is more listening.

**Where it recurs (loud to quiet):**
1. The turntable, in real 3D, from above at an angle; and the same record up close by the needle.
2. The shelf: six records in covers, five with a fractal tree grown from the song's length (minutes turn
   one side of every fork, seconds the other), which ties back to the home page. They slide out of the
   cover, fly over, tilt and land.
3. The tuner dial: the year as notes on lamplit glass, a note a week.
4. The favicon.

## The parts, and what each one is for
| Part | Its job |
|---|---|
| Turntable | What's on and how far in it is. Its start button works. The record turns whenever something plays |
| Shelf | Choosing: click, or drag onto the deck |
| Tuner dial and knob | The year, to tune through. With a song on, it lights the weeks that song was played |
| Meters | Minutes and songs that week; with a song on, its plays and the weeks it was played in |
| Drawer | Spotify's own player, which opens downward so nothing above it moves |
| Tape counter | The year's totals. The wheels roll when the year changes |
| Level meters | Top artists. A segment is 50 minutes in every year, so years compare |
| Equalizer | Top genres. A light is one percent of the year's minutes |

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Music | What's playing | Scrolling, the close-up and changing records don't break it. Past the receiver, a small pause button follows |

## Palette
Midnight blue #0f1520 under the house's espresso. Walnut #6a4632, a dark metal face #212833, glass #050a12 lit
from below, lamp blue #c3e4ff, #8ecbff for what's live, and one orange, #ff9a5e, for the dial's pointer and the
meters' red zone. Light mode: pale wood and a silver face, as those receivers were sold; the glass and the
records stay dark.

## Type
Fraunces throughout (house). Noto Music for the clef.

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| arrive | from overhead down to standing height, lamps up, arm to January | 1.5s | ease out |
| swing | the arm to a groove | 200 to 700ms by distance | ease in-out |
| trade | the old record home behind its cover, the new one out and down | 560 and 640ms, overlapping | ease in-out |
| needle | the meters | 420ms | a slight overshoot, like a real one |
| retune | a new year: the songs slide into their box, the box is swapped, the lid opens, the new songs come out; the lamp dips and the counter rolls | about 3s | ease in-out |
| swoop | down to the needle, and back | 1.9s | ease in-out |

Dragging follows the hand with no easing. Records turn at 33 1/3, and in slow motion up close. The year
rolls to a stop with midnight at the back, where it's read. Reduced motion: things jump, nothing spins.

## Detail language
One light, from the upper left, on everything: the 3D deck, the ledges, the metal. The gaps between the
bays are the cabinet's boards. A flying record is drawn in the deck's own perspective, so it lands exactly.

## Decisions log
- 2026-12-26: Max asked for something as good as a Spotify Wrapped, but more his own, without
  getting too personal. First draft, on sample data, one direction rather than three.
- 2026-12-26: Max sent his real top twelve songs of 2026. They replace the sample songs, set as two
  sides of a record. No cover art (it isn't ours) and no play counts until the export arrives.
- 2026-12-26: Max's top artists of 2026, from memory: Tame Impala, Jeff Buckley, Radiohead,
  Fleetwood Mac. He couldn't recall the fifth, so there are four. Listed with their songs from the
  top twelve; no weekly strip or minutes, since sample numbers beside real names would be false.
- 2026-12-26: Showed three music-themed looks (Sleeve, Hi-fi, Score). Max: keep the record; doesn't
  love Sleeve's fonts and colors; Hi-fi is okay; Score's notes look cool but he couldn't drag them.
  It doesn't all need to be music themed: small icons and touches, a vinyl in the cover of each top
  song, top five instead of twelve. Wants to keep looking for more original ideas.
- 2026-12-26: Fourth try, the crate: back to the house's look; six records you pull onto the deck;
  the year plays as a melody, a note a week, on a stave you can drag; each cover is a fractal tree
  grown from the song's length.
- 2026-12-26: Max's idea: switch to a view from the side, to see the needle in the grooves of the
  turning record. Not sold on making groove depth mean listening; wants the animation right first.
  Added as "Down to the needle". The grooves carry no data.
- 2026-12-26: Max wanted the needle more precise and smooth. Redrawn: a round diamond tip touching
  both walls of a V groove, a tapered cantilever, soft edges. He still has no use for the view.
- 2026-12-26: Max likes the trees as covers, so they stay; songs stream from Spotify's own embed
  player, never from files on the site.
- 2026-12-26: The crate replaces the first draft here, on experimental-ui, to try Spotify for real.
- 2026-12-26: Max wanted the year picker as a dropdown, on the phone at least. Made one everywhere: the
  browser's own control, so a phone opens its usual picker.
- 2026-12-26: The needle view skips the parts of the arm a pixel cannot see. Same picture, about 1.4 to 4 times
  less work. A cleverer walk down the groove walls was tried and dropped: it changed the ridges.
- 2026-12-26: Max hit skipped songs and static while paused when switching near the end of a song. The player is
  now one state at a time (table in README.md), confirmed with him first. Crackle only while waiting for Spotify.
- 2026-12-26: The needle view follows the arm (Max asked for it to match), and grooves already played are lit, in
  both views: that's its job, showing how far into the song you are. In the year the needle hops a groove a week.
  Going down to the needle no longer starts the music by itself.
- 2026-12-30: The real history is in: 2025 and 2026, from Spotify's extended export. The sample note is gone. Private
  sessions stay out, which moves 2026's fifth record to Alameda. A song's line shows its plays, not its length. The
  melody's top note is the third-highest week, because one January week is far above the rest.
- 2026-12-30: 2022, 2023 and 2024 added, at Max's yes. 2018 to 2021 left out: most weeks would be empty.
- 2026-12-30: Skips count the next button in every year, so the years compare; Spotify's own mark starts in October 2022.
- 2026-12-30: Max: a turntable seen from a slight angle, so you can tell it's 3D; a stereo theme through the whole
  page; smoother and more dynamic. The page became one hi-fi cabinet. The deck is real geometry with one light and
  its shadows (deck.js), and the needle view takes over from the same camera. The notes he liked became the tuner dial.
  This replaces "the page isn't themed" from the 26th. The year's record now turns while it plays.
- 2026-12-30: While it loads, the cabinet stands there switched off (the site's skeletons, X9).
- 2026-12-31: Max: the year change should be smoother, like pulling out 2025 and opening it. A year is a box set now,
  and its cover is the lid. Covers can have their own colors each year, from the albums (tools/cover-colors.py).
- 2026-12-31: Max didn't like the year's sound. It's a soft piano in a room, five notes of A major, a rolled chord to
  open each month and one to end on. Pitch is still the week's minutes. Clips of each song were ruled out: Spotify's
  player can't fade or change songs without a gap.
- 2026-12-31: Fixed: grooves popping in at the record's rim up close; the played part twitching backward; the small
  pause button vanishing when paused (it stays, as play).
- 2026-12-31: Some songs wouldn't play for Max. Newer IDs where there are any, other versions tried in turn, the
  crackle capped at 4 seconds, and a plain line with a link when Spotify won't play one.
- 2026-12-31: Max: replace Habits with top genres. A graphic equalizer, one light a percent. The skip and repeat data is
  gone from data.js too.
- 2026-12-31: Max likes the oxblood but isn't sure he loves it. Midnight and Honey are there to try next to it (M3).
- 2026-12-31: Max picked Midnight. It's the only scheme now; oxblood and honey are gone (M3).
