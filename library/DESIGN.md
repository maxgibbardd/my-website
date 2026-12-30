# Design direction: Library

<!-- Written with the petal-ui skill. Read this before changing how the Library looks. It sits
inside the house rules in shared/README.md: same masthead, name font and path back to the tree;
the room keeps its own wooden shelf, colorful spines and desk. -->

## Feeling
A quiet reading room: peaceful and calm, a warm wooden bookcase with a couple of plants, my own words
about each one, and a small bird keeping the shelf company.

## Who and when
Someone curious what I'm reading, browsing slowly; my own takes are what they came for.

## Restraint: what we leave out
- No empty desk on arrival: the book I'm reading now starts out open, so the page opens on my words.
- No outline waiting on an empty desk; just the one italic line.
- The bird and the mouse are small and occasional. They never block anything, take clicks, or move
  more than now and then. One soft chirp at most, never before the visitor has clicked.

## Signature
**Books you can take off the shelf.** A book tilts off the shelf toward you and turns in your hand as it
glides to the desk (kept as it was, polished).

**The shelf's quiet company** (added, Max's idea): a little bird perched on the books, and once in
a while a mouse hiding behind one.

Where it recurs:
1. Taking a book: the book tilts out and flies to the desk; if the bird was on it, the bird
   flutters off with a soft chirp; sometimes a mouse behind it startles and runs.
2. Sitting still: the bird is still most of the time, then does a few quick things in a row
   (darting head turns, tail flick, blink, preen, fluff, a tiny hop to turn round); every 16 to
   30 seconds it hops along one to three books.
3. Putting a book back: the bird may wander home from the desk to the shelf.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Library | Reading my take on a book | The desk never changes size; the open book stays open until another is picked or it's put back |

## Palette
Unchanged (travel.css-style room tokens in library.css). Two spines darkened for AA contrast on
their titles: The Dark Side of Innocence #b44a32, The Transparency Society #26766f.
Bird: brown back #7d6450, darker cap and wing, pale breast #dccbb2, ochre beak. Mouse: warm grey
#8f857c with pink ears and nose. Both natural colors that read on either theme.

## Type
Fraunces throughout (house). Notes a touch larger for reading: 17.5px at 1.7 line height.

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| fly | book shelf to desk | as before | as before |
| crouch | before every hop or flight | 50 to 90ms | ease out |
| hop | bird to a nearby book | 150 to 300ms by distance | straight across, ballistic up and down |
| land | after every hop or flight | squash, then 80 to 170ms rebound, tail up | ease out |
| flight | bird across the stage | 560 to 1250ms by distance, wings at 105ms | quick launch slowing to land; bursts of wingbeats and tucked glides; flare at the end |
| head dart | looking around | 70ms snap, held 260 to 900ms | ease out |
| fidget | tail, blink, preen, fluff, turn | 50 to 1200ms, every 2.4 to 7s, sometimes two in a row | ease out |
| breathe | sitting | 1.7s, under 3% | ease in-out |
| scurry | mouse to the shelf's end | about 2.6ms per px | quick start, steady run |

## Detail language
- The bird stands exactly on its perch (feet at the edge), with a soft shadow under it that fades
  in the air; it faces the way it moves
- The bird moves like a real small bird: quick, then still. Head turns snap and hold; the body
  tips with the flight path; wings flare up and legs drop to brake before landing
- Thin spines get a wider invisible hit area, borrowed from thicker neighbors; targets never overlap
- One light, from the upper left: left walls in shade, right walls lit, shadows fall right
- The bookcase is seen straight on, each shelf a box set back in one-point perspective
- Spines read top to bottom; books 9 inches and up are rounded hardcovers, the rest flat paperbacks
- Plants are drawn, never animated, and never cover a book or take a tap
- An open book leaves a tinted slot with its title, never a blank gap

## Decisions log
- 2026-12-16: Max: the Library is mostly fine; it should feel like a quiet reading room, peaceful
  and calm; keep the flying books and polish. Asked for a little bird that traverses the page and
  chirps quietly when you take a book, and a mouse that's sometimes hiding behind a book. Both
  subtle: attention grabbers, not the focus.
- 2026-12-16: Max: the bird's motion was good but not great yet, and not a matter of slowing it
  down. Reworked to move like a real small bird: crouch before every jump, springy hops in short
  runs, squash and tail lift on landing, bounding flight with a flare, darting head turns.
- 2026-12-16: Max found the bird floating in mid-air after switching books quickly (its landing
  spot was taken while it flew). The bird now checks its perch whenever it lands and every so
  often while sitting; if the book is gone it carries straight on to another spot.
- 2026-12-16: Taps on a book while another book was still flying were being dropped (on a phone
  the tapped book also stayed hover-lifted, so it looked frozen). Taps now wait for the books in
  the air to land, then happen; the hover lift is mouse-only.
- 2026-12-26: Max didn't like gaps between books from different times. Every book now stands beside
  the next; a bracket and a thin line tie each stretch to its label below, which can spread out.
- 2026-12-28: The homepage's human factors pass, applied here. Spine titles readable on a phone and
  a level title on hover (recognition over recall), the open book's place marked and "Put it back"
  drawn as a button (signifiers), 44px targets on touch (Fitts's law). One tap already opened a book.
- 2026-12-30: Max: the shelf should be more realistic and whole, a multi-shelf piece of furniture
  with plants, still peaceful, warm and welcoming, using the human factors principles; smooth,
  simple, modern, intuitive. The plank became a low bookcase. The shelf a book is on now says what
  it is (reading and next on top, finished below). Up next is a book in brown paper and string
  instead of a dashed outline. Hovering tips a book out; taking one slides it toward you, since it
  can't go up through the shelf above.
- 2026-12-30: Max: the books looked like they were expanding; have them tilt slightly off the shelf
  toward you instead. They keep their size now, and lean on their bottom edge so the tops of the
  pages show.
