# Paircast

> **[Play Paircast](https://games.elliotdrel.com/paircast)** · [Current source](https://github.com/ElliotDrel/Elliots-Games/tree/main/games/paircast) · [Contribute](https://github.com/ElliotDrel/Elliots-Games/blob/main/CONTRIBUTING.md) · [Report a problem](https://github.com/ElliotDrel/Elliots-Games/issues)
>
> Paircast has moved to [Elliot’s Games](https://github.com/ElliotDrel/Elliots-Games). This repository preserves the [last standalone version](https://github.com/ElliotDrel/paircast/tree/10fd13d66e1e0de40673c3afcb4017d6b2f9d8ec). The notes below describe that archived version.

A word game for two teams sitting together. Each operator sees a secret key. Everyone else sees the same words. Both teams pick at once and discover the result together.

## Set up a table

1. [Open Paircast](https://games.elliotdrel.com/paircast). For phones only, enter a nickname and create a room. Pick your role along with everyone else. For a laptop or TV, create a public room screen there, then join from your phone.
2. Tap the QR code to enlarge it, send the invite to your group chat or read out the five-character code.
3. Each team needs one operator and at least one guesser. For four friends with three devices, create a regular room on the middle device and choose **Not enough phones? → Pass this device around**. The two operators join on their own phones. Pass the middle device between the guessers.
4. Adjust the board and timer in the lobby. **Shuffle teams** asks before replacing existing teams. The host can change a pass-around device back to a player by tapping its name.
5. Start the game to show everyone the 20-second walkthrough. The host can start the first round early. Tap **Keep rules open** to keep reading while the game continues.

A public screen stays out of the shuffle and never handles guesses. The shared table can enter both teams’ private guesses, so keep it off the TV.

## Play a round

Each operator thinks of a clue and submits the number of words it connects. Once both operators are ready, say the clues aloud. For example, “night, two” might point to *Moon* and *Owl*. Turn on typed clues if everyone should see them too. Operators stay quiet while the guessers decide.

Each team picks up to its clue count, surest guess first. Tap again to undo. Only the team's guessers and the shared table can see pending picks. Any guesser can submit for the team, even with fewer picks or none. You can reopen a submitted clue or list while you wait for the other team. When both submit, the game moves on. After both lists open, everyone gets ten seconds to see the results before the next round.

- A hazard anywhere cancels that whole list and spends the hazard.
- Otherwise each of your words scores one point. A neutral ends the list. The other team’s word gives them one point and ends your list.
- A shared word scores for whoever reaches it. If both lists reach it, neither scores. Each word scores at most once.
- First to the target wins. Simultaneous finishes go to the higher score. Equal scores draw.

The default grid has five red, five blue, five neutral and one hazard. The host can set each dimension from 3 to 6 and adjust the mix. Each decision gets 60 seconds by default. Change the time or turn the clock off in the lobby. When time runs out, missing or withdrawn clues pass and the current guesses are submitted.

## Coming back

Reopen the room URL in the same browser to restore your seat. The URL only identifies the room. A private browser token identifies your seat. Opening the link on another device joins as a new person. Use a distinct nickname for each device, up to 32 seats.

After 90 seconds without a host check-in, another person can take over from the room menu. Background tabs may be suspended when a phone sleeps. If someone loses a phone, have a replacement join as a watcher. The host can choose **Room menu → Replace a missing player** to keep the board and score. Rooms expire after 24 hours of inactivity and are cleared on a subsequent room creation.

## Development

Use Node.js 24 or 26 and npm. Run `npm ci`. Follow [database setup](supabase/README.md) for a local Docker instance or apply [the migration](supabase/migrations) to a dedicated hosted Supabase project and fill an ignored `.env` from [.env.example](.env.example). Keep the secret key server-only. Start with `npm run dev`.

- `npm run check` runs type checks, lint, unit tests and a production build.
- `npm run test:db` checks the project in `.env` with a disposable row and two live subscribers.
- `npx playwright install chromium` then `npm run test:e2e` runs phone and concurrency tests against a production build. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome, or `BASE_URL` to target an existing deployment. These tests create ordinary expiring rooms.
- Deploy as one Next.js app on Vercel. Set the three environment variables before building.

[Design history](docs/decisions.md) · [Original word library](data/words.en.json) · [Rules and role filtering](lib/game.ts) · [Room API](app/api/room/route.ts)
