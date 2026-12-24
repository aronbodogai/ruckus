# Game rules

<!--
  Highest authority in the repository after the owner's words. Filled from the
  owner's "Indian Poker PRD" of 2026-12-24 (copy in docs/PRD.md). Gaps the PRD left
  were settled with the owner the same day; see DECISIONS.md.
  After editing, run the new-game skill (/new-game).
-->

## 1. Summary

- **Name:** Ruckus (the PRD calls the game Indian Poker)
- **One-line pitch:** A bluffing party game where you see everyone's card except your own, then bet on who holds the best one.
- **Inspired by:** the game from The Genius (credit only, nothing copied)
- **Production domain:** ruckus.aroncreates.com

## 2. Table

- **Players:** min 2, max 8, all in one room
- **Spectators:** eliminated players watch from their seats. Up to 8 others may watch, with the same view as the TV
- **TV board:** yes; one TV per room. The TV shows a QR code, and it connects by itself when the host scans it with the phone's camera (owner, 2026-12-24)
- **Bots:** the host can add and remove bots in the lobby. A bot takes a seat like a player, is named as a bot, and decides only from what a person in that seat would see (owner, 2026-12-24)
- **AI agents (MCP):** allowed in real games, labelled as agents; the host can switch them off

## 3. Flow and timing

- **Rounds:** set by the host, 1 to 30, default 10 (fixed rounds only). Elimination has no round limit and the ante stays the same
- **Timing model:** `turn-based` (one seat at a time)
- **Round length / deadlines:** turn timer of 10 to 60 seconds, default 20
- **Maximum game length:** 4 hours, the template's technical limit; not a game rule
- **Latency sensitivity:** low; turns take seconds. The server owns the timer.
- **Pace goals:** a Classic round with 4 players takes about a minute; opening the lobby to the first deal takes under 2 minutes.

## 4. Rules (authoritative)

### 4.1 Setup

The deck has 20 cards: two each of 1 to 10. It is reshuffled every round.

The host sets these in the lobby, and they lock when the game starts. The host can start with the defaults without opening settings.

| Setting | Options | Default |
| --- | --- | --- |
| Mode | Classic, Community cards | Classic |
| Game end | Fixed rounds, Elimination | Fixed rounds |
| Number of rounds | 1 to 30, fixed rounds only | 10 |
| Starting chips | 10 to 200 | 30 |
| Ante | 1 to 10 chips | 1 |
| Raise cap | Smallest stack, Fixed amount, No limit | Smallest stack |
| Fixed raise cap | 1 to 50 chips, only when the raise cap is Fixed amount | 5 |
| Turn timer | 10 to 60 seconds | 20 |
| Comeback stack | 0 to 30 chips, fixed rounds only | 10 |

"Smallest stack" means the smallest stack among players still in who have chips left. All-in players are ignored, otherwise the cap would be zero. "No limit" removes the cap: a player can raise up to all their chips.

The fold-a-10 penalty is fixed at 10 chips and is not a setting.

### 4.2 A round

**Classic**

1. Everyone pays the ante into the pot.
2. Each player gets one card. They see all the others, not their own.
3. One betting round runs. In round 1 a random seat acts first. Each round after that, the first turn moves to the next seat on the TV, skipping players who are out.
4. All cards flip on the TV at once, including folded ones. The highest card among players still in wins the pot.

**Community cards**

1. Ante, deal and first betting round run as in Classic.
2. Two shared cards flip face up on the TV.
3. A second betting round runs, unless fewer than two players can still bet. The player who started the first betting round starts this one too. If they cannot act, the next seat that can starts.
4. All cards flip. The best three-card hand wins: your card plus the two shared cards.

Hands rank in this order:

1. Run of three, such as 6-7-8. The higher top card wins. A 10 does not wrap round to 1.
2. Pair. The higher pair wins, then the higher third card.
3. High card. Compare the highest card, then the next, then the last.

Three of a kind is impossible, because each number appears only twice.

**Betting**

- On your turn you check, call, raise or fold. You can check only when there is nothing to call.
- If your timer runs out, the server checks for you when it can and folds when it cannot, even if your phone is offline.
- A betting round ends when everyone still in has matched the top bet or is all-in. A raise gives the others another turn.
- A raise adds at least 1 chip on top of the current top bet. The raise cap limits each raise, not a player's total, so players can raise again when their turn comes back.
- If you cannot cover a call or the ante, you go all-in. You can win only the part of the pot you matched, and the rest forms a side pot. With bets of 5, 10 and 10, the main pot is 15 and the side pot is 10.
- If everyone else folds, the last player takes the pot. The cards still flip.

**Folding a 10**

- Folding while holding a 10 costs 10 extra chips, or all you have left if that is less.
- The penalty is charged at the reveal, called out on the TV, and added to the main pot before payout. It is not shown earlier, because it would reveal the card.
- It also applies when the timer folds a 10, and in Community cards mode (the PRD's proposed answers).

### 4.3 Scoring, end and ranking (including ties)

- Ties split the pot. Any odd chip goes to the tied player who acts earliest.
- The total number of chips is the same before and after each payout.
- **Fixed rounds:** the most chips after the last round wins. Busted players get the comeback stack, once per bust. If the host set it to 0, a busted player is out and watches until the game ends; if only one player has chips left, the game ends early.
- **Elimination:** busted players are out and watch. The last player with chips wins.
- The TV shows the final ranking, and the host can start a rematch with the same settings.
- Players who finish with equal chips share the place, also for first. In Elimination, whoever lasted longer ranks higher, and players who bust in the same round share the place.

### 4.4 Randomness

The shuffle each round and the seat that acts first in round 1. Both must come from a seed so games replay exactly.

## 5. Hidden information

| State | Owner sees | Others see | Spectators / TV see | Revealed when |
| --- | --- | --- | --- | --- |
| A player's card | Hidden, shown as a question mark; no value is sent, also after rejoining | Every other player still in the game sees it, also after folding | Hidden, no value is sent. Players who are out of the game and spectators get the same view as the TV | The reveal at the end of the round |
| Shared cards (Community cards) | Hidden | Hidden | Hidden | After the first betting round, on the TV |
| Whether a folded card was a 10 | Hidden | Visible, as they see the card | Hidden | The reveal |
| Chips, pot, bets, folds, turn, timer | Public | Public | Public | Always |

A neighbour who glances at your phone can see their own card. The deal screen reminds players to tilt their phones away.

## 6. Languages and presentation

- **Required languages:** en only (the PRD's proposed answer)
- **Optional languages:** none
- **Same language for the whole table once a game starts?** not needed; English only
- **Generated English narration:** yes
- **Animated How to Play walkthrough:** yes; it shows a Classic round, the hidden own card, folding a 10 and the reveal
- **Must work with no internet on the LAN:** yes
- **Players can report problems, handled automatically up to a proposed fix?** yes (template default, once hosted)
- **Visual mood:** the owner's mockups (`docs/mockups/index.html`): deep purple table, bright yellow for the pot, turn and reveal, huge condensed numbers. Every player's chips are drawn as a stack by their name, so more chips means a visibly bigger stack

## 7. Overrides of the baseline NFR

| NFR ID (or NEW) | Change | Reason |
| --- | --- | --- |
| NEW | Chip totals balance in 1,000 simulated games per mode | PRD success metric |

## 8. Out of scope

Real money or anything that can be cashed out; remote play with built-in video or voice; accounts, lifetime stats and leaderboards.

## 9. Open questions

None.
