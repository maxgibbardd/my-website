# Projects

The Technical projects page, at `/projects/`.

    index.html     the page
    projects.css   this room's look: Terminal's Pro colors, readable type, the expand column
    projects.js    the demos inside the expanded projects
    folio-demo.js  the working miniature of Folio
    DESIGN.md      the direction (experimental-ui branch)
    img/           images for the expanded projects (the Kitchen before and after)

`index.html` ("Technical projects", technical work only) is one 780px column:
a short intro, then one entry per project with a small status line above the
title (a green dot means live or underway), two or three sentences, a
monospace line of what it runs on, and links. The writing is in IBM Plex Sans
so it's easy to read; monospace is only for the small labels, the stack line,
links and the demos, in Terminal's Pro colors. Smaller things go in the plain list under "Also". To add a project, copy
an `<li class="project">` block; add `is-active` to its status for the dot.

Projects with more to show get an expand button in a narrow right-hand column;
it opens a `.more` block (how it works, what's next, and any demo). Leave the
button out for a project with nothing more yet. The demos live in
`projects.js`:

- Cycling computer: simulated NMEA sentences (valid checksums) for a ride up
  Kelly Drive, decoded in the browser onto a mock of the planned screen. Click a
  sentence to decode it.
- Folio: a blank page with a word count and focus mode (Esc to leave). Text
  stays in the visitor's browser.
- This site: the original Processing tree (`../shared/tree.js`), running small.
- Petal UI: one before/after pair of the Kitchen's first screen, then a small live
  piece of the Kitchen in its own colors. The rosemary sprig grows and the pencil
  line draws under the title and each dish whenever the section opens (Replay runs
  it again; hovering a dish redraws its line). Below it, a few words on bringing
  a page to life, with the Library as the example.

## The stage (experimental-ui)

Inside each `.more`, a `.stage` holds the visual part: a `.showcase` (demo or
images, then a `.caption`) and an `ol.decisions`. The stage is as wide as the
screen allows (up to 1200px); the `h3` and `p` after it stay in the column.
Opening a project plays the stage widening out of the column.

A decision is an `<li>` with an optional `<figure>` (a picture or small live
thing), an `<h4>` and a `<p>`. Numbers come from CSS. To add bike photos, add a
`<figure class="d-shot"><img ...></figure>` to a decision, or put images in the
showcase.

The Folio miniature (`folio-demo.js`, `.fo` in `projects.css`) uses Folio's own
colors and Inter. It types, takes the Markdown shortcuts, builds an outline,
switches light and dark, and has focus mode. The screenshots in `img/folio-*`
come from Folio's website.
