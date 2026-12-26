# Paircast room infrastructure

From the repository root on Windows, start Docker Desktop and use PowerShell.

```powershell
.\scripts\local-supabase.ps1
node --env-file=.env.local scripts/check-supabase.mjs
supabase.cmd stop
```

The setup script uses Supabase CLI 3 and writes the local keys to the ignored
`.env.local`. Run the smoke test with Node 22.4 or newer. Docker Desktop may
publish ports `55421` and `55422` beyond loopback despite the network setting.
Use a trusted network and stop the stack after tests. Stopping retains its data.

Only the server uses `SUPABASE_SECRET_KEY`. The browser uses the publishable
key and URL. Read the room on the server, return only the caller's view, and
filter each update by room ID and version. Zero matching rows means the client
needs a fresh view. The database increments the version.

Listen for `changed` on `room:<uuid>`. Public events are hints to refetch.
Never trust the event as game state. Fetch a fresh view after subscribing,
after reconnecting, and when the page becomes visible again.

For a dedicated hosted project, apply the migration and set the three
[environment variables](../.env.example) in Vercel with hosted values.
Keep the server key sensitive. Never upload the local Docker credentials.
