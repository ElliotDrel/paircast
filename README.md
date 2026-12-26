# Paircast

A word game for two teams sitting together. Each operator sees a secret key. Everyone else sees the same words. Both teams pick at once and discover the result together.

## Set up a table

1. [Open Paircast](https://paircast.vercel.app), enter a nickname and create a room.
2. Share the QR code, send the invite to your group chat or read out the five-character code.
3. Each team needs one operator and at least one guesser. For four friends with three devices, create the room on the middle device and choose **Make this the shared table**. The two operators join on their phones. Pass the middle device between the guessers.
4. Keep the default board or adjust it in the lobby. Press **Start game**.

One person can watch from a laptop or TV by joining and staying under **Watching**. A shared table can enter both lists, so use a watcher for a public display.

## Play a round

Each operator privately thinks of a clue and locks how many words it connects. Once both are ready, say the clues aloud. For example, “night, two” might point to *Moon* and *Owl*. Turn on typed clues if everyone should see them too.

Each team picks up to its clue count, surest guess first. Tap again to undo. Teammates share the list. Any one of them can lock it, even with fewer picks or none. When both teams lock, the lists open together.

- A hazard anywhere cancels that whole list and spends the hazard.
- Otherwise each of your words scores one point. A neutral ends the list. The other team’s word gives them one point and ends your list.
- A shared word scores for whoever reaches it. If both lists reach it, neither scores. Each word scores at most once.
- First to the target wins. Simultaneous finishes go to the higher score. Equal scores draw.

The default grid has five red, five blue, five neutral and one hazard. The host can set each dimension from 3 to 6 and adjust the mix. With the optional clock, missing clues pass and pending guesses lock when time runs out.

## Coming back

Reopen the room URL in the same browser to restore your seat. The URL only identifies the room. A private browser token identifies your seat. Opening the link on another device joins as a new person. Use a distinct nickname for each device, up to 32 seats.

If the host is away for 90 seconds, another person can take over. If someone loses a phone, have a replacement join as a watcher. The host can choose **Room menu → Replace a missing player** to keep the board and score. Rooms expire after 24 hours of inactivity and are cleared on a subsequent room creation.

## Development

Use Node.js 24 or 26 and npm. Run `npm ci`. Follow [database setup](supabase/README.md) for a local Docker instance or apply [the migration](supabase/migrations) to a dedicated hosted Supabase project and fill an ignored `.env` from [.env.example](.env.example). Keep the secret key server-only. Start with `npm run dev`.

- `npm run check` runs type checks, lint, unit tests and a production build.
- `npm run test:db` checks the project in `.env` with a disposable row and two live subscribers.
- `npx playwright install chromium` then `npm run test:e2e` runs phone and concurrency tests against a production build. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome, or `BASE_URL` to target an existing deployment. These tests create ordinary expiring rooms.
- Deploy as one Next.js app on Vercel. Set the three environment variables before building.

[Design history](docs/decisions.md) · [Original word library](data/words.en.json) · [Rules and role filtering](lib/game.ts) · [Room API](app/api/room/route.ts)
