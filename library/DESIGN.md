# Design direction: Library

Made with [Petal UI](https://github.com/maxgibbardd/petal-ui), inside the house rules in
[`shared/`](../shared/#one-house-different-rooms). Read it before changing how the page looks.

## Feeling

A quiet reading room: a warm wooden bookcase with a couple of plants, my own words about each book, and a small bird
keeping the shelf company.

## Who and when

Someone curious what I'm reading, browsing slowly. My own takes are what they came for.

## Restraint: what we leave out

- No empty desk on arrival. The book I'm reading starts out open, so the page opens on my words.
- No outline waiting on an empty desk, just one italic line.
- The bird and the mouse are small and occasional. They never block anything or take clicks, and there's one soft chirp
  at most, never before a click.

## Signature

**Books you can take off the shelf.** One tilts toward you and turns in your hand as it glides to the desk.

**The shelf's quiet company**: a bird perched on the books, and once in a while a mouse behind one.

1. Taking a book: if the bird was on it, it flutters off. Sometimes a mouse behind it startles and runs.
2. Sitting still: the bird does a few quick things, then nothing. Every 16 to 30 seconds it hops along one to three books.
3. Putting a book back: the bird may wander home from the desk.

## Focus

| Screen | The person's main thing | How it survives |
| --- | --- | --- |
| Library | Reading my take on a book | The desk never changes size; a book stays open until another is picked or it's put back |

## Palette

The room's tokens are in `library.css`.

- **Bird**: back #7d6450, darker cap and wing, breast #dccbb2, ochre beak.
- **Mouse**: #8f857c, with pink ears and nose.
- **Spines** pass AA with their titles. Two were darkened to: The Dark Side of Innocence #b44a32, The Transparency
  Society #26766f.

## Type

Fraunces throughout. Notes are a touch larger, at 17.5px with a 1.7 line height.

## Motion

| Name | Used for | Duration | Easing |
| --- | --- | --- | --- |
| crouch | Before every hop or flight | 50 to 90ms | Ease out |
| hop | Bird to a nearby book | 150 to 300ms by distance | Straight across, ballistic up and down |
| land | After every hop or flight | A squash, then 80 to 170ms rebound, tail up | Ease out |
| flight | Bird across the page | 560 to 1250ms by distance, wings at 105ms | Quick launch, bursts of beats and glides, a flare to land |
| head dart | Looking around | 70ms, then held 260 to 900ms | Ease out |
| fidget | Tail, blink, preen, fluff, turn | 50 to 1200ms, every 2.4 to 7s | Ease out |
| breathe | Sitting | 1.7s, under 3% | Ease in-out |
| scurry | Mouse to the shelf's end | About 2.6ms per px | Quick start, steady run |

## Details

- **One light**, from the upper left: left walls in shade, right walls lit, shadows falling right.
- **The bookcase** is seen straight on, each shelf set back in one-point perspective.
- **Spines** read top to bottom. Books 9 inches and up are rounded hardcovers, the rest flat paperbacks.
- **Thin spines** borrow a wider hit area from thicker neighbors. Targets never overlap.
- **An open book** leaves a tinted slot with its title, never a blank gap.
- **Plants** are drawn, never animated, and never cover a book or take a tap.
- **The bird** stands exactly on its perch, faces the way it moves, and is quick, then still.

## Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-16 | A quiet reading room, with a bird and a sometimes-hidden mouse | It was mostly fine. It should feel peaceful, with something small to notice |
| 2026-12-16 | The bird crouches, hops in short runs, squashes on landing and flares to brake | It moved well but not like a real bird. Slowing it down wasn't the answer |
| 2026-12-16 | The bird checks its perch when it lands and every so often after | Switching books quickly left it floating in mid-air |
| 2026-12-16 | Taps wait for the books in the air to land; the hover lift is mouse-only | On a phone, taps mid-flight were dropped and the page looked frozen |
| 2026-12-26 | Every book stands beside the next, and a line ties each stretch to its label | I didn't like the gaps between books from different times |
| 2026-12-28 | Readable spines on a phone, titles on hover, the open book's place marked, 44px targets | A human factors pass: recognition over recall, signifiers, Fitts's law |
| 2026-12-30 | A whole bookcase with plants. The shelf a book is on says what it is, and what's next comes wrapped in brown paper | It should look like a real, whole piece of furniture |
| 2026-12-30 | Books tilt off the shelf on their bottom edge and keep their size | They looked like they were expanding |
