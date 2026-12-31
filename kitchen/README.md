# Kitchen

The cookbook. Live at [`/kitchen/`](https://www.maxgibbard.com/kitchen/). It looks like a cook's notebook open on the
counter; [`DESIGN.md`](DESIGN.md) says why.

| File | What it does |
| --- | --- |
| `index.html` | The whole app: styles, code, and the recipes (`SEED_RECIPES` and `SEED_PLANS`) |
| `photos/` | Dish photos, in a folder per recipe |
| `r/`, `share/` | A share page and preview card per recipe. Generated, don't edit |
| `tools/` | The script that makes them (not deployed) |

## What it does

- **Scales** ingredients with the servings, and shows amounts as fractions.
- **Checks off** ingredients into a basket bar, and steps by tapping their number.
- **Times** any step that has a time. Running timers sit in a tray on every screen.
- **Finds** a dish by course, by searching names, descriptions and ingredients, or with "Feed me something" at random.
- **Keeps the screen awake** while cooking, where the browser allows it.

## Adding a recipe

Add an object to `SEED_RECIPES`, then rebuild the share pages (below). The list is one line of strict JSON, because the
script that makes the cards parses it, so quote the keys. Spread out, a recipe looks like this:

```js
{
  id: "spinach-tomato-pepper-quiche",   // unique, used as the URL hash
  title: "Spinach, Tomato and Red Pepper Quiche",
  category: "Mains",                     // picks the course color
  description: "One line for the card.",
  time: "About 1 hr 20 min",
  baseServings: 4,                       // amounts scale from this
  ingredients: [
    { amount: 8, name: "large eggs" },
    { amount: 1, unit: "cup", name: "whole milk" },
    { amount: 2, unit: "tbsp", group: "Oil and seasoning", name: "extra virgin olive oil" }
  ],
  steps: [
    { title: "Heat the oven", text: "Heat the oven to 375°F." },
    { title: "Bake", minutes: 45, text: "Bake until the center barely jiggles." }
  ],
  notes: "Free text. Line breaks are kept."
}
```

| Field | Notes |
| --- | --- |
| `category` | A new course needs a color in `COURSES`, here and in `tools/share-cards.mjs` |
| `unit` | One from the `UNITS` map. Otherwise leave it off: `{ amount: 3, name: "garlic cloves" }` |
| `group` | Starts a labeled section in the ingredients, down to the next one |
| `minutes` (step) | Adds a timer |
| `cue`, `tip` (step) | A "Ready when" cue, and a technique tip |
| `photo` (step) | An index into `photos`, shown under that step |
| `photos` | `[{ src, thumb?, alt, caption? }]`, in `photos/<recipe-id>/`. The first is the plate and the hero |
| `intro` | A short paragraph above the steps |
| `equipment` | A list under the ingredients |

## Share links

Link previews can't see the `#id` in a URL, so each recipe also has a page at `/kitchen/r/<id>/` with its own preview
card. It forwards to `/kitchen/#<id>`, and the Share button uses it.

After adding or changing a recipe, rebuild them and commit what changed in `r/` and `share/`. This needs
[Playwright](https://playwright.dev) with Chromium:

```sh
cd kitchen/tools
npm install && npm install --no-save playwright && npx playwright install chromium
npm run cards
```
