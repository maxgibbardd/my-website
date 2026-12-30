# Library

What I'm reading, at `/library/`: a low wooden bookcase with a desk beside it
(below it on a phone). The top shelf holds what I'm reading and what's up next,
the shelf below what I've finished, each in order and labeled on the shelf's
front edge. A shelf that fills up spills onto a new one. The plants and the
bookends only take room the books leave, and go when it's needed.

Books are drawn to scale: spine height from the book's height, thickness from
its page count, and the cover on the desk to match. Click a spine and the book
tilts off the shelf toward you, then glides to the desk while turning, so
its spine rotates round to its cover like a real book in your hand. The flying
book is a small 3D box (cover, spine, page edges) moved with transforms only.
Choosing another book while one is out sends the first home and the second out
at the same time. A tap made while a book is still in the air waits for it to
land, then happens. While a book is out, a tinted slot
with its title marks its place. "Put it back", Esc, or pressing that slot returns it.
Hovering a book shows its title, level, above the shelf. On a phone all the books are drawn
thicker by the same factor so they can be read and tapped. The desk never changes size,
so the page doesn't jump. The book I'm reading now starts out open on the desk,
so the page opens on my words. With reduced motion, books open without flying.

A little bird lives on the shelf (`critters.js`). It sits on top of a book and
moves the way small birds do: still most of the time, then a few quick things
(darting looks, a tail flick, a preen), and every so often a short run of hops
along the books. Every jump starts with a crouch and ends with a little squash;
flights bound along in bursts of wingbeats and glides, then flare to land. Take
its book and it flutters off with one soft chirp (only once the visitor has
clicked, so never on load) to another book or the edge of the desk. Now and
then, lifting a book uncovers a mouse behind it that startles and scurries off
the end of the shelf, at most twice a visit. Both stay small and quiet, and sit
still (or stay hidden) with reduced motion. `?mouse=always` shows the mouse
every time, for checking it.

    index.html    the page
    books.js      the books: edit this to add one or write a note
    library.css   this room's look: colorful spines, the bookcase, plants, the desk
    library.js    builds the bookcase from books.js, opens a book
    critters.js   the bird on the shelf and the mouse behind the books
    DESIGN.md     the direction for this room's look

## Adding a book or a note

Everything lives in `books.js`, one object per book, in reading order. The fields
are listed at the top of that file.

- `status` picks the shelf. Books on a shelf with the same `when` share a label.
- `status` is `read`, `reading` (gets a bookmark ribbon) or `next` (still
  wrapped in brown paper; its `color` shows once it's `reading`).
- `note` is my own take, in my words. Once it has something in it, it shows in
  place of the `about` line, in quotes and signed "– Me" (the page adds both).
- `height` (inches) and `pages` set the book's size on the shelf and desk.
- `color` and `ink` set the spine and cover; pick an `ink` that reads on the
  `color`.
