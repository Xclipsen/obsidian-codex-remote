# Codex Remote for Obsidian

Obsidian plugin (desktop and iPad) that talks to Codex on the owner's own server through a
small private bridge.

**The code is not on `main`.** `main` has only this file, the README, the licence and
`.gitignore`. The source is on `feat/ionos-deployment`; its pull requests #1 to #5 were
closed without a merge, and the prereleases 0.1.0 to 0.1.4 were tagged from that line. For
code work start there, and first bring it into `main` with a pull request. For everything
else about branches and merging, the owner's global agent rules apply.

## Layout (on that branch)

- `plugin/`: Obsidian plugin in TypeScript; `shared/`: code used by both sides.
- `server/`: the bridge (Node, no production dependencies), listens only on localhost.
- `deploy/`: reference setup of the bridge; `preview/`: browser preview with made-up notes.
- `scripts/`, `tests/`: build, smoke test and unit tests.

## Build and test

- Node 22 or newer: `npm ci`, then `npm test`, `npm run typecheck`, `npm run build`.
- `npm run preview` shows the chat with simulated answers. `npm run smoke` needs an
  installed Codex CLI, uses an empty test profile and starts no model call.
- A release needs `manifest.json`, `main.js` and `styles.css` as single assets, and the same
  version in `manifest.json`, `versions.json` and `package.json`. Installation is through
  BRAT from the prereleases.

## Rules

- The bridge only reads the vault on the server. Changes to notes are written by the plugin,
  after a review or in YOLO mode.
- Test only with made-up notes, never with the owner's vault or Codex login.
- The connection key stays in Obsidian's secret storage and in a token file on the server.
  Never commit or print it.
- This repo is public: no hosts, addresses or live paths. Where the bridge runs is in
  `SERVICES.md` of the owner's private server-stacks repo.
