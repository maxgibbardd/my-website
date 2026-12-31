# Library

What I'm reading. Live at [`/library/`](https://www.maxgibbard.com/library/). A low wooden bookcase with a desk beside
it; [`DESIGN.md`](DESIGN.md) says why it looks the way it does.

| File | What it does |
| --- | --- |
| `books.js` | The books. Edit this to add one or write a note |
| `library.js` | Builds the bookcase from `books.js`, and opens a book |
| `critters.js` | The bird on the shelf and the mouse behind the books |
| `library.css` | The bookcase, spines, plants and desk |
| `index.html` | The page |

## How it works

- **The shelves.** What I'm reading and what's next go on top, what I've finished below. A full shelf spills onto a new
  one. Plants and bookends only take the room the books leave.
- **Books are to scale.** Height and page count set the spine and the cover. On a phone they're all thicker by the same
  factor, so they can be read and tapped.
- **Taking a book.** It tilts off the shelf and glides to the desk while turning, so its spine becomes its cover. It's a
  small 3D box, moved with transforms only. A slot with its title marks its place.
- **Putting it back.** "Put it back", Esc, or pressing its slot. Picking another book swaps the two.
- **The desk never changes size**, so nothing jumps. The book I'm reading starts out open.
- **The bird** takes off with one soft chirp when its book is taken. **The mouse** is sometimes behind a book, at most
  twice a visit. Add `?mouse=always` to the URL to check it.
- **With `prefers-reduced-motion`** books open without flying, the bird sits still and the mouse stays hidden.

## Adding a book or a note

Add an object to `books.js`, in reading order. Its fields are listed at the top of that file. The ones to know:

| Field | Notes |
| --- | --- |
| `status` | `read`, `reading` (gets a bookmark) or `next` (wrapped in brown paper) |
| `when` | The label on the shelf. Books that share one sit together |
| `note` | My own take. Once there is one it replaces `about`, in quotes and signed (the page adds both) |
| `height`, `pages` | The real book, in inches and pages |
| `color`, `ink` | The spine and the text on it. Check the contrast |
