// Run with Node 22.4+ using the environment for the intended test instance.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const {
	NEXT_PUBLIC_SUPABASE_URL: url,
	NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: clientKey,
	SUPABASE_SECRET_KEY: serverKey,
} = process.env;
assert(url && clientKey && serverKey, "Missing Supabase configuration");
const id = randomUUID();
const path = url + "/rest/v1/rooms?id=eq." + id;
const topic = "realtime:room:" + id;
const sockets = [];

async function request(method, data, extra = "", key = serverKey) {
	const res = await fetch(path + extra, {
		method,
		headers: {
			apikey: key,
			Prefer: "return=representation",
			"Content-Type": "application/json",
		},
		body: JSON.stringify(data),
		signal: AbortSignal.timeout(8000),
	});
	if (res.status === 204) return [];
	if (key === clientKey && [401, 403].includes(res.status)) return [];
	assert(res.ok, method + " returned HTTP " + res.status);
	return res.json();
}

function subscribe() {
	const endpoint = new URL("/realtime/v1/websocket", url);
	endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
	endpoint.searchParams.set("apikey", clientKey);
	endpoint.searchParams.set("vsn", "1.0.0");
	const socket = new WebSocket(endpoint);
	sockets.push(socket);
	const versions = [];
	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => reject(Error("Join timeout")), 8000);
		socket.onerror = () => reject(Error("Realtime connection failed"));
		socket.onopen = () =>
			socket.send(
				JSON.stringify({
					topic,
					event: "phx_join",
					ref: "1",
					payload: { config: { broadcast: { self: true }, private: false } },
				}),
			);
		socket.onmessage = ({ data }) => {
			const { event, payload } = JSON.parse(data);
			if (event === "phx_reply") {
				clearTimeout(timeout);
				if (payload.status === "ok") resolve(versions);
				else reject(Error("Realtime join rejected"));
			}
			if (event === "broadcast") versions.push(payload);
		};
	});
}

// The database and REST endpoint can be ready before the WebSocket gateway.
async function connect() {
	const deadline = Date.now() + 45000;
	for (;;) {
		try {
			return await subscribe();
		} catch (error) {
			if (Date.now() >= deadline) throw error;
			await new Promise((resolve) => setTimeout(resolve, 1500));
		}
	}
}

let created = false;
try {
	const [row] = await request("POST", {
		id,
		code: "test-" + id,
		state: { private: "server only" },
	});
	created = true;
	assert.equal(row.version, 0);
	assert.deepEqual(await request("GET", undefined, "", clientKey), []);
	assert.deepEqual(await request("PATCH", { state: {} }, "", clientKey), []);
	assert.equal((await request("GET"))[0].state.private, "server only");
	const listeners = await Promise.all([connect(), connect()]);
	// A cold local Realtime instance creates its replication slot on first join.
	await new Promise((resolve) => setTimeout(resolve, 1000));
	const results = await Promise.all(
		[1, 2].map((n) =>
			request("PATCH", { state: { private: n } }, "&version=eq.0"),
		),
	);
	assert.equal(results.flat().length, 1, "Expected a single winning update");
	assert.equal((await request("GET"))[0].version, 1);
	const until = Date.now() + 8000;
	while (listeners.some((events) => !events.length) && Date.now() < until) {
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	for (const [event] of listeners) {
		assert.equal(event?.event, "changed", "Missing update notification");
		const { id: messageId, ...notice } = event.payload;
		if (messageId !== undefined) assert.match(messageId, /^[0-9a-f-]{36}$/i);
		assert.deepEqual(notice, { version: 1 });
	}
	console.log(
		"PASS: private room, concurrent writes, two live version-only notifications",
	);
} finally {
	for (const socket of sockets) socket.close();
	if (created) {
		await request("DELETE");
		assert.deepEqual(await request("GET"), []);
		console.log("Test room removed");
	}
}
