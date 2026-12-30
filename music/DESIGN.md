# Design direction: Music

<!-- Written with the petal-ui skill. Read this before changing how the Music page looks. It sits
inside the house rules in shared/README.md. -->

## Feeling
Late evening, a dark room, a small crate of records and one on the deck: warm, close and precise.

## Who and when
Someone curious about Max, or someone who builds music products for a living, giving it a minute.

## Restraint: what we leave out
- No story slides, share cards, confetti or slogans. That's Spotify's Wrapped; this is one object.
- The page isn't themed. The music is in the objects: record, crate, stave, player symbols.
- The year's record holds still seen from above: the angle is the time of day. Song records spin.
- No real cover art and no audio files. Covers are trees; songs stream from Spotify.
- No genres, moods, location or play-by-play. Only totals leave the build script.

## Signature
**A year pressed onto a record.** 52 grooves, one a week, January at the edge. Around a groove is
24 hours, midnight at the top. Brighter is more listening. It also reads as tree rings.

**Where it recurs (loud to quiet):**
1. The record on the deck, and the same record up close from the side.
2. The crate: five more records, each in a cover with a fractal tree grown from the song's length
   (minutes turn one side of every fork, seconds the other), which ties back to the home page.
3. The year as a line of notes, which you can drag and hear.
4. The favicon.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Music | What's playing | Scrolling and the side view don't stop it; pausing in Spotify's own player pauses the record |

## Palette
Oxblood velvet #210f14 under the house's espresso; grooves run vinyl, coral #ff8a86, pale peach;
labels take their cover's color. Light: blush paper #f3dfd8, wine ink. Records stay black in both.

## Type
Fraunces throughout (house). Noto Music for the clef.

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| swing | the arm to a groove | 200 to 700ms by distance | ease in-out |
| trade | the old record home to its cover, the new one down | 420 and 480ms, overlapping | ease in-out |
| swoop | from above down to the needle, and back | 1.9s | ease in-out |

Dragging follows the hand with no easing. Records turn at 33 1/3, and in slow motion up close.
Reduced motion: things jump and nothing spins.

## Detail language
Hairline rules, no cards. Shadows only under things that lie on something: record, arm, covers. The
arm turns only on its pivot and its needle always sits in a groove.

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
