# AGENTS.md

Guidance for agents working in planar-explorer. This repository is public: see
[Contributing](CONTRIBUTING.md) and the [MIT license](LICENSE).

## What this repository is

A local, read-only web page over Planar's registry of projects, in TypeScript on
Node. The `planar` program owns the registry and its rules: this page shows what
`planar` answers, never opens its database and computes no state that `planar`
gives.

## Context routing

| If the work is about…                | Read first                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| What it does and how to run it       | [README.md](README.md)                                                                                     |
| Routes, safety, the programs it runs | [docs/server.md](docs/server.md)                                                                           |
| What changed                         | [CHANGELOG.md](CHANGELOG.md)                                                                               |
| Proposing a change                   | [CONTRIBUTING.md](CONTRIBUTING.md)                                                                         |
| The document it reads                | [Planar, the registry](https://github.com/locusipse/planar/blob/main/docs/guides/registry.md#for-programs) |
| TypeScript style, layout and tests   | [project-standards, TypeScript](https://github.com/locusipse/project-standards/tree/main/typescript)       |
| Git, commits and pull requests       | [project-standards, git](https://github.com/locusipse/project-standards/blob/main/general/git.md)          |

Register every new top-level document in this table.

## Layout

| Path                           | Holds                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `src/main.ts`, `src/config.ts` | The command; the only reader of the environment                                       |
| `src/routes/`                  | The HTTP server and the built files                                                   |
| `src/domain/`                  | The document and its parser (shared with the page), reading it, the viewers           |
| `src/libs/`                    | Running planar, forma and the browser                                                 |
| `src/web/`                     | The page: `models/` is pure and tested in Node, `components/` draws                   |
| `tests/`                       | The built command against stand-ins and a real planar; `flows/` in a headless browser |

## Rules

- No runtime dependency, and nothing of anyone else in the built page. A new
  development dependency needs a reason in the pull request.
- Anyone's text reaches the page through `theirs` or `shown`, never as markup.
  No inline script or style.
- A test runs the programs on a home of its own (`tests/support/sandbox.ts`)
  and never the person's. It signals only processes it started.
- `parseMap` follows planar's document. A member it needs that an older planar
  lacks makes the page say that planar is too old.

## Verify before reporting done

```sh
npm ci && npm run check && git diff --check
```

`check` runs the type check, the format check and linter, the build and the
tests. The browser test needs a `chrome-headless-shell`
(`PLANAR_EXPLORER_BROWSER`, or Playwright's download) and the real-planar test
needs `PLANAR_EXPLORER_PLANAR`; each says when it skips. Run both for a change
to the page or to what is read from planar.

## Git

Branch, open a draft pull request, and sign off every commit (`git commit -s`).
The owner merges.
