# Ruckus

A party card game for 2 to 8 people. Everyone gets one card and sees every card except their own. Bet on whether yours is the best, and think twice before you fold: a folded 10 costs you 10 extra chips.

Phones are the controllers and any browser can be the TV. The full rules are in [GAME_RULES.md](GAME_RULES.md).

## Play at home

```sh
npm ci
npm run creds
npm run dev -- --host
```

1. Open the **Network** address that the command prints on your phone, not `localhost`, so that the invitation link works for the others. The computer and the phones must be on the same Wi-Fi.
2. Choose **Create a room**, then **Invite** to show the QR code.
3. For a TV, open the same address with `/tv` at the end on it and scan the QR code it shows with the camera of the host's phone. It connects by itself. Without a camera, tap **Connect a TV** on the host's phone and enter the code on the TV.
4. Too few people? Tap **Add a bot** in the lobby.
5. Pick the settings and start.

The game works without internet once it is installed. For development on one computer, `npm run dev` serves it at http://localhost:5173.

## How it is built

| Folder | What it holds |
| --- | --- |
| `src/engine` | The rules as pure TypeScript. A game is its seed and its moves, so it can be replayed exactly. |
| `src/shared` | The messages, the projection that decides what each person may see, and all texts. |
| `src/worker` | The Cloudflare Worker, one Durable Object per room, and the `/mcp` server for AI agents. |
| `src/client` | The phone and TV screens in React. |

Decisions are in [DECISIONS.md](DECISIONS.md), the requirements in [NON_FUNCTIONAL_REQUIREMENTS.md](NON_FUNCTIONAL_REQUIREMENTS.md) (generated from `nfr/BASELINE.md` and `game.profile.json` by `node scripts/render-nfr.mjs`), the look in [DESIGN.md](DESIGN.md) and the playtests in [playtests/](playtests/README.md). Instructions for coding agents are in [AGENTS.md](AGENTS.md).

## Checks

`npm run check` runs everything that CI runs: types, engine tests with 2,000 simulated games, server tests in the Workers runtime, the build, the requirement and licence lists, a secret scan and the browser tests. Stop your own dev server first, because Vite allows one per project. The browser tests need Chromium once: `npx playwright install chromium`.

With the dev server running, two scripts test it from outside:

- `node scripts/mcp-match.mjs 4 community` plays a whole game through the agent tools and prints their response times.
- `node scripts/load.mjs` plays five rooms at once, one of them full, and prints how long an action takes to reach every screen.

## Publishing

The game is at https://ruckus.aroncreates.com. To deploy, check out an up-to-date `main` and run `npm run build`, then `npm run deploy`.

## AI players

Locally, agents can play through `http://localhost:5173/mcp` when `.dev.vars` contains `MCP_DEV_LOGIN="1"`. They see exactly what a person in that seat would see and are labelled in the lobby, and the host can switch them off. Online, `/mcp` is closed until agents have a login.
