# How to Play scenes and narration

Plan one scene per row. Start with the objective and first player action, demonstrate a worked round, and end with how the winner is decided. Base the captions and sample outcomes on `GAME_RULES.md`.

Store the approved script in the English catalog at `src/shared/i18n/en.json`. Use the same `ex.s1`, `ex.s2`, … keys across languages. When narration is enabled, generate one ElevenLabs MP3 per English caption and check that its spoken wording matches. Bundle the clips with the app, for example at `src/client/narration/en/s1.mp3`. Each clip must be 250 KB or less. Regenerate a clip when its caption changes.

Drive the caption, scene state and clip from the same key. Check play, pause and scene changes with sound on and with captions alone. Playback starts on request and stops when the player closes How to Play. Use the same captions and a static frame when reduced motion is enabled.

## Scene and asset manifest

| Caption key | What the scene shows | English MP3 | Voice and model | Generated on |
| --- | --- | --- | --- | --- |
| `ex.s1` | Goal: see every card but your own, bet on who holds the best one | `src/client/narration/en/s1.mp3` | TBD | Pending |
| `ex.s2` | Your first turn: check, call, raise or fold | `src/client/narration/en/s2.mp3` | TBD | Pending |
| `ex.s3` | Folding a 10: the 10-chip penalty shown at the reveal | `src/client/narration/en/s3.mp3` | TBD | Pending |
| `ex.s4` | The reveal: all cards flip, the highest card still in takes the pot | `src/client/narration/en/s4.mp3` | TBD | Pending |
| `ex.s5` | Community cards mode: five shared cards open bit by bit, and the best five cards win | `src/client/narration/en/s5.mp3` | TBD | Pending |
| `ex.s6` | How the game ends: most chips, or the last player with chips | `src/client/narration/en/s6.mp3` | TBD | Pending |

Record the generator plan, permitted use and required attribution before publishing the clips.
