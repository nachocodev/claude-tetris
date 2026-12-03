# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris clone on HTML5 Canvas. Three source files (`index.html`, `style.css`, `game.js`), no dependencies, no `package.json`, no build step, no tests, no linter. README and in-game UI text are in Spanish; keep user-facing strings in Spanish.

## Running

```bash
open index.html                 # direct (macOS)
python3 -m http.server 8000     # or any static server, then http://localhost:8000
```

Verification is manual in the browser.

## Architecture (`game.js`)

- **Single global state.** All game state lives in module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `lastTime`, `dropAccum`, `dropInterval`, `animId`). `init()` resets all of them and is also the restart handler. Any new state must be reset in `init()`.
- **Type = color index = cell value.** `PIECES[type]` matrices are filled with their own type number (1–7), which is also the index into `COLORS`. `merge()` copies those values into `board`, so `board[r][c]` is `0` (empty) or the piece type. Keep `PIECES` and `COLORS` index-aligned; index `0` is `null` in both.
- **Collision is the single source of truth.** Movement, rotation (`tryRotate` with kicks `[0,-1,1,-2,2]`), gravity, soft/hard drop and the ghost piece (`ghostY`) all go through `collide(shape, x, y)`. Cells with `y < 0` are allowed (above the board).
- **Lock pipeline:** `lockPiece()` → `merge()` → `clearLines()` (scoring, level, `dropInterval`) → `spawn()`. Game over is detected in `spawn()` when the new piece collides immediately.
- **Loop:** `requestAnimationFrame`-driven `loop(ts)` accumulates `dropAccum` and steps gravity when it exceeds `dropInterval`; it redraws the whole board every frame. Pause/game over stop it via `cancelAnimationFrame(animId)`.
- **Scoring:** `LINE_SCORES[cleared] * level`; hard drop +2/row, soft drop +1/row. Level = `floor(lines/10)+1`; `dropInterval = max(100, 1000 - (level-1)*90)`.

## Coupled values

- `<canvas id="board">` size in `index.html` must equal `COLS*BLOCK` × `ROWS*BLOCK` (currently 300×600). Change both together.
- `drawNext()` assumes a 4×4 preview grid at 30px, matching `<canvas id="next-canvas">` 120×120.
- Key bindings live in the `keydown` listener and are mirrored in the controls list in `index.html` and the README table.
