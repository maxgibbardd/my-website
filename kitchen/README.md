# Kitchen

The cookbook, at `/kitchen/`. It used to be its own repo (`maxgibbardd/cookbook-site`) and moved in here as a section of the site. It keeps its own look: a cook's notebook open on the counter (a paper sheet, a red margin rule, pencil marks, a rosemary sprig). The decisions behind it are in `DESIGN.md`; read that before changing how the page looks.

A single-page recipe site. Everything lives in `index.html`: the styles, the app code, and the recipe
data itself as `SEED_RECIPES` and `SEED_PLANS` near the top of the script.

No build step, no dependencies. Open `index.html` in a browser and it works.

## What the site does

- Recipes scale with the serving stepper; amounts are re-rendered as fractions
- Ingredients check off into a basket bar that fills as you shop
- Step numbers tap to mark done
- Steps with a time get a countdown timer; the tray at the bottom right tracks running timers
- The plate row under the title shows every dish with a photo and loops forever. It drifts very slowly on its own and stops while you drag, swipe or scroll it
- The index filters by course and searches dish names, descriptions and ingredients
- "Feed me something" opens a random recipe
- Keeps the screen awake while cooking, where the browser allows it

## Adding a recipe

Add an object to `SEED_RECIPES`. The shape:

```js
{
  id: "spinach-tomato-pepper-quiche",   // unique, used as the URL hash
  title: "Spinach, Tomato and Red Pepper Quiche",
  category: "Mains",                     // becomes a filter chip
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

Notes on the fields:

- `unit` must be one of the units in the `UNITS` map, or leave it off and fold the counting noun
  into `name` ("3 garlic cloves" is `{ amount: 3, name: "garlic cloves" }`)
- `group` starts a labeled section in the ingredient list and carries down until it changes
- `minutes` on a step is what creates the timer button
- `category` picks the course color from the `COURSES` map (Soups paprika, Bowls turmeric, Mains
  aubergine, and so on). A new course needs an entry there and in `tools/share-cards.mjs`

Optional fields for a fuller recipe page:

- `photos`: `[{ src, thumb?, alt, caption? }]`. Files live in `photos/<recipe-id>/`. The first photo
  is the card image and the page hero; more than one adds a thumbnail strip. Tap opens full size.
- `photo` on a step: an index into `photos`, shown inline under that step
- `cue` on a step: a "Ready when" doneness cue
- `tip` on a step: a technique tip
- `intro`: a short "before you start" paragraph above the steps (line breaks become paragraphs)
- `equipment`: a list shown under the ingredients

## Share links

Link previews can't see the `#id` part of a URL, so each recipe also gets a page at `/kitchen/r/<id>/`
with its own preview card. That page forwards visitors to `/kitchen/#<id>`. The Share button on a recipe uses it.

After adding or changing a recipe, rebuild the share pages and cards and commit what changed in
`r/` and `share/`. From the top of the repo:

```sh
cd kitchen/tools && npm install && cd ..
node tools/share-cards.mjs
```

The card layout is in `tools/share-cards.mjs` and matches the page: the first photo taped down
on the left, the title on a notebook page on the right with a pencil underline in the course color.
Recipes without a photo get a rosemary sprig on an empty paper square instead.

## Deploying

It deploys with the rest of the site: push to `main` and Vercel redeploys. `kitchen/tools/` isn't
uploaded (see `.vercelignore`).
