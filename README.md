# Remember Tomorrow: native Linux port

Reverse engineering of Remember Tomorrow 1.04 BETA 6 (Win32, MSVC 2010, Allegro 5.0.10) and a native Linux
build of it. The native exe is generated from Ghidra's C for every function of `Remember.exe`, with our own
checked source (`src/`) linked over the functions we have verified. It starts, shows the main menu, starts a new
game and draws the galaxy map. It is not finished: some screens crash or draw wrongly.

## What is in git

| Path         | What                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `re/`        | Reverse-engineering tools and records: `symbols.csv`, `structs.h`, names, function comparisons. See `re/README.md` |
| `src/`       | Our own source for verified functions                                                                              |
| `native/`    | Runtime shim, headers and `play.sh` for the native build. The generated code is not in git                         |
| `tests/e2e/` | End-to-end tests (Wine and native). See `tests/e2e/README.md`                                                      |
| `tools/`     | 2022 JavaScript tools (TECH.ALL parser, scenario generator), with their full history. `npm install` there          |

Plans and findings live in Linear (workspace rt-modding, team RT). There are no other markdown files.

## Game files (not in git)

The game itself is not in the repo. A clean checkout has no game data and nothing runs until you add it.
Copy the contents of an original **1.04 BETA 6 Win32** install into the repo root, next to this file:
`Remember.exe`, `RememberNG.exe`, `PICTURE/`, `IMAGES/`, `IMAGES1/`, `SOUND/`, `SONGS/`, `SCENARIO/`, `CELLINFO/`,
`DATA/`, the `.DAT`, `.INI`, `.CFG`, `.ALL`, `.RUS` files, `pack104.*`, `rtq.*`, `PTN77F.ttf` and the DLLs.
`tests/e2e/game_files.txt` is the exact list of 382 files the tests expect. Check for gaps:

```sh
while read -r f; do [ -e "$f" ] || echo "missing: $f"; done < tests/e2e/game_files.txt
```

`.gitignore` keeps all of it out of git. That also means git cannot restore a game file the game or a test
overwrites, so keep your own backup of the original install. The game writes `INIT.DAT`, `PLANET.DAT`, `PROD.DAT`,
`REQ.DAT`, `REMEMBER.CFG` and `Trace` as it runs; they must be real files, not symlinks.

## Tools you need

- `gcc-multilib`, `libc6-dev-i386`, `liballegro5-dev:i386`, `ninja-build`, `gdb` (native build, 32-bit)
- Python 3 with `unicorn`, `capstone` and `pefile`, for the function comparison (`re/scripts/difftest.py`).
  Use the system `/usr/bin/python3` if your default Python lacks them.
- Ghidra 12.1.4 and the pyghidra venv at `~/.local/share/rt-ghidra/venv` (see `re/README.md`)
- Wine, Xvfb and `pactl`, for the tests (see `tests/e2e/README.md`)

## Build and run the native exe

1. Create the Ghidra project from `Remember.exe` as `re/README.md` describes (about a minute), then
   `re/scripts/rt apply` to load our names and signatures.
2. Run the bulk cycle from the repo root:
   ```sh
   re/scripts/bulk_feed.py feed                                              # our signatures into the bulk project
   ~/.local/share/rt-ghidra/venv/bin/python re/scripts/bulk_export.py       # Ghidra C for every function -> native/gen
   re/scripts/bulk_build.py build                                           # gen, ninja, link -> native/build/remember
   ```
   The first export is the slow one. Later exports and builds only redo what changed.
3. Play:
   ```sh
   native/play.sh            # the newest build
   native/play.sh --stable   # the last known-good copy
   native/play.sh --keep     # make the newest build the known-good one, then run it
   ```
   The game runs in a sandbox, `native/run/`: small files are copied, data folders are symlinked and `SAVE*`
   folders are copied, so your originals stay untouched.

## Tests

```sh
python3 -m venv .venv && .venv/bin/pip install pytest pillow python-xlib
.venv/bin/pytest                                                   # the original under Wine
RT_GAME_CMD="'$PWD/native/build/remember'" RT_GAME_TITLE=remember .venv/bin/pytest   # the native build
```

Use a short `--basetemp` (under 100 characters): the game builds save paths in a 128-byte buffer.
Details, parallel runs and the other options are in `tests/e2e/README.md`.

## History note

Git history was rewritten on 2026-12-04 to remove the game files. Commit hashes quoted in Linear before that
date no longer match.
