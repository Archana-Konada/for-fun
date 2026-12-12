# Shared online play

`online.js` + `online.css` add a "Play online" panel to a game. Serverless: browsers connect directly over WebRTC
(PeerJS, loaded on demand); PeerJS's free cloud is only used for the initial handshake.

- **Rooms:** 10-char random code (crypto RNG, ~50 bits), namespaced peer id `fun-<game>-<code>`.
- **Join link:** `...#room=CODE` (fragment, never sent to a server, cleared after reading).
- **Host approval** for every joiner; wrong game, full room, or started game are rejected.
- **Names** are set once when hosting/joining, limited to 16 letters/digits/space `. _ ' -`, and locked for the session (no chat channel).
- **Host-authoritative:** the host validates every guest request and broadcasts state snapshots; guests validate snapshots before rendering.
- Games: tic-tac-toe, chess, checkers (2 players), Ludo (up to 4 humans; computers fill empty seats).
