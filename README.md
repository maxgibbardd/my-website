<a href="https://www.maxgibbard.com"><img src="home/share.jpg" alt="Max Gibbard, software engineer, Philadelphia" width="640"></a>

# maxgibbard.com

My personal site: [www.maxgibbard.com](https://www.maxgibbard.com). The front page is a fractal tree. Family is the
trunk, and each branch is a section of the site.

The public pages are plain HTML, CSS and JavaScript, with no build step and no dependencies. The private side adds one
serverless function. Push to `main` and Vercel deploys it.

## What's where

Every section is a folder with its own README. The ones with a look of their own also have a `DESIGN.md`, which says
what the page is going for and why.

| Folder | What it is | Live at |
| --- | --- | --- |
| [`home/`](home/) + [`index.html`](index.html) | The tree, the front page | [`/`](https://www.maxgibbard.com/) |
| [`projects/`](projects/) | Technical projects, with working demos | [`/projects/`](https://www.maxgibbard.com/projects/) |
| [`kitchen/`](kitchen/) | The cookbook | [`/kitchen/`](https://www.maxgibbard.com/kitchen/) |
| [`library/`](library/) | What I'm reading, on a shelf | [`/library/`](https://www.maxgibbard.com/library/) |
| [`travel/`](travel/) | Where I've been, on a globe | [`/travel/`](https://www.maxgibbard.com/travel/) |
| [`music/`](music/) | My years of listening, on a stereo | [`/music/`](https://www.maxgibbard.com/music/) |
| [`shared/`](shared/) | What more than one page uses | |
| [`private/`](private/) | Training log and finances, behind a login | `/private/` |
| [`api/`](api/) | The serverless function behind the private side | `/api/` |

At the top level:

| File | What it does |
| --- | --- |
| `middleware.js` | Sends anyone without a session at `/private` to the login page |
| `vercel.json` | Redirects, headers, the `/api` rewrite and the nightly job |
| `scripts/` | The local dev server and the password hasher |
| `test/` | Tests for the API and the private side's logic |
| `robots.txt`, `sitemap.xml` | What search engines may read |

## Where to start reading

- [`home/grove.js`](home/grove.js): the tree. It's regrown every frame, so flying into a branch never runs out of detail.
- [`travel/travel.js`](travel/travel.js): a globe on a 2D canvas, with no map library.
- [`music/deck.js`](music/deck.js): a turntable in WebGL 2, with no 3D library.
- [`api/_lib/ingest.js`](api/_lib/ingest.js): one workout from many webhooks, never two.
- [`private/finance/lib/statement.js`](private/finance/lib/statement.js): reads a card statement pasted out of a PDF.

## Running it

The public pages run on any static server:

```sh
python3 -m http.server 8000     # http://localhost:8000
```

The private side needs the API, so use the dev server (Node 20+, nothing to install):

```sh
npm run dev                     # http://localhost:8000/private/, password: dev
npm test
```

With no `.env.local`, data goes to `.data/store.json` and the password is `dev`. Neither default exists in production:
the deployed API won't answer until it has real settings ([`private/`](private/#setting-it-up-on-vercel)).

## Adding a section

1. Make a folder with an `index.html`. Load `../shared/base.css`, `../shared/house.css`, then its own stylesheet.
2. Copy the masthead from `projects/index.html`. Load `../shared/theme.js` and `../shared/arrive.js` in `<head>`, and
   the page's own scripts with `afterPaint([...])`.
3. Give it one or two twists of its own, in dark and light ([`shared/`](shared/#one-house-different-rooms)).
4. Give its link in `nav.limbs` an `href`, in the top-level `index.html`. The tree picks it up.
5. Add its folder to the redirects and the cache rule in `vercel.json`, a line to `sitemap.xml`, a short README, and a
   row to the table above.

`training/` is next.

## Conventions

- **Comments** say why, not what. Each file opens with what it is and how it's used.
- **Docs**: a README says how a section works, and its `DESIGN.md` says how it should feel.
- **Commits** read `Area: what changed`. A tag like `[H24]` is an experiment's ID. UI ideas are tried on the
  `experimental-ui` branch, logged in `EXPERIMENTS.md` there, and brought to `main` one at a time.
