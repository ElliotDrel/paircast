import type { Action, View } from "./types";

export type Reply = {
  room?: View;
  error?: string;
  left?: boolean;
  status: number;
};
const seatKey = (code: string) => "paircast:seat:" + code;
export function tokenFor(code: string) {
  try {
    return localStorage.getItem(seatKey(code));
  } catch {
    return null;
  }
}
export function saveToken(code: string, token: string | null) {
  try {
    if (token) localStorage.setItem(seatKey(code), token);
    else localStorage.removeItem(seatKey(code));
    return true;
  } catch {
    return false;
  }
}
export function freshToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function request(
  token: string,
  code?: string,
  name?: string,
  room?: View,
  action?: Action,
  display?: boolean,
): Promise<Reply> {
  const expected =
    action?.type === "lock" || action?.type === "pick"
      ? room?.picks[action.team]
      : undefined;
  try {
    const r = await fetch("/api/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        code,
        name,
        version: room?.version,
        expected,
        action,
        display,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const result = await r.json();
    // Project the server's time remaining onto this phone's clock.
    if (result.room?.deadline)
      result.room.deadline = Date.now() + result.room.deadline - result.now;
    return { ...result, status: r.status };
  } catch {
    return {
      status: 503,
      error: "Lost connection. Check your network and try again.",
    };
  }
}

let audio: AudioContext | undefined;
export function unlockAudio() {
  try {
    if (!window.AudioContext || localStorage.getItem("paircast-muted") === "1")
      return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    /* audio is optional */
  }
}
export function phaseFeedback(intro: boolean) {
  try {
    if (localStorage.getItem("paircast-muted") === "1") return;
    navigator.vibrate?.(28);
    if (!audio || audio.state !== "running") return;
    const t = audio.currentTime,
      osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.frequency.setValueAtTime(intro ? 360 : 660, t);
    osc.frequency.exponentialRampToValueAtTime(intro ? 720 : 220, t + 0.1);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  } catch {
    /* silent devices still get a visual reveal */
  }
}
