# The server

`src/routes/` serves the built page and two routes. It listens on `127.0.0.1`
only.

## Routes

| Route                                        | Answers                                                                                  |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /`, `/style.css`, `/web/…`, `/domain/…` | The built page: the files under `dist/web` read at start, and no other                   |
| `GET /api/map`                               | The document of `planar map --json`, parsed; members the page does not read are left out |
| `POST /api/open` with `{"project":ID}`       | `{"url":"http://127.0.0.1:PORT/"}` of the project's viewer                               |

A failure answers `{"message","said"}`: `message` is the explorer's, `said` is
what planar or forma printed, or `""`.

| Status        | When                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 400, 413, 415 | The body of `POST /api/open` is not such a JSON document, is too large or is not `application/json`                                                    |
| 403           | The `Host` is not `127.0.0.1` or `localhost` with this port, the `Origin` is another, the request comes from another site, or a `POST` has no `Origin` |
| 404, 405      | No such file or project; a method the route does not take                                                                                              |
| 409           | The project's folder is not there                                                                                                                      |
| 500           | Any other failure: `message` is `The explorer failed.`                                                                                                 |
| 502           | planar or forma is missing, failed or answered something else                                                                                          |

## What it runs

- `planar map --json`, and no other planar command. One run at a time:
  requests that arrive during a run get its answer. A run is given 60 seconds,
  longer than planar waits for a busy database.
- `forma explorer --no-open --port 0 FOLDER`, without a shell. `FOLDER` is the
  one planar gives for the project's ID; nothing of the request but the ID is
  used, and a folder that is not an absolute path is refused. The address is
  read from the line forma prints. A folder's viewer is used again while it
  runs; forma ends its own after a time without requests.

The explorer ends the viewers it started when it ends: on `SIGINT`, `SIGTERM`,
`SIGHUP`, `SIGQUIT`, `SIGUSR2`, an unhandled failure or its own exit. It asks
with `SIGTERM` and kills after 6 seconds; a second signal does not wait. Each
viewer is started in a process group of its own, and the signals go to that
group, so that they reach what a wrapper script runs. It signals no other
process. A kill that cannot be caught (`SIGKILL`) leaves the
viewers to end by themselves.

## What it writes

Nothing: it has no database, no file and no setting that stores anything, and
it takes no credential. `planar map` only reads. Opening a project runs forma,
which keeps its own view index in the project's folder, as when it is run by
hand.

## The page

- Every answer carries a content security policy that allows scripts, styles,
  requests and images from the server itself only, no inline script or style,
  and no framing; with `nosniff`, `no-referrer` and `no-store`.
- The page loads nothing from another host and works without a network.
- Names, titles, paths, next steps and planar's and forma's messages are set as
  text, never read as markup. Control, direction and invisible characters are
  written out as `⟨U+…⟩`, a new line as `⏎`, and the text is drawn apart from
  the page's own words.

The server has no sign-in: any program of any user on this machine that can
reach the loopback address can read the map and open a viewer.
