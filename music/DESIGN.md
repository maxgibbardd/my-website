# Design direction: Music

Made with [Petal UI](https://github.com/maxgibbardd/petal-ui), inside the house rules in
[`shared/`](../shared/#one-house-different-rooms). Read it before changing how the page looks.

## Feeling

Late evening, a dark room, a hi-fi cabinet with its lamps on: warm, weighty and precise.

## Who and when

Someone curious about me, or someone who builds music products for a living, giving it a minute.

## Restraint: what we leave out

- No story slides, share cards, confetti or slogans. That's Spotify's Wrapped; this is one object.
- Every part of the stereo does its real job or isn't there. No volume knob (Spotify's player has one), no speakers
  pretending to move, no meter that isn't showing a number.
- No real cover art and no audio files. Covers are trees, and songs stream from Spotify.
- No moods, location or play-by-play. Only totals leave the build script.

## Signature

**A year pressed onto a record, on a turntable you could reach out and touch.** 52 grooves, one a week, January at the
edge. Around a groove is 24 hours, midnight at the back. Brighter is more listening.

Where it recurs, loud to quiet:

1. The turntable in real 3D, and the same record up close by the needle.
2. The shelf: six records in covers. Five have a fractal tree grown from the song's length (minutes turn one side of every
   fork, seconds the other), which ties back to the homepage.
3. The tuner dial: the year as notes on lamplit glass, one a week.
4. The tab icon.

## The parts, and what each is for

| Part | Its job |
| --- | --- |
| Turntable | What's on and how far in it is. Its start button works, and the record turns whenever something plays |
| Shelf | Choosing: click, or drag onto the deck |
| Tuner dial and knob | The year, to tune through. With a song on, it lights the weeks that song was played |
| Meters | Minutes and songs that week. With a song on, its plays and the weeks it was played in |
| Drawer | Spotify's own player. It opens downward, so nothing above it moves |
| Tape counter | The year's totals. The wheels roll when the year changes |
| Level meters | Top artists. A segment is 50 minutes in every year, so years compare |
| Equalizer | Top genres. A light is one percent of the year's minutes |

## Focus

| Screen | The person's main thing | How it survives |
| --- | --- | --- |
| Music | What's playing | Scrolling, the close-up and changing records don't break it; past the receiver, a small pause button follows |

## Palette

- **Room**: midnight blue #0f1520, under the house's espresso.
- **Cabinet**: walnut #6a4632, metal #212833, glass #050a12 lit from below.
- **Light**: lamp blue #c3e4ff, #8ecbff for what's live, and one orange, #ff9a5e, for the pointer and the red zone.
- **Light mode**: pale wood and a silver face, as those receivers were sold. The glass and the records stay dark.

## Type

Fraunces throughout. Noto Music for the clef.

## Motion

| Name | Used for | Duration | Easing |
| --- | --- | --- | --- |
| arrive | From overhead down to standing height, lamps up, arm to January | 1.5s | Ease out |
| swing | The arm to a groove | 200 to 700ms by distance | Ease in-out |
| trade | The old record home, the new one out and down | 560 and 640ms, overlapping | Ease in-out |
| needle | The meters | 420ms | A slight overshoot, like a real one |
| retune | A new year: songs into their box, the box swapped, new songs out | About 3s | Ease in-out |
| swoop | Down to the needle, and back | 1.9s | Ease in-out |

Dragging follows the hand with no easing. Records turn at 33 1/3, and in slow motion up close. With reduced motion, things
jump and nothing spins.

## Details

- **One light**, from the upper left, on everything: the 3D deck, the ledges, the metal.
- **The gaps between the bays** are the cabinet's boards.
- **A flying record** is drawn in the deck's own perspective, so it lands without a seam.

## Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-26 | One object, not slides | As good as a Wrapped, but more my own, without getting too personal |
| 2026-12-26 | Six records you pull onto a deck, top five songs instead of twelve, and a melody you can drag through | Picked over three music-themed looks: a sleeve, a hi-fi and a score |
| 2026-12-26 | Trees as covers, songs from Spotify's player | The art and the audio aren't ours |
| 2026-12-26 | The view beside the needle follows the arm and lights the grooves already played | It has to have a job. This one shows how far in you are |
| 2026-12-26 | The player is one state at a time, with crackle only while waiting | Switching near the end of a song skipped songs and left static |
| 2026-12-26 | The year picker is the browser's own dropdown | A phone opens the picker people know |
| 2026-12-30 | Real history, 2022 to 2026, without private sessions | Most weeks from 2018 to 2021 would be empty |
| 2026-12-30 | The melody's top note is the third-highest week | One January week is far above the rest and would flatten the tune |
| 2026-12-30 | The whole page became one hi-fi cabinet, with the deck in real 3D | From a slight angle you can tell it's an object. The notes became the tuner dial |
| 2026-12-31 | A year is a box set and its cover is the lid | Changing years should feel like pulling one out and opening it |
| 2026-12-31 | A soft piano in A major for the year | I didn't like the first sound. Clips of each song were ruled out: the player can't change songs without a gap |
| 2026-12-31 | Other versions of a song are tried in turn, then a plain line with a link | Some songs wouldn't play |
| 2026-12-31 | Top genres replaced listening habits | I'd rather see these than skips and repeats |
| 2026-12-31 | Midnight blue is the only color scheme | Picked over oxblood and honey |
