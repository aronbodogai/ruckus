# Indian Poker PRD

Dec 24, 2026 · copied from the owner's Claude doc. `GAME_RULES.md` wins where the two differ.

## Overview

Indian Poker is a bluffing party game for 2 to 8 players in one room. You see everyone’s card except your own, then bet on who holds the best one. It is based on the game from The Genius and is built from party-game-template. Phones are the private screens and the TV is the table.

## Goals

- Play a full game with 2 to 8 players, using phones and one TV.
- Ship two modes in the first version: Classic and Community cards.
- Let the host start with the defaults, without opening settings.
- Never leak a player’s own card before the reveal.

## Game rules

The deck has 20 cards: two each of 1 to 10. It is reshuffled every round.

### Classic round

1. Everyone pays the ante into the pot.
2. Each player gets one card. They see all the others, not their own.
3. One betting round runs. The first player to act moves one seat each round.
4. All cards flip on the TV. The highest card among players still in wins the pot.

### Community cards round

1. Ante, deal and first betting round run as in Classic.
2. Two shared cards flip face up on the TV.
3. A second betting round runs.
4. All cards flip. The best three-card hand wins: your card plus the two shared cards.

Hands rank in this order:

1. Run of three, such as 6-7-8. The higher top card wins. A 10 does not wrap round to 1.
2. Pair. The higher pair wins, then the higher third card.
3. High card. Compare the highest card, then the next, then the last.

Three of a kind is impossible, because each number appears only twice.

### Betting

- On your turn you check, call, raise or fold. You can check only when there is nothing to call. If your timer runs out, you check when you can and fold when you cannot.
- A betting round ends when everyone still in has matched the top bet or is all-in. A raise gives the others another turn.
- If you cannot cover a call or the ante, you go all-in. You can win only the part of the pot you matched, and the rest forms a side pot.
- If everyone else folds, the last player takes the pot. The cards still flip.
- Ties split the pot. Any odd chip goes to the tied player who acts earliest.

### Folding a 10

Folding while holding a 10 costs 10 extra chips, or all you have left if that is less. The penalty is charged at the reveal and goes into the main pot.

### Ending the game

- **Fixed rounds:** the most chips after the last round wins. Busted players get a small comeback stack.
- **Elimination:** busted players are out and watch. The last player with chips wins.

## Host settings

The host sets these in the lobby, and they lock when the game starts. The fold-a-10 penalty is fixed at 10 chips and is not a setting.

| Setting | Options | Default |
| --- | --- | --- |
| Mode | Classic, Community cards | Classic |
| Game end | Fixed rounds, Elimination | Fixed rounds |
| Number of rounds | 1 to 30, fixed rounds only | 10 |
| Starting chips | 10 to 200 | 30 |
| Ante | 1 to 10 chips | 1 |
| Raise cap | Smallest stack, Fixed amount, No limit | Smallest stack |
| Turn timer | 10 to 60 seconds | 20 |
| Comeback stack | 0 to 30 chips, fixed rounds only | 10 |

“Smallest stack” means the smallest stack among players still in who have chips left. All-in players are ignored, otherwise the cap would be zero.

## Screens

The TV never shows a player’s card before the reveal, because the whole room can see it.

| Screen | Shows | Never shows |
| --- | --- | --- |
| TV | Chip stacks, pot, whose turn, timer, folds, shared cards, reveal, final ranking | Any player’s card before the reveal |
| Player phone | Everyone else’s card, own chips, bet buttons, own card as a question mark | Own card before the reveal |
| Host phone | The player view, plus lobby settings and the start button | Own card before the reveal |

A neighbour who glances at your phone can see their own card. The deal screen should remind players to tilt their phones away.

## User stories

Typecheck and lint must pass for every story. Stories marked UI also need a check in the browser using the dev-browser skill.

### US-001: Configure the game (UI)

As a host, I want to change the settings in the lobby so that the game fits my group.

- [ ] All eight settings appear with their defaults.
- [ ] Rounds and comeback stack are hidden in Elimination.
- [ ] Only the host can edit, and settings lock at the start.
- [ ] Start is disabled below 2 players, and a ninth player cannot join.

### US-002: Deal hidden cards

As a player, I want to see every card but mine so that I can read the table.

- [ ] Each round deals from a freshly shuffled 20-card deck.
- [ ] The data sent to a phone marks that player’s own card as hidden, with no value.
- [ ] The data sent to the TV contains no player card values before the reveal.

### US-003: Bet on my turn (UI)

As a player, I want clear bet buttons so that I can act fast.

- [ ] Only legal actions are enabled, and only on my turn.
- [ ] The raise control stops at the raise cap.
- [ ] The server rejects illegal or out-of-turn actions.

### US-004: Handle all-ins and side pots

As a player who is short on chips, I want to stay in so that I can still win my share.

- [ ] With bets of 5, 10 and 10, the main pot is 15 and the side pot is 10.
- [ ] The all-in player can win only the main pot.
- [ ] The total number of chips is the same before and after each payout.

### US-005: Time out slow players (UI)

As a host, I want a turn timer so that the game keeps moving.

- [ ] The countdown shows on the TV and on the active phone.
- [ ] At zero the server checks for the player if there is nothing to call, and folds them otherwise. This works even if their phone is offline.

### US-006: Reveal and pay out in Classic (UI)

As a group, we want all cards to flip together so that the reveal is the big moment.

- [ ] All cards flip at once on the TV, including folded ones.
- [ ] The highest card still in wins, and ties split the pot.
- [ ] A folded 10 is called out and its penalty is added to the pot before payout.

### US-007: Play with community cards (UI)

As a host, I want a shared-cards mode so that the group gets a trickier game.

- [ ] Two shared cards flip on the TV after the first betting round.
- [ ] A second betting round follows, unless fewer than two players can still bet.
- [ ] Tests cover run, pair, high card, a shared pair and an exact tie.

### US-008: End the game (UI)

As a group, we want a clear winner so that we can start a rematch.

- [ ] Fixed rounds ends after the set number of rounds.
- [ ] Elimination ends when one player has chips.
- [ ] The TV shows the final ranking, and the host can start a rematch with the same settings.

### US-009: Rejoin after a disconnect

As a player, I want my seat back after a dropped connection so that I do not lose my chips.

- [ ] Reopening the page restores the seat, chips and current view.
- [ ] The player’s own card stays hidden after rejoining.

## Functional requirements

- **FR-1:** The game must support 2 to 8 players in one room.
- **FR-2:** The server must own the deck, turn order, timer, bets and payouts.
- **FR-3:** The server must send each client only the cards that client may see.
- **FR-4:** The game must apply the host settings and lock them at the start.
- **FR-5:** The game must run one betting round in Classic and two in Community cards.
- **FR-6:** The server must enforce the ante, the raise cap, all-ins and side pots.
- **FR-7:** When a player’s timer runs out, the server must check if there is nothing to call, and fold otherwise.
- **FR-8:** The server must charge the 10-chip penalty at the reveal to any player who folded a 10.
- **FR-9:** The game must rank hands by the rules of the chosen mode and split ties.
- **FR-10:** The game must end by fixed rounds or elimination, as set by the host.

## Out of scope

- Real money or anything that can be cashed out
- Computer-controlled players
- Remote play with built-in video or voice
- Accounts, lifetime stats and leaderboards

## Technical notes

- Build in a new repo made from party-game-template, one repo per game.
- Reuse the template’s rooms, joining and TV view where they exist. The template was not reviewed for this PRD, so check this first.
- Keep the rules as pure functions, separate from the screens, so that payouts and hand ranking are easy to test.

## Success metrics

- A Classic round with 4 players takes about a minute.
- A group can go from opening the lobby to the first deal in under 2 minutes.
- No client receives a hidden card in the automated tests.
- Chip totals balance in 1,000 simulated games per mode.

## Open questions

The PRD uses the proposed answer until someone changes it.

- [ ] Does the penalty apply when the timer folds a 10? Proposed: yes.
- [ ] Does the penalty apply in Community cards mode? Proposed: yes.
- [ ] Does the penalty go into the pot or leave the game? Proposed: into the pot.
- [ ] Is a 10-chip comeback stack right? Proposed: yes, once per bust.
- [ ] Which languages ship first? Proposed: English only.
