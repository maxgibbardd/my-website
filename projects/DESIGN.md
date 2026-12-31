# Design direction: Projects

Made with [Petal UI](https://github.com/maxgibbardd/petal-ui), inside the house rules in
[`shared/`](../shared/#one-house-different-rooms). Read it before changing how the page looks.

## Feeling

A short technical presentation by someone who cares about the details: easy to follow, never a wall, and each project
shows its work.

## Who and when

Someone who came from the tree for the technical side: what I built, what it looks like, and why I made the choices I
made.

## Restraint: what we leave out

- One calm column. Nothing extra shows until a project is opened.
- Decisions are a name and one or two sentences, four at most per project.
- No marketing words.

## Signature

**The column opens into a stage.** When a project expands, its writing stays in the column while its demo and pictures
widen out to nearly the full screen, followed by numbered decisions.

1. Every expandable project widens the same way.
2. Every stage lays its decisions out in the same four-across grid.
3. The status light is a small leaf from the homepage's tree.

## Focus

| Screen | The person's main thing | How it survives |
| --- | --- | --- |
| Projects | Reading one project's story | Opening one never moves the others; text stays at reading width; Esc always leaves Folio's focus mode |

## Palette

macOS Terminal's Pro profile, and its Basic profile in light mode. Folio's miniature uses Folio's own tokens, from its
`src/styles.css`.

## Type

- **Writing**: IBM Plex Sans.
- **Labels, links and demos**: mono.
- **Inside Folio's miniature**: Inter, its UI and default document font.

## Motion

| Name | Used for | Duration | Easing |
| --- | --- | --- | --- |
| widen | The stage opening out of the column | 560ms | cubic-bezier(0.2, 0.7, 0.2, 1) |
| type-swap | "# Chapter one" becoming a heading | 4s loop | Ease in-out |

## Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-17 | Demos and pictures go full width while the writing stays in the column | More to see, without it getting overwhelming |
| 2026-12-17 | A working Folio miniature, and each project's UI decisions with a picture or demo | It should read like a technical presentation |
