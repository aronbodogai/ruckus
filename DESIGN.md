# Ruckus design system

A late-night card table: deep purple, bright yellow, and numbers big enough to read from the sofa. The reveal turns the whole TV yellow. The owner's mockups are in `docs/mockups/index.html`; where they differ from `GAME_RULES.md`, the rules win (the mockup lobby still allows a fixed raise cap of 1 to 200, default 10; the rule is 1 to 50, default 5).

Fonts: Big Shoulders Display (700, 900) for numbers and winners, Familjen Grotesk (400, 600, 700) for everything else. The game bundles both so it works offline.

## Tokens

Define on `:root`. One theme on every device.

| Role | Value |
| --- | --- |
| Canvas | `#1c1230` |
| Raised, lines | `#3d2b62` |
| Control outline | `#8a76b8` |
| Card back | `#a48be0` |
| Card face | `#fffdf5`, ink `#1c1230` |
| Primary text | `#f6f2ff` |
| Secondary text | `#d6cbee`, `#c4b7e0` on the TV |
| Accent (pot, active turn, main action) | `#ffd23f`, ink `#1c1230` |
| Fold | text `#ffb3a0`, outline `#ff9a80` |
| Reveal canvas (TV) | `#ffd23f`, ink `#1c1230` |

Radii: 10 px controls, 16 px panels, 24 px full sections. Spacing on a 4 px grid.

## Rules

- Yellow marks the pot, the active turn, the main action and the reveal, nothing else.
- At most two font weights per screen; tabular numerals for scores and timers.
- Every player has a chip stack by their name on the TV and on phones, with the exact number beside or below it. The pot has a yellow stack.
- All stacks use one scale, so they can be compared at a glance. A drawn chip is worth the total chips in play divided by 60, rounded up, so a table never shows many more than 60. The scale only changes between rounds. Part of a chip draws as a whole one; zero chips draws nothing. Columns are 10 high.
- French cards show the rank above a drawn suit. Hearts and diamonds are red, and the suit's shape tells them apart without colour.
- A move is a label that rises from the player's card for 1.5 seconds: yellow for a raise or call, white for a check, dark for a fold. Chips fly from the player's stack to the pot; a folded card turns over and leaves towards it.
- State (phase, connection, winner, up/down) always has text or an arrow, not colour alone.
- Touch targets ≥ 44 px; usable at 360 px; TV mode enlarges scores for 3 m reading.
- Respect `prefers-reduced-motion`: the label of a move appears without movement, and no chips or cards fly.
- Favicon: transparent background, legible on light and dark tabs.

## Screens

- **Home:** premise, limits, create or join.
- **Lobby:** room code centred; host reveals invite link + QR, pairs a TV (camera button first), adds bots, changes the settings, starts.
- **How to Play:** open on entering the room and keep reachable in the lobby and during play. Show written rules and, when enabled, captioned scenes that animate a worked round. See `NARRATION.md` for the scene plan and audio.
- **Phone, your turn:** everyone else's cards, own card as a dashed question mark, pot, own chips, amount to call, raise stepper up to the cap, fold, and check or call.
- **Phone, waiting:** the same cards and whose turn it is. While your turn is still to come, the buttons are outlined and choose a move ahead; the chosen one turns yellow. Otherwise they are disabled, with the reminder to tilt the phone away. Community cards mode adds the five shared cards.
- **TV, betting:** pot, whose turn, timer, and every seat in table order with a face-down card, chips and last action. Community cards mode adds the shared cards.
- **TV, reveal:** all cards flip at once; winner, folded cards and any penalty for a folded 10 or ace are called out, with how many are ready. In Community cards every seat has a tag with its hand (outlined if folded) and, among equal kinds, the card that settles it, the winner's cards are lifted and outlined, and suits rain for three of a kind or better.
- **Phone, reveal:** the result and a Ready button.
- **Results:** ranking, tie-breaks explained, export for the host.
- **TV (`/tv`):** a large QR code that the host's phone scans, with the code form beside it, then the public board.
