# zledger explorer

An interactive 3D view of the zledger engine, served at `/zledger`. The output, `static/zledger.html`, is one self-contained file.

The page runs the engine's own `ffi.zig` compiled to WebAssembly, on an in-memory disk (`src/engine.js`). Everything on screen is read back from engine calls or from the bytes the engine wrote.

| Command (from the repo root)                              | What it does                                                                                 |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `node explorer/zledger/build.mjs`                         | Rebuild `static/zledger.html` after editing `src/`                                           |
| `node explorer/zledger/check.mjs`                         | Compare the WASM engine with the native recording, byte for byte, and check the state model  |
| `node explorer/zledger/interact.mjs`                      | Drive the page in Chromium (`CHROMIUM=/path` to use an installed one)                        |
| `ZLEDGER_DIR=/path/to/zledger explorer/zledger/engine.sh` | Rebuild `engine.wasm`, the native recording and the timings. Needs Zig. Only reads that repo |

`scenario.mjs` is the recorded session. The traders and orders are made up. After changing it, run `engine.sh`, `check.mjs`, then `build.mjs`.

`engine.sh` lists the changes it makes to its temporary copy of the sources so they compile for wasm32.

`src/three.vendor.js` is a trimmed three.js r187 (MIT), copied from the Axel Prism repository.
