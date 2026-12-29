# planar-explorer

A local page that shows the projects of this machine: the workspaces, their
projects, which project requires which, how far behind each link is, which
links are broken, and the work in flight. It reads them from
[Planar](https://github.com/locusipse/planar) and changes nothing. A project
opens in [Forma](https://github.com/locusipse/forma)'s viewer.

## Status

2026-12-28. Release 0.1.0. It needs Planar 0.2.0 or later; with an older one
the page says so. Opening a project needs Forma 0.3.0 or later, as under
[Requirements](#requirements).

## Getting started

Take the archive for your host (`darwin-arm64`, `linux-arm64` or
`linux-x86_64`) from the
[releases](https://github.com/locusipse/planar-explorer/releases), unpack it
and run `bin/planar-explorer`; it brings its own Node.

To build from source you need Node 22 or later and `git`:

```sh
git clone https://github.com/locusipse/planar-explorer
cd planar-explorer
npm ci
npm run build
node dist/src/main.js
```

It prints its address, `http://127.0.0.1:7460/`, and opens the browser.
Ctrl-C ends it. `npm link` puts it on `PATH` as `planar-explorer`.

```text
planar-explorer [--port N] [--no-open]
```

| Option      | Meaning                                                                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--port N`  | Listen on this port of `127.0.0.1`; `0` lets the system pick one. Without it the port is 7460, or a free one when that is taken. A port given and taken is an error. |
| `--no-open` | Print the address and do not open the browser.                                                                                                                       |
| `--help`    | Show the usage.                                                                                                                                                      |

## Requirements

| Program                        | Found as           | Setting                                    | Without it                                        |
| ------------------------------ | ------------------ | ------------------------------------------ | ------------------------------------------------- |
| `planar`                       | `planar` on `PATH` | `PLANAR_EXPLORER_PLANAR` names the program | The page says it was not found, or is too old     |
| `forma`, built with its viewer | `forma` on `PATH`  | `PLANAR_EXPLORER_FORMA` names the program  | Opening a project says why; everything else works |

Opening a project needs a `forma` whose `forma explorer` serves in the
foreground and prints `forma: serving at …`. With one that hands the viewer to
another program, the page says that forma ended or gave no address, and the
explorer does not end a viewer started that way.

The program named may be a wrapper script: the explorer signals the whole
process group it starts.

Both have release binaries:
[Planar](https://github.com/locusipse/planar/releases) 0.2.0 or later and
[Forma](https://github.com/locusipse/forma/releases) 0.3.0 or later, which holds
its viewer. To build them from source, with Go installed, run `make build` in a checkout of
[Planar](https://github.com/locusipse/planar), which writes `go-out/planar`,
and `make build-explorer` in a checkout of
[Forma](https://github.com/locusipse/forma) with
[forma-explorer](https://github.com/locusipse/forma-explorer) checked out beside
it, which writes `bin/forma`. Name each program with its setting above.

Planar's own settings, such as `PLANAR_HOME`, apply: the `planar` it runs
inherits the environment.

## Using the page

- The map draws a box per workspace, empty ones too, a node per project and an
  arrow from each project to what it requires. A required project that is not
  registered is drawn as unknown. Every state is written in words.
- Select a project on the map or in a list for its folder and repositories,
  its links both ways and its items in flight.
- Drag to move the map; Ctrl or Cmd with the wheel, a pinch, or the buttons to
  zoom. By keyboard: Tab to the map, the arrow keys move between projects,
  Enter selects, Shift with an arrow moves the map, `+`, `-` and `0` zoom and
  fit, Escape clears the selection.
- The page reads again every 10 seconds while it is visible, and on Refresh.

## Documentation

| Document                           | Holds                                                 |
| ---------------------------------- | ----------------------------------------------------- |
| [docs/server.md](docs/server.md)   | The server's routes, what it runs and what it refuses |
| [AGENTS.md](AGENTS.md)             | The layout and the verify command                     |
| [CHANGELOG.md](CHANGELOG.md)       | What changed                                          |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to propose a change                               |

The built page holds only this repository's code: no library, font or image of
anyone else, so there is no further licence to carry. The development tools
(TypeScript, Biome, the Node types) are not part of it.

## License

[MIT](LICENSE)
