# Design direction: Private

<!-- Written with the petal-ui skill. Covers the sign-in page, the private index and every app behind them. -->

## Feeling
The control room under the tree: dark, cool, every instrument already on, and nobody else has the
key.

## Who and when
Max, alone, a few times a week, mostly on his phone: what did I spend, am I on track, done.

## Restraint: what we leave out
- No welcome lines, no captions about the place. Labels, figures and actions only.
- One light. Green means live, done or go; if it is none of those it is grey.
- No small tracked capitals, no glow on anything that is not live, no glass.
- The private index never shows an amount, only shapes and counts.

## Signature
**The roots.** The public site is a fractal tree; this is what is under it. The same rule (fork, come
out 0.67 as long) grown downward and held to 45-degree turns, so the roots read as the traces on a
circuit board. They never cross, as real traces don't. Light runs down a root to whatever it feeds.

Where it recurs, loud to quiet:
1. The sign-in page: roots come down from the surface to the password box. The right password lights
   the whole system before the page opens; a wrong one flares red.
2. The private index: one root to each app. On a phone they come out of the foot of the tree icon.
   The root to an app that is not built yet stays dark.
3. Every app: the top bar's lower edge is a trace, and light runs along it while a bank or Strava is
   being asked for news.
4. The tab icon.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Sign in | The password box | Nothing else on the page but the way home |
| Spending | This month's total | The chart under it is the month picker; the figure and everything below follow it |
| Money | Net worth | Syncs redraw in place; typed months stand over linked ones |
| Training | Sessions this week | Stays first at every width |

## Palette
Near-black with a little green in it (`#070a0c`), cool grey ink, one light (`#35e0a1`). Coral
(`#ff8266`) only for money owed or going out, amber for something that needs you. Green and coral
differ in lightness as well as hue and always sit beside a word or an arrow.

## Type
- Text and figures: Hanken Grotesk. The one figure a screen is about is set at 50 to 76px.
- Columns of figures and chart axes: Geist Mono.

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| grow | roots arriving | 1100ms | ease-out cubic |
| pulse | light down a main root, one at a time | 420px a second, every 2.6s | linear |
| surge | password right or wrong | 620 / 700ms | fades out |
| slide | a sheet arriving | 260ms | cubic-bezier(0.2, 0.8, 0.2, 1) |
| hover | any control | 140ms | ease |

With reduced motion the roots are drawn once, still, and signing in goes straight through.

## Detail language
- Radii: panels 16, rooms and sheets 20, controls 10.
- Hairline borders, no shadows except on things that float (tooltips, toasts).

## Decisions log
- 2027-01-01: Max: super modern and sleek, a bit like Kalshi, should feel like a high-tech secret
  lair. This replaces the ledger-paper look on Finances, the lime instrument panel on the training
  log, and the public masthead on the sign-in page.
- 2027-01-01: Sync is automatic, so its button steps back to an outline once a bank is connected.
