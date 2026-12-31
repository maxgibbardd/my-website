# Training log

`/private/workouts/`. Vanilla JS modules, no framework.

| Where | What it does |
| --- | --- |
| `js/app.js` | Loads the data and draws the views |
| `js/store.js` | The one copy of the data, and every way to change it |
| `js/log.js`, `js/dash.js`, `js/progress.js` | The list, the strip at the top, the charts |
| `js/editor.js`, `js/settings.js` | Logging a workout, and the settings |
| `lib/` | Pure logic with tests: the arithmetic, reading typed notes, the labels |

## What it does

- **Log.** One line per workout, grouped by week, opening in place. Edit, repeat, merge or delete.
- **Logging.** Date, label, time, and the numbers that fit the label. Each exercise shows what you did last time. "Paste
  from notes" reads a workout the way you'd type it in a notes app.
- **Top strip.** Sessions this week against the goal and whether it's still reachable, the streak of weeks at goal, and a
  calendar.
- **Progress.** Sessions per week, the best set per session for any exercise, and pace for runs, rides and swims.

**Units** are SI in storage and converted for display, so switching pounds to kilos rewrites nothing.

**Labels** can be added in Settings, or for good in `lib/types.js`.

## Connecting Strava

1. Create an API application at <https://www.strava.com/settings/api>. Set **Authorization Callback Domain** to the site's
   domain, without `https://`.
2. Add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` to the environment and redeploy.
3. In the log: Settings, Connect Strava, then Import history.

After that an activity arrives three ways, each covering for the one before: Strava's webhook within seconds, a check when
the log is opened, and a nightly sweep.

## Connecting Garmin

In Garmin Connect: Settings, Connected Apps, Strava, allow uploads. Watch uploads then arrive through Strava, tagged with
the watch.

`api/_lib/garmin.js` can also take activities straight from Garmin's Activity API. That needs a partner key Garmin has to
approve, and it hasn't been run against their live service.

## Why nothing is duplicated

Every outside activity goes through `api/_lib/ingest.js`, and ends one of three ways:

| The activity is... | What happens |
| --- | --- |
| Already linked to a workout | It refreshes that workout |
| The same session as one in the log | It's attached to it |
| Anything else | It becomes a new workout |

**The same session** means the same day and a compatible label, and either the two started within ten minutes, or the
other was typed by hand and is the only candidate that day. If it would be a guess, it stays separate and Merge joins them.

The link is claimed with an atomic set-if-absent before anything is written, so a webhook delivered five times at once
still makes one workout. Fields you set by hand are locked against later syncs, and a workout you delete stays deleted.
