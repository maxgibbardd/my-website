# experimental-ui: the branch for UI experiments

This branch is the permanent home for UI experiments on this site. This file
exists only here; it never goes to `main`.

- Try every new UI idea on this branch. Don't make a new branch for it, and
  don't put it on `main`.
- Merge `main` in before starting something new.
- Give each change an ID and its own commit starting with that ID (`[H11] ...`), and
  an entry in `EXPERIMENTS.md`: what, where, depends on, how to port. Add a log line.
- Never merge this branch into `main`. When Max picks a feature, port just that
  one, using its entry, then mark it "on main".
- Leave the README note, this file and `EXPERIMENTS.md` behind when porting.
