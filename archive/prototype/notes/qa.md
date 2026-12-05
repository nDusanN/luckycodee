# Lucky Kodee QA notes

Scope: review of `index.html` for adding product pickup powers and a deterministic 3×5 tile-matching puzzle after a win. No source changes were made.

## Observed in the current prototype

- The game runs 30-second rounds. Product pickups arrive in waves at randomized positions; products are selected cyclically. A pickup adds one point.
- Clones collect within a 72px radius for 4 seconds and have a 6-second cooldown. Pickups expire 11 seconds after appearing; the current check still accepts a pickup at exactly 11 seconds (`elapsed - bornAt > TOKEN_LIFETIME`).
- The round-end resolver identifies equal scores as a draw. Pickup ownership is assigned to the nearest eligible player or clone; equal distances are sorted in candidate insertion order (Player 1 first).
- **Issue tested:** a Node logic-level check using the current candidate ordering and comparator gave an exactly equidistant pickup to Player 1. This is a reproducible fairness bias, not a browser end-to-end test. Decide and test a deliberate tie-break (e.g. alternate, random, or simultaneous credit) before adding powers.
- There is no power inventory, quiz, sticker award, or post-win puzzle. `SPACE` starts/restarts whenever the phase is not `running`; a new puzzle phase must prevent that handler from accidentally skipping the puzzle.
- All 5 product image sources and all 4 HTML image sources inspected are embedded data URIs. The tool-strip has external links, but they are not required to load the game. This supports local/offline use, but offline behavior has not been browser-tested.

## Proposed acceptance tests (new behavior; not implemented)

1. **Expiry boundaries:** collect a pickup just before its expiry and confirm one award; attempt at and after expiry and confirm the documented boundary consistently. Verify a power cannot be activated after its expiry, and that clone pickup eligibility ends at 4 seconds while its cooldown ends at 6 seconds. Use a controllable clock rather than waiting in real time.
2. **Clone ownership:** let each player's clone collect a product power and confirm the owner—not the opponent—gets the score, power, and any associated sticker. Put the opponent closer to a separate pickup to confirm the documented nearest-collector rule still applies. Cover simultaneous/equal-distance eligibility using the chosen tie-break policy.
3. **Round tie:** end at equal scores; show a draw and never identify a winner. Proposed default: do not show the winner-only puzzle or award a winner-only sticker on a draw; explicitly decide whether a draw earns a separate completion sticker before implementation.
4. **Double answer / spam:** rapidly press/click two answers, hold a key for repeats, and submit again after feedback. Accept at most one answer and award at most one quiz sticker; repeated input must not add score, reactivate a one-use power, or bypass the puzzle. Existing `E`/`ENTER` key repeats are suppressed, but quiz input is new and needs its own one-shot guard.
5. **Guaranteed and optional stickers:** on a unique win, award exactly one victory sticker even if the player skips the quiz or answers incorrectly. A correct quiz may add exactly one optional quiz sticker; incorrect, repeated, or late answers never remove/duplicate the guaranteed sticker.
6. **Puzzle determinism and completion:** after a unique win, render exactly 15 cells in 3 rows × 5 columns with the same predetermined layout on repeated plays. Matching must reach a valid completed state without random shuffling. Since 15 is odd, define the unmatched-cell rule (for example, seven pairs plus one wildcard) and verify every cell is accounted for.
7. **Keyboard accessibility:** complete the puzzle using keyboard only; verify visible focus, logical tab/arrow navigation, Enter/Space activation, announced tile state/result, and no keyboard route that restarts the round or skips the puzzle. Use semantic focusable controls rather than canvas-only tile interaction.
8. **Offline booth run:** disable network and load/reload the local prototype; start and finish a round, show the puzzle, award stickers, and verify embedded product art works without remote requests. External tool links may be unavailable offline but must not block gameplay.