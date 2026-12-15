# Library

What I'm reading, at `/library/`. The books stand on a shelf in the order I read
them, with a timeline underneath ("Summer 2026", "Now", "Up next"). Click a spine
and the book lifts out, tips back, turns in the air so its spine becomes its
cover, and lands on the card; the book beside the gap slumps into it. "Put it
back" (or Esc) plays it in reverse. With reduced motion the card just opens.

    index.html    the page
    books.js      the books: edit this to add one or write a note
    library.css   this room's look: colorful spines, a wooden shelf, notes in a handwritten face
    library.js    builds the shelf and timeline from books.js, opens a book

## Adding a book or a note

Everything lives in `books.js`, one object per book, in reading order. The fields
are listed at the top of that file.

- Books with the same `when` sit together on the shelf, under that label.
- `status` is `read`, `reading` (gets a bookmark ribbon) or `next` (drawn as an
  outline, not on the shelf yet).
- `note` is my own take, in my words. It stays hidden until it has something in
  it, then shows in a handwritten face under "My take".
- `color` and `ink` set the spine and cover; pick an `ink` that reads on the
  `color`.
