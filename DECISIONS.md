# Decisions

Choices made where `GAME_RULES.md` was silent, ambiguous or could not be followed as written, and every owner's call. Newest first. One line per decision; say who decided ("owner's call") when it was not derived from the rules.

## Game-specific

<!-- The new-game skill adds a dated section here: one line per NFR override (ID, change, rules section) and per rule interpretation. -->

### Bootstrap (2026-12-24)

- Exported from `party-game-template` at `88369fc3990e70fac7b3a98a1952f77d9b9c9fe8`, whose content is identical to template `main` at `95e5641bdbe0630e2f8193f478d937135997e0ac`. Name "Ruckus" (slug `ruckus`) picked by the agent at the owner's request; no game rules exist yet.
- Requirements updated to template `main` at `9cdee93f39f22949593885562047f2a4de191ccb` (2026-12-24).
- `GAME_RULES.md` filled from the owner's "Indian Poker PRD" (Claude doc, 2026-12-24; copy in `docs/PRD.md`). The PRD's proposed answers to its open questions are used as it says; anything it leaves open is TBD.
- Raise cap (owner's call, 2026-12-24): with Fixed amount the host picks 1 to 50 chips, default 5; the host can also remove the cap with No limit. This adds a ninth lobby setting to the PRD's eight.
- First to act (owner's call, 2026-12-24): a random seat in round 1, then the next seat each round, so the first turn visibly travels round the table on the TV. Skipping players who are out is the agent's reading.
- Raise size (owner's call, 2026-12-24): the raise cap limits each raise, not the total for the betting round; the smallest raise is 1 chip. Measuring a raise on top of the current top bet is the agent's reading.
- Second betting round (owner's call, 2026-12-24): the same player starts as in the first; if they folded, the next seat still in. Also skipping an all-in starter is the agent's reading.
- Long Elimination games (owner's call, 2026-12-24): not a problem, so no round limit and no rising ante. The template's 4-hour limit on every room stays as a technical safeguard (agent).
- Watching (owner's call, 2026-12-24): players who are out of the game do not see cards before the reveal, so they cannot tip anyone off. Giving any other spectator the same TV view, and letting a player who only folded this round keep seeing the others' cards, are the agent's readings.
- Comeback stack of 0 (owner's call, 2026-12-24): a busted player is out and watches until the game ends. Ending early when one player has all the chips is the agent's reading.
- Remaining gaps (owner accepted the agent's suggestions, 2026-12-24): equal chips share the place, also for first, and so do players who bust in the same round; up to 8 spectators with the TV's view; AI agents allowed, labelled, host can switch them off; narration and animated How to Play; works with no internet on the LAN; look from the owner's mockups.
- Chip stacks (owner's request, 2026-12-24): players with more chips get a visibly bigger stack by their name. The shared scale, the pot's stack and the smaller reveal cards that make room are the agent's choices.
- Build approval (owner, 2026-12-24): rules, requirements, overrides and look approved; the headless build starts.

### Made while building (2026-12-24, by the agent)

- A comeback stack is paid at the start of the next round, so nobody gets one after the last round and it cannot change the final ranking.
- Nobody can raise when no other player could answer the raise. Folding is allowed also when checking is free.
- The deal and the opening of the shared cards take 3 seconds each, the reveal 10 seconds. After that the game goes on by itself.
- The 4-hour limit takes effect at the end of a round.
- Seats can be removed only in the lobby. A new TV replaces the connected one. A rematch goes back to the lobby with the same seats and settings.
- Someone who hosts and plays has one credential for both, instead of the template's separate host and player tokens: it is one phone.
- Names have at most 16 characters, so that eight of them fit on the TV.
- Not in this stage: agent login through Cloudflare Access (NFR-MCP-8), problem reports (NFR-REP-1 to 8) and hosting (NFR-ENV-7).

### Requirements tuned to the rules (2026-12-24, by the agent; approved by the owner the same day)

- Latency target relaxed to 500 ms through the profile, because turns take seconds (§3).
- NFR-CAP-5: the host picks 1 to 30 rounds and Elimination has no round limit; the 4-hour limit stays (§3).
- NFR-L10N-3 and NFR-L10N-6 dropped, and the language lock switched off: English only (§6).
- NFR-UX-3: one dark purple theme instead of dark and light, as in the mockups (§6). The smoke test's "check both themes" step does not apply.
- NFR-GAME-1 to 4 added: chips balance, a folded 10 stays secret, turn timeout, pace (§3, §4, §5, §7).

## Bots and TV pairing

- The host can add bots (owner's call, 2026-12-24). This replaces the PRD's "no computer-controlled players" in §2 and §8. The overrides that existed only because there were no bots are gone.
- Bots (agent): one level. A bot gets the same view as a person in its seat, estimates its chance from the cards it cannot see, sometimes bluffs, raises once per betting round but not by a few chips into a big pot, and answers after 1 to 3 seconds. Its moves are in the replay. "Allow AI agents" does not affect bots.
- In Elimination, bots raise and call more with every round up to round 12, and can then answer a raise with another (agent). Without this, games between bots ran for up to 787 rounds. Now with the default raise cap, half of them end within about 18 rounds; with a small fixed raise cap and eight players they still take much longer, because each raise is small.
- The TV shows a QR code and connects when the host scans it with the phone's own camera (owner's call, 2026-12-24). If the phone has no room yet, it offers to create one, and the TV joins it. The six-digit code stays for phones whose camera opens another browser (agent).
- Joining a TV by scanning alone is a requirement for every game with a TV: NFR-UX-13 in the template's baseline, copied here (owner's call, 2026-12-24).
- The QR code holds a random 128-bit name that the server makes for each waiting TV. The TV gets its credential over its own open connection, so the credential is never in the QR code (agent).

## Poker, Ready and moves (2026-12-24)

- Community cards is played like poker (owner's call): a 52-card French deck, flop, turn and river, and a betting round before and after each. Each player keeps one hidden card and plays the best five of six. This replaces the PRD's two shared cards and three-card hands. Classic keeps its 20 cards.
- In Community cards folding an ace costs 10 extra chips, and folding a 10 no longer does (owner's call). The amount and the moment are those of the fold-a-10 rule (agent).
- Agent's readings: antes instead of blinds, the raise caps stay as they are, the round's starter opens every betting round, an ace also counts as 1 in a straight, and all five shared cards are shown at the reveal even when everyone else folded.
- Ready (owner's call): the reveal ends at once when everyone is ready, otherwise after its 10 seconds. The agent decided who counts: people and agents who played the round. Bots never count, and players who are out count only when nobody else is left to wait for. A phone that is off simply lets the timer run.
- Moves are animated (owner's call), on the TV and the phones. The last move of a round is shown for 1.5 seconds before the reveal (agent). With reduced motion only the label appears.
- The lobby's Connect a TV has a camera button (owner's call). The phone reads the picture itself with `jsqr`, because iPhones have no QR reader for web pages; nothing leaves the phone (agent).
- Exported games are version 2. Community cards games from before this change stay in `playtests/` as records but cannot be replayed with the new rules, and a running one returns to the lobby (agent).

## Hands at the reveal and moves chosen ahead (2026-12-24)

- The Community cards reveal names everyone's hand and animates it (owner's call). The agent chose how: names appear from the worst hand to the best, the winner's cards jump up in the groups that make the hand, and from three of a kind up suits rain down, more for better hands. Folded players' hands are named too. When players hold the same kind of hand, the tag also names the card that settles it, for example "8 kicker" (owner's call, 2026-12-25). If everyone else folded, nothing rains.
- Players can choose a move before their turn (owner's call), and a check does not go through if somebody raised. The agent's readings: a call or raise is also dropped when the price has changed, a raise also when it has become bigger than the cap allows, a fold always stands, and a choice ends with the betting round.
- The choice stays on the player's phone until their turn, so no other screen can receive it. A reload or a phone that is off loses it, and the turn timer applies as usual. Agents have no tool for it, because a call to `wait_for_change` already tells them when it is their turn (agent).

## Repository

- Public repository on GitHub with a protected `main` (owner's call, 2026-12-24): changes need a pull request, and the `quality` and `secrets` checks must pass. `secrets` scans every commit with TruffleHog (owner's request); `quality` scans the current files. No approving review is required, because the owner works alone (agent, same as the owner's other games).

## Publishing

- Published at `https://ruckus.aroncreates.com` with a tile on the projects page of `aroncreates.com` (owner's call, 2026-12-24). NFR-ENV-9 (project tile) copied from template `main`.
- Published before two stage 2 parts exist (agent): `/mcp` refuses every call online until the Cloudflare Access login is built (NFR-MCP-8), so agents play only on a development computer, and there are no problem reports yet (NFR-REP-1 to 8). Both stay open requirements.
- The first version is deployed with `npm run deploy` from `main`. Automatic deployment from `main` needs the owner to connect the repository in Cloudflare Workers Builds.

## Inherited from the template (2026-12-03)

Platform defaults carried over from Mystery Stock Market and Time Budget. They hold unless `GAME_RULES.md` or a later decision says otherwise.

- **Runtime:** one Cloudflare Worker. Each room is a SQLite-backed Durable Object (WebSocket Hibernation, alarms) storing a snapshot plus an append-only action log; the snapshot is written after every accepted action.
- **Determinism:** the engine is pure and seeded; a game is its seed + ordered actions. Hosts can export a finished game (`<slug>-game-v1`) for bug reports; only finished games, so nothing hidden leaks.
- **Identity:** player, host, TV and spectator credentials are separate 128-bit tokens; the Worker stores hashes. Kicked in the lobby = removed; kicked mid-game = seat frozen.
- **Retries:** client action `seq` starts from the current timestamp and increments (persisted per room); the server ignores any `seq` ≤ the last applied one for that seat.
- **Timers:** deadlines run from Durable Object alarms; clients show server time with an offset.
- **Cleanup:** idle lobbies close after 30 minutes; finished rooms after 1 hour; every game has a hard time cap.
- **Rate limits:** per IP (or agent account) with exact rolling limits; Cloudflare's built-in Rate Limiting binding is acceptable when a new Durable Object class would block branch previews.
- **Hosting (owner's call, 2026-12-03):** every game is served from its own subdomain of `aroncreates.com`, by default `<slug>.aroncreates.com`, as a Workers custom domain (Wrangler creates the DNS record and certificate). `workers.dev` is off, so the subdomain is the only public URL. The renderer rejects any other domain.
- **Local origin:** empty `PUBLIC_ORIGIN` in `.dev.vars` makes join links and QR codes use the request origin (localhost or LAN IP).
- **TV pairing:** short-lived random 6-digit codes with collision retry; the room code stays in the TV URL so it reconnects after a reload.
- **Language:** the host picks the game language in the lobby; from the countdown until the next lobby every screen uses it, so the whole table reads the same rule wording.
- **Done means played by agents (owner's call, 2026-12-03):** every change is play-tested to the end through `/mcp` by subagents in separate seats (`playtest` skill) and written up in `playtests/`. So the MCP server is built in stage 1 with the engine, before the browser UI; `.mcp.json` registers the local server as `game-local`. Every work session starts with `npm run creds`; agents never enter credentials.
- **MCP (public from stage 2):** `/mcp` on the same Worker with the MCP TypeScript SDK's stateless handler; each tool call opens a short WebSocket to the room so agents get the same validation, limits and projection as people. Cloudflare Access Managed OAuth guards `/mcp` only; `MCP_DEV_LOGIN=1` skips it in local dev and tests. Agent seats are labelled and hosts can turn them off.
- **Health:** `/api/health` answers only when `PUBLIC_ORIGIN` is empty (local dev).
- **Tests:** Vitest for the engine (Node) and the Worker (`@cloudflare/vitest-pool-workers`, workerd); Playwright for one end-to-end game with WebSocket frame scanning.
- **Deploy:** Cloudflare Workers Builds deploys `main`; GitHub Actions runs the `quality` check required to merge.
- **UI:** dark and light themes from `prefers-color-scheme` with a saved override; up/down and state always carry an arrow or text, never colour alone.
- **Requirements from AnalyzeForever (owner's call, 2026-12-24):** automatic handling of user reports (NFR-REP-1 to 8, on by default through `userReports`), quality before load-time and size targets, open tabs after a release (NFR-REL-9), a content security policy (NFR-SEC-8) and no player text as HTML (NFR-SEC-9). Adapted by the agent: the rows keep AnalyzeForever's IDs, so NFR-REL-8 is unused here; mid-game reports may not reveal hidden state; and, unlike AnalyzeForever, reports need no third-party CAPTCHA, because games make no outside requests (NFR-LIC-5); NFR-REP-8 limits cover spam.
- **How to Play (owner's call, 2026-12-03):** new games default to an animated, captioned walkthrough and generated English narration, following the scene-based approach in Mystery Stock Market and Time Budget.
