# Projects

Technical projects. Live at [`/projects/`](https://www.maxgibbard.com/projects/). It should read like a README an
engineer is happy to find; [`DESIGN.md`](DESIGN.md) has the thinking.

| File | What it does |
| --- | --- |
| `index.html` | The page, and the script that opens and closes projects |
| `projects.css` | Terminal's Pro colors, the column, the stage, Folio's look |
| `projects.js` | The small demos inside the projects |
| `folio-demo.js` | A working miniature of Folio |
| `img/` | Images for the projects |

## How it works

Projects sit in one column. Each has a status line, two or three sentences, a line of what it runs on, and links. A
project with more to show has an expand button, which opens two things:

- **the stage**: a demo or pictures and up to four numbered decisions, widening out to nearly the full screen;
- **the writing** under it, which stays in the column.

## The demos

| Project | What runs |
| --- | --- |
| Cycling computer | Simulated GPS sentences for a ride up Kelly Drive, decoded onto a mock of the planned screen. Click one to decode it |
| Folio | The editor in miniature: Markdown shortcuts, menus, outline, light and dark, focus mode. Text stays in the visitor's browser |
| Petal UI | A before and after of the Kitchen, then a live piece of it |
| This site | The original Processing tree ([`shared/tree.js`](../shared/#the-tree)) |

## Adding a project

Copy an `<li class="project">` block in `index.html`.

- `is-active` on its status adds the green leaf, for anything live or underway.
- With nothing more to show yet, leave out the expand button and its `.more` block.
- The `.stage` holds a `.showcase` (demo or images, then a `.caption`) and an `ol.decisions`.
- A decision is an `<li>` with an optional `<figure>`, an `<h4>` and a `<p>`. CSS adds the numbers. For a photo, use
  `<figure class="d-shot"><img ...></figure>`.

Smaller things go in the plain list under "Also".
