# How Lucky Kodee was built with JetBrains Air

Everything in this repository was built in **JetBrains Air** (WebStorm 2026.3), with several agents
running side by side: **Codex** (via ACP), **Junie** and **Claude Code**. We reviewed every result,
kept what worked, and threw the rest away. The Air session logs we submitted are listed at the end.

## Timeline (5 Dec 2026)

| Time | Agents | What they did | What we decided |
|---|---|---|---|
| 12:42 | Codex | Brainstormed booth game ideas from the BoothBait brief and scored them 1–10 with us. Then it started and coordinated Junie sessions in Air. | We rejected most ideas as "boring, too AI, not playable" and pushed for a stronger hook. |
| 14:33–14:42 | Junie ×3 | Built *Taster na taster*, a 2-player arcade game in one file, plus an **independent verification** session that checked the build, tests and controls. | We kept it. It became the baseline (commit `718ed6a`). |
| 15:20–15:25 | Junie ×3 in parallel | Built a "Kodee, who am I?" tilt prototype split across agents with a shared contract: Node server + tests, TV screen with voice, phone UI. | We dropped it: weaker from 10 m than the duel. |
| 16:15–17:09 | Junie ×7, by role | A *Patch Court* basketball prototype, then a role team: audience, business, brand, game design, a rule-choice prototype, and **QA + demo rehearsal**. | We used their findings (short rounds, phones as controllers, a reason to come back). We did not use the prototype. |
| 17:39–17:40 | Junie ×6 in parallel | Lucky Kodee team: **movement powers per product**, home screen CSS, tile puzzle, quiz questions, product facts, **QA review**. | Powers became the core mechanic. We replaced the tile puzzle with a slot machine. |
| 18:16 → | Claude Code | Rebuilt everything into the current architecture: phones as controllers over WebSocket, real 5×3 slot, double-or-nothing, tests driven through Chrome DevTools Protocol. | We steered it hard on many points: slot "like a real slot", fewer things on the field, only stickers from the real table. |
| 20:28 → | Claude Code | Single player against the computer, end-of-game rules. | We limited the computer to 12–19 points ("it must not be too strong"). No "play again" button, so the line keeps moving. |
| 6 Dec | Claude Code ×3 | Telephones on any network (tunnel) and adding new stickers from admin. A bigger quiz pool. A **review of the whole game against the judging criteria**, which led to: idle timeouts, names for keyboard games, a booth staff panel, offline fonts. | We merged only what the review justified. |

## Agents checking each other

- **Junie QA found a real bug in the prototype.** When both players were exactly as close to a sticker,
  player 1 always got it (`archive/prototype/notes/qa.md`). The current duel breaks ties at random:
  `js/duel.js:168`.
- **Two agents built the same feature, and we compared them.** Junie's `archive/prototype/powers.js`
  (3 powers, speed and serpentine) against Claude's `js/powers.js` (8 distinct movements, one per
  product, each animated on the lobby cards). We kept Claude's version and Junie's naming idea
  (one power per product).
- **A review session against the brief** (Claude) read the earlier Codex, Junie and Claude sessions,
  scored the game against each criterion, and fixed the top problems with tests: a winner who walks
  away no longer blocks the booth.

## What Air gave us

- **One place for all agents.** Codex, Junie and Claude ran on the same project. Each session's log was in
  Agent Sessions, so we could see who changed what.
- **Parallel work with clear boundaries.** Each Junie task said which single file it may write
  ("Write powers.js only", "Write notes/qa.md only. Do not edit source"), so parallel agents never
  collided.
- **Review before merge.** Every agent result was opened, run and judged in the IDE before anything
  was committed. Most of it was thrown away; that is the point.

## Submitted session logs

1. **Codex**: brainstorming and orchestrating Junie (project `ovo-x20`)
2. **Junie**: *Implement Temporary Product-Based Movement Powers* (part of the 6-agent parallel team)
3. **Junie**: *QA Review for Pickup Powers and Post-Win Puzzle* (found the tie bug)
4. **Claude Code**: rebuild into the current game: phones, slot, duel (project `lucky-kodee`)
5. **Claude Code**: review against the judging criteria, then idle timeouts, names and staff panel (project `lucky-kodee`)
