# maxgibbard-site

> **You're on `experimental-ui`, the branch for UI experiments.** Nothing here
> is live. Every experiment is logged in [`EXPERIMENTS.md`](EXPERIMENTS.md),
> and only the ones that get picked move to `main`.

My personal site: [www.maxgibbard.com](https://www.maxgibbard.com).
The front page is a fractal tree. Family is the trunk, and each branch is a
section of the site. The public pages are plain HTML, CSS and JavaScript with no
build step and no dependencies. Push to `main` and Vercel redeploys.

## What's where

Each section of the site is a folder, and each folder has a README for that
section.

| Folder | What it is | Live at |
| --- | --- | --- |
| [`index.html`](index.html) + [`home/`](home/) | The tree, the front page | `/` |
| [`projects/`](projects/) | Technical projects | `/projects/` |
| [`kitchen/`](kitchen/) | The cookbook | `/kitchen/` |
| [`library/`](library/) | What I'm reading, on a shelf | `/library/` |
| [`travel/`](travel/) | Where I've been, on a globe, by trip | `/travel/` |
| [`music/`](music/) | My years of listening, on a stereo | `/music/` |
| [`shared/`](shared/) | Styles and scripts more than one page uses | |
| [`private/`](private/) | Training log and finances, behind a login | `/private/` |
| [`api/`](api/) | The one serverless function the private side talks to | `/api/` |

Still to come, as its own folder: `training/`.

The rest is plumbing:

    robots.txt      keeps /private and /api out of search; points to the sitemap
    sitemap.xml     public pages for Google. Add a line when a section goes live
    middleware.js   turns away anyone without a session at /private
    vercel.json     redirects, routes /api/* to the function, headers, nightly job
    scripts/        dev server, password hasher
    test/           node --test, no browser needed

## Running it

The public pages run on any static server:

    python3 -m http.server 8000     # then open http://localhost:8000

The private side needs the API, so use the dev server (Node 20+):

    npm run dev                     # http://localhost:8000/private/  password: dev
    npm test

`npm run dev` does what Vercel does for this project: serves the files, runs
`middleware.js` in front of `/private`, and hands `/api/*` to `api/index.js`.
With no `.env.local` it keeps data in `.data/store.json` and the password is
`dev`. Neither default exists in production: the deployed API refuses to answer
until it has real settings.

## Adding a section

1. Make a folder named after it, with an `index.html` that loads
   `../shared/base.css`, `../shared/house.css`, then its own stylesheet.
2. Copy the masthead from `projects/index.html`, so every page shares it, and
   load `../shared/theme.js` in the `<head>` for the light/dark switch. Give
   the page's own colors a `:root[data-theme="light"]` version.
   Copy the Home link above the title too, with `../shared/way-home.js`
   (see "The way home" in `shared/README.md`).
   Load `../shared/arrive.js` too, and the page's own scripts with
   `afterPaint([...])`, so it shows itself before they run.
3. Give the page one or two twists of its own (see `shared/README.md`).
4. In the top-level `index.html`, give the section's link in `nav.limbs` an
   `href`. The tree picks it up.
5. Add a short README in the folder, and a row to the table above.
