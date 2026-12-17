# Design direction: Projects

<!-- Written with the petal-ui skill. Tried on the experimental-ui branch first (see EXPERIMENTS.md there, P1 to P15). -->

## Feeling
A short technical presentation by someone who cares about the details: easy to follow, never a
wall, and each project shows its work.

## Who and when
Someone who came from the tree wanting the technical side: what I built, what it looks like, and
why I made the choices I made.

## Restraint: what we leave out
- The list stays one calm column; nothing extra shows until a project is opened.
- Decisions are a name and one or two sentences. No marketing words.
- At most four decisions per project.

## Signature
**The column opens into a stage.** When a project expands, its writing stays in the column, and
its demo and pictures widen out to nearly the full screen, followed by numbered decisions.

Where it recurs:
1. Every expandable project: the widening on open (clip from the column's width to the stage's).
2. Every stage: numbered decisions in the same four-across grid.
3. The status light is a small leaf from the homepage tree.

## Focus
| Screen | The person's main thing | How it survives |
|---|---|---|
| Projects | Reading one project's story | Opening one never moves the others; text stays at reading width; Folio's focus mode fades the page and Esc always brings it back |

## Palette
Terminal Pro, unchanged. The Folio miniature uses Folio's own tokens from its src/styles.css.

## Type
IBM Plex Sans for writing, mono for labels, as before. Inter inside the Folio miniature (Folio's
UI and default document font).

## Motion vocabulary
| Name | Used for | Duration | Easing |
|---|---|---|---|
| widen | the stage opening out of the column | 560ms | cubic-bezier(0.2, 0.7, 0.2, 1) |
| type-swap | "# Chapter one" becoming a heading | 4s loop | ease in-out |

## Decisions log
- 2026-12-17: Max: more visuals (bike photos later); a higher-fidelity Folio demo; show the UI and
  UX decisions, each brief, with a picture, demo or video; not overwhelming; when a project
  expands, the demo and images go full width while the column stays the column; like a technical
  presentation.
- 2026-12-17: Decision copy is a first draft drawn from each project's README and existing text;
  Max to check the wording and reasons are his.
