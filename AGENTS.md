# Branch rule

- All work goes to `develop`: features, fixes, docs, chores and dependency updates.
- `main` is production. Never commit or push to it directly, and never force-push it.
- Changes reach `main` only through a pull request from `develop`, merged only when the maintainer says so.
- Never push a `v*` tag without the maintainer's approval: it starts a public release.
- Before you start, run `git checkout develop && git pull`.
