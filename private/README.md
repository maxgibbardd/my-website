# Private

Everything behind the login: a training log, my finances, and room for more.

| Where | What it is |
| --- | --- |
| [`workouts/`](workouts/) | The training log |
| [`finance/`](finance/) | Spending, a balance sheet and a watchlist |
| `index.html`, `login.html` | The private index and the sign-in page |
| `assets/` | What the apps share: the look (`app.css`), the fetch wrapper (`session.js`), DOM and tooltip helpers |
| [`../api/`](../api/) | The server side: every route, and where the data lives |

To run it locally: `npm run dev`, then <http://localhost:8000/private/>. The password is `dev`.

## How it's locked

- **Two doors.** `middleware.js` won't serve anything under `/private` (except the login page) without a session.
  Separately, every `/api` route checks it too. The pages hold no data, so the second door is the one that matters.
- **One password.** Only an scrypt hash of it is stored. Eight wrong tries locks an address out for 15 minutes.
- **A signed cookie.** `mg_session` is HttpOnly, Secure and SameSite=Lax, and lasts 30 days. It's an HMAC-signed token, so
  there's no session table to leak. Changing `SESSION_SECRET` signs every device out.
- **Tokens are encrypted** before they're stored: Strava's, and the bank link's access URL.
- **Requests from other sites** can't write. Private pages go out with `noindex`, `no-cache` and a strict
  Content-Security-Policy.
- **No data in the repo**, with one exception: `api/_lib/seed.js` holds two workouts, written once into an empty database.

## Setting it up on Vercel

Once, in the Vercel project:

1. **Database.** Storage, Create, Upstash for Redis, and connect it to the project. The free tier is plenty.
2. **Password.** Run `npm run hash-password` and save the line it prints as `PRIVATE_PASSWORD_HASH`.
3. **Secrets.** Save two random strings, as `SESSION_SECRET` and `CRON_SECRET`:

   ```sh
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

4. **Redeploy** and open `/private/`. The login page lists anything still missing.

[`.env.example`](../.env.example) has every variable, with a note on each.

## Adding an app

1. Make a folder here, with its routes in `api/index.js`. Auth, storage and the fetch wrapper are already there.
2. Load `assets/app.css`, then one stylesheet of its own. To change the look, redefine the kit's tokens in it.
3. Add it to the private index. Notes is still a placeholder there.
