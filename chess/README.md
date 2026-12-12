# Chess

Browser chess with no dependencies. Open `index.html`.

## Modes
- **Play** — vs computer (Easy / Medium / Hard) or a friend on the same screen.
- **Teach** — legal-move dots, piece lessons, threat rings (red = your piece in danger, green = enemy piece you can win), a **Hint** button, and feedback after each move (Excellent / Good / Mistake / Blunder) with Undo.

## Files
- [script-chess.js](script-chess.js) — engine (legal moves, check/mate/stalemate, castling, en passant, promotion, draws), alpha-beta AI with quiescence, and UI.
- [styles-chess.css](styles-chess.css), [index.html](index.html).

Engine move generation is verified against standard perft counts.

## Online play
Host a room from the "Play online" panel and share the link/code, or join with a code. See [shared/README.md](../shared/README.md).
