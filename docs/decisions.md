# Paircast · design history

## Purpose

Friends sitting together should be able to play with no physical equipment. Conversation happens around the table. Phones carry private instructions and handle the bookkeeping. A shared display is optional. Aim for a room ready in 30 seconds.

## Options considered

- Playing an existing online game is still the fastest way to play that particular game. Two browser sessions demonstrated the value of a spectator display, quick role selection, restoring a seat, and separating a nomination from a confirmed guess. One alternative put part of the grid off screen on a phone and let any player switch to the private view.
- An early experiment used a random pair, five rounds, and three points for both words. A later proposal added steals and two or three chosen targets. These limited the creativity of the clue giver. The direction changed to open-ended clues with any eligible hit counting.
- An early board proposed two shared words. The default changed to five red, five blue, five neutral, and one hazard. Shared words are optional. Fixed boards, mandatory typed clues, player accounts, chat, and an installed app added friction.
- The original word library started with 1,358 distinct candidates. Review favored short, familiar words that suggest several connections. We removed confusing spoken pairs and tested sample grids. Keep the resulting 1,024 prompts in editable JSON. Avoid repeating words on rematches.
- A local Node experiment used polling and an in-memory room. Cloudflare Durable Objects were also considered. The selected stack is a single Next.js application on Vercel and one Supabase Postgres table with Realtime notifications. Keep the word library in the repo. Keep game state out of shared links.
- Earlier milestones separated core logic, multiplayer, polish, testing and deployment. The delivery target is now one complete playable release on main. No inherited visual theme. Long-term statistics, accounts, custom decks and expansions can wait.

## Release rules

Both operators privately commit a clue and a count, then announce their clues aloud. Both teams build ordered guesses at the same time. Only teammates see pending picks. Every nomination is reversible until one player locks the team's list. Teams may stop early. Resolve both lists together. A hazard anywhere kills that team's entire list. Otherwise score in order until a neutral or opposing word, which ends that list. An opposing word scores for its owner. A shared word picked by both scores for neither. Count each tile at most once. First to reach the target wins, with higher score breaking simultaneous finishes and an equal finish a draw. This simultaneous commitment and shared reveal are the central difference from a sequential guessing game.

## Product and engineering

- Room code, QR, native sharing and copy link. A nickname and browser-local seat credential restore the same view after navigation. Keep host controls independent of role. A shared table device may enter both teams' choices in person when no individual player devices are seated. A spectator only watches.
- One room snapshot with host, roster, options, board, scores, commitments, ordered picks and a short log. Only the server sees the full state. Notify clients by version and refetch a filtered view. Reconnect on visibility changes and reconcile missed events. Protect stale writes, host disconnection and idle expiry after 24 hours.
- Test phone and desktop layouts, accessibility, each control, role privacy, collisions, reconnects, clocks, rematches, and invite flows. Confirm production works outside the host's session. Publish only the game, public documentation, and sanitized tooling. Never commit credentials or session history.

## Release review

- Keep untimed games untimed. The host can substitute a watcher for a missing operator, player or shared table. The board, score, locked clues and pending guesses stay with the room. The outgoing device becomes a watcher. Trust the host to avoid moving someone who has seen the key into a guessing role.
- Preserve the seat across a lost join response. A room link carries the code and the browser holds the credential. A second device can join with a distinct nickname. After 90 seconds without a host check-in a seated participant may take over.
- Use the time remaining according to the server so different phone clocks do not change deadlines. Recheck the phase on every action. When teammates add different words at the same time, preserve both in server commit order if space allows and the original list is still intact. Require an exact list match for undo and lock.
- Fit words to tile width. Five-column boards use up to seven letters and six-column boards use up to six. Narrower grids can use the entire active pool of 556 words.
- Show taps immediately, even on a slow connection. Save them in order and wait for confirmation before enabling Lock. If a save fails, discard dependent edits and show the last confirmed list.

## In-person playtest · 1.1

| What went wrong | Cause and change |
| --- | --- |
| The screen everyone could see became a private key. | The creator automatically got Red's operator seat. A phone host now chooses a seat. **Open a room screen** hosts without a nickname and keeps the public board out of seat selection and shuffling. A pass-around device is a separate option for entering guesses. |
| Players missed their role and the meaning of the number. | Rules were optional and the controls assumed everyone had read them. Every game opens with a 20-second role explanation, a sound cue if enabled and a worked example. The host can start early. Live instructions name the next action. |
| Too many colors competed with the two teams. | Neutral words and other UI elements looked like additional teams. Reserve color for Red and Blue, reinforce them with circles and squares, and use white for neutral tiles and black for hazards. |
| The words were familiar but hard to connect. | Random independent draws ignored relationships. Use [overlapping associations](../data/associations.json) and wildcards from the existing library. If a team lacks a connection, favor a related final word when one fits. This still leaves competing interpretations and occasional difficult hands. |
| People asked what “lock” did and how to change a submission. | Finality was implicit. Submit names the action and shows the count. Edit reopens the clue or list until the other side submits or time runs out. A withdrawn clue never becomes public on timeout. |
| Operators reacted to tentative guesses. | The API treated operators as guessers on their own team. Keep pending picks and authors off both operators' devices even after one team submits. Reveal together, then summarize both scores. |
| Players waited for the host or missed the clock setting. | Timer settings were easy to overlook and only the host could advance the round. Default to 60 seconds per decision with a visible off switch. The results stay up for ten seconds even with the timer off, then any connected device can advance the game automatically. |
| Friends saw a disconnect warning while the host was still present. | Hidden tabs skipped check-ins, and the warning treated silence as proof of disconnection. Keep polling on the host when the browser allows it. Offer takeover in the room menu after 90 seconds. A sleeping phone can still suspend the tab. |

## Independent playthrough · 1.1.1

- A single tap could remove a pass-around device. Only the host can change that role from the roster. Shuffling asks for confirmation when anyone already has a team.
- Slow saves dropped repeated taps. Show changes immediately, save the latest settings in order and wait for confirmation before starting. A failed save restores the last confirmed settings.
- Put the worked example above the countdown on phones. Each person can keep the rules open independently. A larger QR view makes it easier to join from across a room.
- Outline white neutral tiles and size the team markers to fit even when both teams guess the same word on a six-column board.

## Verification

- [Engine tests](../tests/game.test.ts) validate all 45,600 combinations of board mix, timer preset and clue mode. One game per distinct board mix reaches a simultaneous finish. Separate scenarios cover stops, hazards, shared collisions, deadlines and private views.
- [Four-phone play](../e2e/game.spec.ts) runs through a final one-word clue, a win and a rematch. [Shared-table play](../e2e/table.spec.ts) covers typed clues, hiding picks, timed passes and transferring a pending list to another device.
- [Room-screen play](../e2e/display.spec.ts) checks a separate public host, four phones, the sound cue and the automatic walkthrough with decision timers off.
- [Recovery](../e2e/recovery.spec.ts) drops a response after the server saves the seat and tests host takeover with the real 90-second delay. [Concurrent requests](../e2e/server.spec.ts) exercise simultaneous commits, conflicting taps and stale locks.
- Browser tests use separate contexts. The share test captures the URL passed to the browser. Checking the native share sheet, haptics and audio volume still requires real hardware.
