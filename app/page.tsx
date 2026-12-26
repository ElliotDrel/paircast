"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import type { Action, View } from "../lib/types";
import {
  request,
  saveToken,
  tokenFor,
  freshToken,
  unlockAudio,
  phaseFeedback,
} from "../lib/client";
import { Home, Room } from "./Interface";
import { Status } from "./Status";

function previewPick(
  room: View,
  { team, index }: Extract<Action, { type: "pick" }>,
) {
  const picks = [...room.picks[team]];
  const authors = [...room.nominations[team]];
  const at = picks.indexOf(index);
  if (at < 0) {
    picks.push(index);
    authors.push(room.me);
  } else {
    picks.splice(at, 1);
    authors.splice(at, 1);
  }
  return {
    ...room,
    picks: { ...room.picks, [team]: picks },
    nominations: { ...room.nominations, [team]: authors },
  };
}

export default function Page() {
  const [room, setRoom] = useState<View | null>(null);
  const [code, setCode] = useState("");
  const [lastRoom, setLastRoom] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState("");
  const seat = useRef("");
  const joining = useRef<{ code: string; token: string } | null>(null);
  const sending = useRef(false);
  const leaving = useRef(false);
  const current = useRef<View | null>(null);
  const [draft, setDraft] = useState<View | null>(null);
  const lastPick = useRef<Promise<boolean> | null>(null);

  const exit = useCallback(() => {
    const last = current.current?.code;
    lastPick.current = null;
    setDraft(null);
    setBusy(false);
    setLastRoom(last && tokenFor(last) ? last : "");
    seat.current = "";
    current.current = null;
    setRoom(null);
    setCode("");
    setError("");
    setLoading(false);
    window.history.replaceState(null, "", "/");
  }, []);

  const accept = useCallback((next: View) => {
    const prev = current.current;
    if (prev && prev.id === next.id) {
      if (prev.version > next.version) return;
      if (
        prev.version === next.version &&
        prev.canTakeHost === next.canTakeHost
      )
        return;
      if (
        prev.phase !== next.phase &&
        ["intro", "reveal", "over"].includes(next.phase)
      )
        phaseFeedback(next.phase === "intro");
    }
    current.current = next;
    setRoom(next);
    setCode(next.code);
  }, []);

  const enter = async (name: string, invite?: string, display = false) => {
    if (sending.current) return false;
    unlockAudio();
    sending.current = true;
    setBusy(true);
    setError("");
    const target = invite?.trim().toUpperCase() || undefined;
    // A lost response can follow a successful join. Retry as the same seat.
    if (target && joining.current?.code !== target)
      joining.current = {
        code: target,
        token: tokenFor(target) || freshToken(),
      };
    const token = (target && joining.current?.token) || freshToken();
    const result = await request(
      token,
      target,
      name.trim(),
      undefined,
      undefined,
      display,
    );
    sending.current = false;
    setBusy(false);
    if (!result.room) {
      setError(result.error || "Unable to join.");
      return false;
    }
    joining.current = null;
    seat.current = token;
    if (!saveToken(result.room.code, token))
      setError("Keep this tab open. Your browser blocked saving this seat.");
    window.history.replaceState(null, "", "/?room=" + result.room.code);
    accept(result.room);
    setConnected(true);
    return true;
  };

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const invite =
        new URLSearchParams(location.search).get("room")?.toUpperCase() || "";
      const token = invite ? tokenFor(invite) : null;
      if (token) {
        const result = await request(token, invite);
        if (cancelled) return;
        if (result.room) {
          seat.current = token;
          accept(result.room);
        } else {
          if (result.status === 403 || result.status === 404)
            saveToken(invite, null);
          setError(result.error || "Could not restore your seat.");
        }
      }
      if (!cancelled) {
        setCode(invite);
        setLoading(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [accept]);

  const sync = useCallback(
    async (action?: Action, base = current.current) => {
      if (!base || !seat.current || (!action && leaving.current)) return false;
      const token = seat.current;
      const result = await request(token, base.code, undefined, base, action);
      if (token !== seat.current) return false;
      if (result.left || result.status === 403 || result.status === 404) {
        saveToken(base.code, null);
        exit();
        if (result.error) setError(result.error);
        return !!result.left;
      }
      setConnected(result.status < 500);
      if (result.room) accept(result.room);
      if (result.error && (action || result.status < 500))
        setError(result.error);
      return !!result.room && !result.error;
    },
    [accept, exit],
  );

  const shown =
    room?.phase === "picks" &&
    draft?.id === room.id &&
    draft.round === room.round
      ? { ...room, picks: draft.picks, nominations: draft.nominations }
      : room;

  const send = async (action: Action) => {
    // The lobby queues settings itself, so they skip the busy lock and the controls stay live.
    if (action.type === "settings") {
      setError("");
      return sync(action, current.current);
    }
    if (action.type === "pick" && shown?.phase === "picks") {
      if (sending.current) return false;
      unlockAudio();
      setError("");
      setBusy(true);
      setDraft(previewPick(shown, action));
      // Each tap sends the list the player saw. A failed write
      // cancels dependent taps instead of replaying them on a changed list.
      const previous = lastPick.current ?? Promise.resolve(true);
      const token = seat.current;
      const saved = previous.then(
        (ok) => ok && seat.current === token && sync(action, shown),
      );
      lastPick.current = saved;
      try {
        return await saved;
      } finally {
        if (lastPick.current === saved) {
          lastPick.current = null;
          setDraft(null);
          setBusy(false);
        }
      }
    }
    if (sending.current || lastPick.current) return false;
    unlockAudio();
    sending.current = true;
    leaving.current = action.type === "leave";
    setBusy(true);
    setError("");
    try {
      return await sync(action, room);
    } finally {
      leaving.current = false;
      sending.current = false;
      setBusy(false);
    }
  };

  const id = room?.id;
  useEffect(() => {
    if (!id) return;
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
    let active = true,
      fetching = false,
      again = false;
    async function refresh() {
      // A host often opens a group chat or leaves the public screen in
      // another tab. Keep its lease alive while the browser allows timers.
      if (
        !active ||
        (document.hidden && current.current?.me !== current.current?.host)
      )
        return;
      if (fetching) {
        again = true;
        return;
      }
      fetching = true;
      do {
        again = false;
        await sync();
      } while (active && again);
      fetching = false;
    }
    const channel = db
      .channel("room:" + id)
      .on("broadcast", { event: "changed" }, ({ payload }) => {
        if (payload.version > (current.current?.version ?? -1)) void refresh();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh();
      });
    const poll = setInterval(refresh, 15000);
    const down = () => setConnected(false);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", down);
    window.addEventListener("pageshow", refresh);
    return () => {
      active = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", down);
      window.removeEventListener("pageshow", refresh);
      void db.removeChannel(channel);
    };
  }, [id, sync]);

  const deadline = room?.deadline;
  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(
      () => void sync(),
      Math.max(250, deadline - Date.now() + 150),
    );
    return () => clearTimeout(timer);
  }, [deadline, sync]);

  return (
    <>
      {!loading &&
        (shown ? (
          <Room
            view={shown}
            send={send}
            connected={connected}
            busy={busy}
            exit={exit}
          />
        ) : (
          <Home code={code} enter={enter} busy={busy} lastRoom={lastRoom} />
        ))}
      <Status loading={loading} error={error} dismiss={() => setError("")} />
    </>
  );
}
