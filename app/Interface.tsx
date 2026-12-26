"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ButtonHTMLAttributes, CSSProperties, FormEvent, ReactNode } from "react";
import QRCode from "react-qr-code";
import { teams } from "../lib/types";
import type { Controls, Kind, Options, Role, Seat, Team, Tile, View } from "../lib/types";

const teamName: Record<Team, string> = { red: "Red", blue: "Blue" };
const kindName: Record<Kind, string> = {
  red: "Red word",
  blue: "Blue word",
  neutral: "Neutral",
  hazard: "Hazard",
  shared: "Shared word",
};
const other = (team: Team): Team => (team === "red" ? "blue" : "red");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* ---------- browser storage ---------- */

const storageEvent = "paircast-storage";

function subscribeStorage(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(storageEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(storageEvent, notify);
  };
}

function readStorage(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked; the preference just won't persist.
  }
  window.dispatchEvent(new Event(storageEvent));
}

function useStored(key: string) {
  return useSyncExternalStore(subscribeStorage, () => readStorage(key), () => "");
}

/* ---------- primitives ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: "main" | "plain" | "quiet" | "danger";
  off?: boolean;
};

// aria-disabled instead of disabled, so keyboard focus survives a pending request.
function Btn({ look = "plain", off = false, className = "", onClick, type = "button", ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      type={type}
      className={`btn btn-${look} ${className}`}
      aria-disabled={off || undefined}
      onClick={(event) => {
        if (off) event.preventDefault();
        else onClick?.(event);
      }}
    />
  );
}

const iconPaths = {
  rules: "M9 9a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.2-1.6 2.5M12 17.6v.2",
  sound: "M4 9.5v5h3.5L12 18V6L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  muted: "M4 9.500v5h3.500L12 18V6L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
};

function Icon({ name }: { name: keyof typeof iconPaths }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={iconPaths[name]} />
    </svg>
  );
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 48 32" aria-hidden="true">
      <path className="mark-red" d="M3 23C12 23 13 8 24 8s12 15 21 15" />
      <path className="mark-blue" d="M3 9c9 0 10 15 21 15" />
      <path className="mark-blue" d="M24 24C35 24 36 9 45 9" />
    </svg>
  );
}

// Shape as well as color, so the key never depends on color vision.
function Glyph({ kind }: { kind: Kind }) {
  return (
    <svg className="glyph" viewBox="0 0 12 12" aria-hidden="true">
      {kind === "red" && <circle cx="6" cy="6" r="4.500" fill="currentColor" />}
      {kind === "blue" && <rect x="1.800" y="1.800" width="8.400" height="8.400" fill="currentColor" />}
      {kind === "neutral" && <path d="M2 6h8" />}
      {kind === "hazard" && <path d="M2 2l8 8M10 2l-8 8" />}
      {kind === "shared" && (
        <>
          <circle cx="6" cy="6" r="4.300" fill="none" stroke="currentColor" strokeWidth="1.400" />
          <path d="M6 1.700a4.300 4.300 0 0 1 0 8.600z" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
    }
    return () => {
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onClose={close}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2>{title}</h2>
          <Btn look="quiet" className="btn-icon" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </Btn>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  off?: boolean;
  // Id of the visible note that explains why a button is blocked.
  why?: string;
  set: (value: number) => void;
}) {
  const { label, value, min, max, off = false, why, set } = props;
  return (
    <div className="stepper" role="group" aria-label={label}>
      <Btn
        aria-label={`${label}: decrease`}
        aria-describedby={why && value <= min ? why : undefined}
        off={off || value <= min}
        onClick={() => set(value - 1)}
      >
        −
      </Btn>
      <output aria-live="polite">{value}</output>
      <Btn
        aria-label={`${label}: increase`}
        aria-describedby={why && value >= max ? why : undefined}
        off={off || value >= max}
        onClick={() => set(value + 1)}
      >
        +
      </Btn>
    </div>
  );
}

/* ---------- board ---------- */

function Cord({ team, picks, rows, cols }: { team: Team; picks: number[]; rows: number; cols: number }) {
  // Red hangs from each tile's top-left badge, blue from the top-right one.
  const points = picks.map((index) => ({
    x: (index % cols) + (team === "blue" ? 1 : 0),
    y: Math.floor(index / cols),
  }));
  return (
    <svg className={`cord cord-${team}`} viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="none" aria-hidden="true">
      {points.slice(1).map((to, i) => {
        const from = points[i];
        const bendX = (from.x + to.x) / 2 + (to.y - from.y) * 0.08;
        const bendY = (from.y + to.y) / 2 + (from.y === to.y ? 0.16 : 0.08);
        const d = `M${from.x} ${from.y}Q${bendX} ${bendY} ${to.x} ${to.y}`;
        return (
          <g key={`${picks[i]}-${picks[i + 1]}`} style={{ "--step": i + 1 } as CSSProperties}>
            <path className="cord-core" d={d} />
            <path className="cord-twist" d={d} />
          </g>
        );
      })}
    </svg>
  );
}

const noPicks: Record<Team, number[]> = { red: [], blue: [] };

function Board(props: {
  board: Tile[];
  rows: number;
  cols: number;
  picks?: Record<Team, number[]>;
  pick?: (index: number) => void;
  full?: boolean;
  staged?: boolean;
}) {
  const { board, rows, cols, picks = noPicks, pick, full = false, staged = false } = props;
  return (
    <div
      className={`board ${staged ? "board-staged" : ""}`}
      role="group"
      aria-label="Word board"
      style={{ "--rows": rows, "--cols": cols } as CSSProperties}
    >
      {board.map((tile, index) => {
        const chosenBy = teams.filter((team) => picks[team].includes(index));
        const tone =
          tile.claimed === "red" || tile.claimed === "blue"
            ? tile.claimed
            : (tile.kind ?? (tile.claimed ? "neutral" : "plain"));
        const className = [
          "tile",
          `tile-${tone}`,
          tile.claimed ? "tile-claimed" : "",
          chosenBy.length === 1 ? `tile-by-${chosenBy[0]}` : "",
          chosenBy.length === 2 ? "tile-by-both" : "",
        ].join(" ");
        const content = (
          <>
            <span className="word">{tile.word}</span>
            {tile.kind && <Glyph kind={tile.kind} />}
            {tile.kind && <span className="sr">, {kindName[tile.kind]}</span>}
            {tile.claimed && <span className="sr">, already played</span>}
            {chosenBy.map((team) => {
              const place = picks[team].indexOf(index);
              return (
                <span key={team} className={`badge badge-${team}`} style={{ "--step": place } as CSSProperties}>
                  <span className="sr">, {teamName[team]} pick </span>
                  {place + 1}
                </span>
              );
            })}
          </>
        );
        const style = { "--len": Math.max(tile.word.length, 4) } as CSSProperties;
        return pick && !tile.claimed ? (
          <button
            key={index}
            type="button"
            className={className}
            style={style}
            aria-pressed={chosenBy.length > 0}
            aria-disabled={(full && !chosenBy.length) || undefined}
            onClick={() => {
              if (!full || chosenBy.length) pick(index);
            }}
          >
            {content}
          </button>
        ) : (
          <div key={index} className={className} style={style}>
            {content}
          </div>
        );
      })}
      {teams.map((team) => (
        <Cord key={team} team={team} picks={picks[team]} rows={rows} cols={cols} />
      ))}
    </div>
  );
}

/* ---------- rules ---------- */

function Rules() {
  return (
    <div className="prose">
      <p>
        Split into Red and Blue. Each team has one operator, who can see which words belong to whom. Everyone else
        guesses.
      </p>
      <ol>
        <li>
          <strong>Clue.</strong> Both operators secretly settle on a clue and how many words it links, then say it out
          loud once both are locked.
        </li>
        <li>
          <strong>Pick.</strong> Both teams tap words at the same time, up to the number in their clue. You can stop
          early. Put your surest word first, and tap a word again to take it back. One teammate locks the list for
          everyone.
        </li>
        <li>
          <strong>Reveal.</strong> Both lists are opened together and scored in order.
        </li>
      </ol>
      <h3>What each word does</h3>
      <ul className="key-list">
        <li>
          <Glyph kind="red" /> <Glyph kind="blue" /> Your own words score a point. The other team’s word scores for them and
          ends your list.
        </li>
        <li>
          <Glyph kind="neutral" /> A neutral word ends your list.
        </li>
        <li>
          <Glyph kind="hazard" /> A hazard anywhere in your list cancels the whole list, even the words before it.
        </li>
        <li>
          <Glyph kind="shared" /> A shared word scores for either team, but for nobody if both pick it.
        </li>
      </ul>
      <p>
        The first team to reach the target wins. If both get there in the same round, the higher score wins, and equal
        scores are a draw.
      </p>
    </div>
  );
}

/* ---------- home ---------- */

const demoBoard: Tile[] = ["Moon", "Toast", "Piano", "Egg", "Owl", "Cactus", "Ladder", "River", "Pillow"].map((word) => ({
  word,
}));
const demoPicks: Record<Team, number[]> = { red: [0, 4, 8], blue: [1, 3] };

export function Home({
  code,
  enter,
  busy,
  lastRoom,
}: {
  code: string;
  enter: (name: string, code?: string) => Promise<boolean>;
  busy: boolean;
  lastRoom?: string;
}) {
  const savedName = useStored("paircast-name");
  const [typedName, setTypedName] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const [missingName, setMissingName] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const name = typedName ?? savedName;
  const room = cleanCode(typedCode ?? code);
  const joining = room.length > 0;
  const ready = !joining || room.length === 5;
  const previous = cleanCode(lastRoom ?? "");

  function go(event: FormEvent) {
    event.preventDefault();
    if (busy || !ready) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setMissingName(true);
      nameInput.current?.focus();
      return;
    }
    writeStorage("paircast-name", trimmed);
    void enter(trimmed, joining ? room : undefined);
  }

  return (
    <main className={`home ${code ? "home-invited" : ""}`}>
      <div className="home-intro">
        <h1>Paircast</h1>
        <p>A word game for two teams in one room. Everyone clues at once, guesses at once and finds out at once.</p>
        {previous && !code && (
          <a className="btn btn-main home-return" href={`/?room=${previous}`}>
            Return to room {previous}
          </a>
        )}
      </div>

      <figure className="home-demo">
        <div aria-hidden="true">
          <Board board={demoBoard} rows={3} cols={3} picks={demoPicks} staged />
        </div>
        <figcaption>
          <span className="say say-red">Red says “night, three”</span>
          <span className="say say-blue">Blue says “breakfast, two”</span>
        </figcaption>
      </figure>

      <form className="home-form" onSubmit={go} noValidate>
        <label className="field">
          <span>Your nickname</span>
          <input
            ref={nameInput}
            value={name}
            onChange={(event) => {
              setTypedName(event.target.value);
              setMissingName(false);
            }}
            maxLength={16}
            autoComplete="nickname"
            enterKeyHint="go"
            aria-invalid={missingName || undefined}
            aria-describedby={missingName ? "name-help" : undefined}
          />
        </label>
        {missingName && (
          <p id="name-help" className="field-error" role="alert">
            Enter a nickname so your friends know who you are.
          </p>
        )}
        <label className="field">
          <span>Room code, if you have one</span>
          <input
            className="code-input"
            value={room}
            onChange={(event) => setTypedCode(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
        </label>
        <Btn type="submit" look="main" off={busy || !ready}>
          {busy ? "Opening the room…" : joining ? "Join room" : "Create a room"}
        </Btn>
        <Btn look="quiet" onClick={() => setRules(true)}>
          How to play
        </Btn>
      </form>

      {rules && (
        <Modal title="How to play" close={() => setRules(false)}>
          <Rules />
        </Modal>
      )}
    </main>
  );
}

function cleanCode(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 5);
}

/* ---------- invite ---------- */

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API is missing on plain http, so fall back to a selection copy.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    // A modal makes the rest of the page inert, so the field must live inside it.
    (document.querySelector("dialog[open]") ?? document.body).append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

function Invite({ code }: { code: string }) {
  const [note, setNote] = useState("");
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = `${origin}/?room=${code}`;

  async function copy() {
    setNote((await copyText(url)) ? "Link copied" : "Copying is blocked here. Select the link below instead.");
  }

  async function share() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: "Paircast", text: `Join my Paircast room: ${code}`, url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy();
    }
  }

  return (
    <div className="invite">
      <div className="invite-qr">
        <QRCode value={url} size={256} bgColor="#ffffff" fgColor="#21123f" title={`QR code to join room ${code}`} />
      </div>
      <div className="invite-text">
        <p>Scan or enter this code</p>
        <p className="invite-code" aria-label={`Room code ${code.split("").join(" ")}`}>
          {code}
        </p>
        <div className="row">
          <Btn onClick={share}>Share invite</Btn>
          <Btn onClick={copy}>Copy link</Btn>
        </div>
      </div>
      <p className="invite-note">
        <span role="status">{note}</span>
        <span className="invite-url">{url}</span>
      </p>
    </div>
  );
}

/* ---------- lobby ---------- */

function PersonTags({ seat, view }: { seat: Seat; view: View }) {
  return (
    <>
      {seat.id === view.me && <span className="tag">You</span>}
      {seat.id === view.host && <span className="tag">Host</span>}
    </>
  );
}

function Lobby({ view, send, busy }: Pick<Controls, "view" | "send" | "busy">) {
  const [editing, setEditing] = useState<string | null>(null);
  const isHost = view.me === view.host;
  const me = view.seats.find((seat) => seat.id === view.me);
  const host = view.seats.find((seat) => seat.id === view.host);
  const edited = view.seats.find((seat) => seat.id === editing);
  const watchers = view.seats.filter((seat) => seat.role === "spectator" || seat.role === "table" || !seat.team);
  const table = view.seats.find((seat) => seat.role === "table");
  // A seat is taken when someone other than the person being seated holds it.
  const takenBy = (role: Role, team: Team | null, who: string) =>
    view.seats.some((seat) => seat.id !== who && seat.role === role && (role === "table" || seat.team === team));

  const sit = (id: string, role: Role, team: Team | null) => send({ type: "seat", id, role, team });

  const person = (seat: Seat) => {
    const inside = (
      <>
        <span className="person-name">{seat.name}</span>
        <PersonTags seat={seat} view={view} />
        {seat.role === "table" && <span className="tag">Shared table</span>}
      </>
    );
    return (
      <li key={seat.id}>
        {isHost ? (
          <button type="button" className="person" onClick={() => setEditing(seat.id)} aria-label={`Change ${seat.name}’s seat`}>
            {inside}
            <span className="person-edit" aria-hidden="true">
              Change
            </span>
          </button>
        ) : (
          <span className="person">{inside}</span>
        )}
      </li>
    );
  };

  return (
    <>
      <main className="lobby">
        <section className="lobby-invite" aria-label="Invite friends">
          <Invite code={view.code} />
        </section>

        <section className="lobby-seats" aria-labelledby="seats-title">
          <div className="section-head">
            <h1 id="seats-title">Pick your side</h1>
            {isHost && (
              <Btn off={busy} onClick={() => send({ type: "randomize" })}>
                Shuffle
              </Btn>
            )}
          </div>
          {isHost && <p className="hint">Shuffle also seats watchers, but keeps the shared table.</p>}
          <div className="sides">
            {teams.map((team) => {
              const operators = view.seats.filter((seat) => seat.team === team && seat.role === "operator");
              const players = view.seats.filter((seat) => seat.team === team && seat.role === "player");
              const mine = me?.team === team ? me.role : null;
              return (
                <div key={team} className={`side side-${team}`}>
                  <h2>{teamName[team]}</h2>
                  <h3>Operator, gives the clues</h3>
                  <ul>{operators.map(person)}</ul>
                  {!(me?.team === team && me.role === "operator") && (
                    <Btn
                      className="btn-seat"
                      off={busy || operators.length > 0}
                      onClick={() => sit(view.me, "operator", team)}
                    >
                      {operators.length > 0 ? `${teamName[team]} operator seat taken` : `Be ${teamName[team]}’s operator`}
                    </Btn>
                  )}
                  <h3>Players, guess the words</h3>
                  <ul>{players.map(person)}</ul>
                  {mine !== "player" && (
                    <Btn className="btn-seat" off={busy} onClick={() => sit(view.me, "player", team)}>
                      Play for {teamName[team]}
                    </Btn>
                  )}
                </div>
              );
            })}
          </div>
          <div className="watchers">
            <h2>Watching</h2>
            {watchers.length > 0 ? <ul>{watchers.map(person)}</ul> : <p>Nobody is watching.</p>}
            <div className="row">
              {me?.role !== "spectator" && (
                <Btn off={busy} onClick={() => sit(view.me, "spectator", null)}>
                  Just watch
                </Btn>
              )}
              {isHost && me?.role !== "table" && (
                <Btn off={busy || Boolean(table)} onClick={() => sit(view.me, "table", null)}>
                  {table ? "Shared table taken" : "Make this the shared table"}
                </Btn>
              )}
            </div>
            {isHost && (
              <p className="hint">
                A shared table is one device in the middle where both teams enter their picks. Only the operators need
                their own phones.
              </p>
            )}
          </div>
        </section>

        <Settings
          options={view.options}
          editable={isHost}
          busy={busy}
          save={(options) => send({ type: "settings", options })}
        />
      </main>

      <div className="lobby-dock">
        <p role="status">
          {view.canStart
            ? isHost
              ? "Everyone is set."
              : `Ready. Waiting for ${host?.name ?? "the host"} to start.`
            : view.reason}
        </p>
        {isHost && (
          <Btn look="main" off={busy || !view.canStart} onClick={() => send({ type: "start" })}>
            Start game
          </Btn>
        )}
      </div>

      {edited && isHost && (
        <Modal title={edited.name} close={() => setEditing(null)}>
          <div className="choice-list">
            {seatChoices
              .map((choice) => {
                const current = edited.role === choice.role && edited.team === choice.team;
                const taken =
                  (choice.role === "operator" || choice.role === "table") && takenBy(choice.role, choice.team, edited.id);
                return (
                  <Btn
                    key={choice.label}
                    className={choice.team ? `choice choice-${choice.team}` : "choice"}
                    aria-pressed={current}
                    off={busy || taken}
                    onClick={() => {
                      setEditing(null);
                      if (!current) void sit(edited.id, choice.role, choice.team);
                    }}
                  >
                    {taken ? `${choice.label} (taken)` : choice.label}
                  </Btn>
                );
              })}
            {edited.id !== view.host && (
              <Btn
                look="danger"
                off={busy}
                onClick={() => {
                  setEditing(null);
                  void send({ type: "remove", id: edited.id });
                }}
              >
                Remove from room
              </Btn>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

const seatChoices: { label: string; role: Role; team: Team | null }[] = [
  { label: "Red operator", role: "operator", team: "red" },
  { label: "Blue operator", role: "operator", team: "blue" },
  { label: "Red player", role: "player", team: "red" },
  { label: "Blue player", role: "player", team: "blue" },
  { label: "Watching", role: "spectator", team: null },
  { label: "Shared table", role: "table", team: null },
];

const timerChoices = [0, 15, 30, 45, 60, 90, 120, 180, 300, 600];

function timerLabel(seconds: number) {
  if (seconds === 0) return "No timer";
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest} s` : plural(minutes, "minute");
}

const maxTargets = (o: Options) => Math.floor((o.rows * o.cols - o.shared - o.hazards) / 2);

function Settings(props: {
  options: Options;
  editable: boolean;
  busy: boolean;
  save: (options: Options) => Promise<boolean>;
}) {
  const { options, editable, busy, save } = props;
  const neutral = options.rows * options.cols - options.targets * 2 - options.shared - options.hazards;
  const mix: [Kind, number][] = [
    ["red", options.targets],
    ["blue", options.targets],
    ["shared", options.shared],
    ["neutral", neutral],
    ["hazard", options.hazards],
  ];

  // Shrinking the board trims the word count to fit, rather than blocking the change.
  // The note appears only once the trimmed settings are saved, and clears on the next manual change.
  const [trimmed, setTrimmed] = useState<{ from: number; to: number } | null>(null);
  const change = (next: Options) => {
    const targets = Math.min(next.targets, maxTargets(next));
    setTrimmed(null);
    void save({ ...next, targets }).then((saved) => {
      if (saved && targets < next.targets) setTrimmed({ from: next.targets, to: targets });
    });
  };
  const roomFor = (next: Options) => maxTargets(next) >= 2;

  const steps: { key: "rows" | "cols" | "targets" | "shared" | "hazards"; label: string; min: number; max: number }[] = [
    { key: "rows", label: "Rows", min: 3, max: 6 },
    { key: "cols", label: "Columns", min: 3, max: 6 },
    { key: "targets", label: "Words per team", min: 2, max: maxTargets(options) },
    { key: "shared", label: "Shared words", min: 0, max: 4 },
    { key: "hazards", label: "Hazards", min: 0, max: 3 },
  ];

  return (
    <section className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title">Game settings</h2>
      <div className="mix" aria-hidden="true" style={{ "--cols": options.cols } as CSSProperties}>
        {mix.flatMap(([kind, count]) =>
          Array.from({ length: Math.max(0, count) }, (_, i) => <span key={`${kind}${i}`} className={`mix-${kind}`} />),
        )}
      </div>
      <p className="mix-text">
        {options.targets} red, {options.targets} blue
        {options.shared > 0 && `, ${options.shared} shared`}, {neutral} neutral, {plural(options.hazards, "hazard")}
      </p>
      <div role="status">
        {editable && trimmed && (
          <p className="why">
            Words per team dropped from {trimmed.from} to {trimmed.to} to fit the board.
          </p>
        )}
      </div>

      {steps.map(({ key, label, min, max }) => {
        const value = options[key];
        // Only limits caused by a lack of room need a reason; 3 and 6 are plain bounds.
        // Only suggest growing the board while it can still grow (6×6 is the largest).
        const canGrow = options.rows < 6 || options.cols < 6;
        let why = "";
        if (key === "targets") {
          if (value >= max) why = "That’s the most words per team this board can fit.";
        } else if (key === "rows" || key === "cols") {
          if (value > min && !roomFor({ ...options, [key]: value - 1 })) why = "No room to shrink. Remove shared words or hazards first.";
        } else if (value < max && !roomFor({ ...options, [key]: value + 1 })) {
          why = canGrow ? "No room for more. Add rows or columns first." : "No room for more.";
        }
        const whyId = `why-${key}`;
        return (
          <div className="setting" key={key}>
            <span>{label}</span>
            {editable ? (
              <Stepper
                label={label}
                value={value}
                min={why && (key === "rows" || key === "cols") ? value : min}
                max={why && (key === "shared" || key === "hazards") ? value : max}
                off={busy}
                why={why ? whyId : undefined}
                set={(next) => change({ ...options, [key]: next })}
              />
            ) : (
              <strong>{value}</strong>
            )}
            {editable && why && (
              <p id={whyId} className="why">
                {why}
              </p>
            )}
          </div>
        );
      })}
      <label className="setting">
        <span>Time for each step</span>
        {editable ? (
          <select value={options.seconds} disabled={busy} onChange={(event) => change({ ...options, seconds: Number(event.target.value) })}>
            {[...new Set([...timerChoices, options.seconds])]
              .sort((a, b) => a - b)
              .map((seconds) => (
                <option key={seconds} value={seconds}>
                  {timerLabel(seconds)}
                </option>
              ))}
          </select>
        ) : (
          <strong>{timerLabel(options.seconds)}</strong>
        )}
      </label>
      <label className="setting">
        <span>
          Type clues too
          <small>Shows each clue on every screen</small>
        </span>
        {editable ? (
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={options.typed}
            disabled={busy}
            onChange={(event) => change({ ...options, typed: event.target.checked })}
          />
        ) : (
          <strong>{options.typed ? "On" : "Off"}</strong>
        )}
      </label>
    </section>
  );
}

/* ---------- game ---------- */

function Timer({ deadline, seconds }: { deadline: number; seconds: number }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const first = setTimeout(update, 0);
    const every = setInterval(update, 250);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);

  if (!now) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const share = seconds > 0 ? Math.min(1, Math.max(0, (deadline - now) / (seconds * 1000))) : 0;
  return (
    <div className={`timer ${left <= 10 ? "timer-low" : ""}`} role="timer" aria-label={`${plural(left, "second")} left`}>
      <span className="timer-line" aria-hidden="true">
        <span style={{ transform: `scaleX(${share})` }} />
      </span>
      <span className="timer-text" aria-hidden="true">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>
    </div>
  );
}

function TeamPanel({ team, view, mine }: { team: Team; view: View; mine: boolean }) {
  const clue = view.clues[team];
  const score = view.score[team];
  const members = view.seats.filter((seat) => seat.team === team);
  const status =
    view.phase === "clues"
      ? view.ready[team]
        ? "Clue locked"
        : "Choosing a clue"
      : view.phase === "picks"
        ? view.ready[team]
          ? "Picks locked"
          : "Picking"
        : "";
  const showClue = clue && view.phase !== "clues";

  return (
    <section className={`panel panel-${team}`} aria-label={`${teamName[team]} team`}>
      <div className="panel-top">
        <h2>
          {teamName[team]}
          {mine && <span className="panel-you">Your team</span>}
        </h2>
        <p className="score" aria-label={`${score} of ${view.options.targets} points`}>
          {score}
          <small>/{view.options.targets}</small>
        </p>
      </div>
      <div className="stitches" aria-hidden="true">
        {Array.from({ length: view.options.targets }, (_, i) => (
          <span key={i} className={i < score ? "stitch stitch-done" : "stitch"} />
        ))}
      </div>
      {showClue && (
        <p className="clue">
          <strong>{clue.text || "Said aloud"}</strong>
          <span className="clue-count" aria-label={`for ${plural(clue.count, "word")}`}>
            {clue.count}
          </span>
        </p>
      )}
      {status && <p className={`panel-status ${view.ready[team] ? "panel-ready" : ""}`}>{status}</p>}
      <ul className="panel-people">
        {members.map((seat) => (
          <li key={seat.id}>
            {seat.name}
            {seat.role === "operator" && <small> operator</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClueForm({ view, send, busy, team }: Pick<Controls, "view" | "send" | "busy"> & { team: Team }) {
  const max = view.board.filter((tile) => !tile.claimed && (tile.kind === team || tile.kind === "shared")).length;
  const [count, setCount] = useState(Math.min(2, max));
  const [text, setText] = useState("");
  const needsText = view.options.typed && !text.trim();

  return (
    <form
      className="clue-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !needsText) void send({ type: "clue", count, text: view.options.typed ? text.trim() : "" });
      }}
    >
      {view.options.typed && (
        <label className="field clue-field">
          <span>Your clue</span>
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
          />
        </label>
      )}
      <div className="clue-number">
        <span>Words it links</span>
        <Stepper label="Words it links" value={count} min={1} max={max} why={count >= max ? "clue-why" : undefined} set={setCount} />
        {count >= max && (
          <p id="clue-why" className="why">
            Only {plural(max, "word")} left.
          </p>
        )}
      </div>
      <Btn type="submit" look="main" off={busy || needsText}>
        Lock clue
      </Btn>
    </form>
  );
}

function PickList({ view, team }: { view: View; team: Team }) {
  const picks = view.picks[team];
  if (picks.length === 0) return null;
  return (
    <ol className={`pick-list pick-list-${team}`} aria-label={`${teamName[team]} picks in order`}>
      {picks.map((index, place) => {
        const by = view.seats.find((seat) => seat.id === view.nominations[team][place]);
        return (
          <li key={index}>
            <span className="pick-place" aria-hidden="true">
              {place + 1}
            </span>
            {view.board[index]?.word}
            {by && by.role !== "table" && <small>{by.id === view.me ? "you" : by.name}</small>}
          </li>
        );
      })}
    </ol>
  );
}

function headline(view: View, me: Seat | undefined, side: Team | null) {
  const team = me?.team ?? null;
  if (view.phase === "clues") {
    if (me?.role !== "operator" || !team) return "The operators are choosing clues";
    return view.ready[team]
      ? `Clue locked. Waiting for ${teamName[other(team)]}.`
      : `Link several ${teamName[team]} words`;
  }
  if (view.phase === "picks") {
    if (me?.role === "table") return side ? `${teamName[side]}, tap your words in order` : "Take turns entering your picks";
    if (!team) return "Both teams are picking";
    if (view.ready[team]) return `Picks locked. Waiting for ${teamName[other(team)]}.`;
    return me?.role === "operator" ? "Say your clue aloud, then keep a straight face" : "Tap your surest words first";
  }
  if (view.phase === "reveal") return `Round ${view.round} results`;
  if (view.winner === "draw") return "It’s a draw";
  return view.winner ? `${teamName[view.winner]} wins` : "Game over";
}

function Game({ view, send, busy }: Pick<Controls, "view" | "send" | "busy">) {
  const me = view.seats.find((seat) => seat.id === view.me);
  const host = view.seats.find((seat) => seat.id === view.host);
  const isHost = view.me === view.host;
  const team = me?.team ?? null;
  const { phase, options } = view;

  // On a shared table, a side's picks stay covered until that side opens them.
  const turn = `${view.id}-${view.round}-${phase}`;
  const [opened, setOpened] = useState<{ turn: string; team: Team } | null>(null);
  const [passing, setPassing] = useState<string | null>(null);
  const side = me?.role === "table" && opened?.turn === turn && !view.ready[opened.team] ? opened.team : null;

  const showAll = phase === "reveal" || phase === "over";
  const watching: Team | null = phase !== "picks" ? null : me?.role === "table" ? side : team;
  const picks: Record<Team, number[]> = {
    red: showAll || watching === "red" ? view.picks.red : [],
    blue: showAll || watching === "blue" ? view.picks.blue : [],
  };
  const picker: Team | null =
    phase === "picks" && (me?.role === "player" || me?.role === "table") && watching && !view.ready[watching]
      ? watching
      : null;

  const limit = watching ? (view.clues[watching]?.count ?? 0) : 0;
  const chosen = watching ? view.picks[watching].length : 0;

  const lock = (which: Team) => {
    if (view.picks[which].length === 0) setPassing(turn);
    else void send({ type: "lock", team: which });
  };

  const winnerClass = phase === "over" && view.winner ? `headline-${view.winner}` : "";

  return (
    <main className={`game game-${phase}`}>
      {teams.map((each) => (
        <TeamPanel key={each} team={each} view={view} mine={team === each} />
      ))}

      <div className="status">
        <h1 className={`headline ${winnerClass}`} aria-live="polite">
          {headline(view, me, side)}
        </h1>
        {view.deadline !== null && (phase === "clues" || phase === "picks") && (
          <Timer deadline={view.deadline} seconds={options.seconds} />
        )}
      </div>

      <div className="board-wrap">
        <Board
          key={showAll ? turn : "live"}
          board={view.board}
          rows={options.rows}
          cols={options.cols}
          picks={picks}
          staged={showAll}
          full={chosen >= limit}
          pick={picker ? (index) => void send({ type: "pick", team: picker, index }) : undefined}
        />
      </div>

      <div className="dock">
        {phase === "clues" && me?.role === "operator" && team && (
          <>
            {!view.ready[team] && <ClueForm key={turn} view={view} send={send} busy={busy} team={team} />}
            <ul className="legend" aria-label="Board key">
              {(["red", "blue", "neutral", "hazard", "shared"] as Kind[])
                .filter((kind) => (kind === "shared" ? options.shared > 0 : kind === "hazard" ? options.hazards > 0 : true))
                .map((kind) => (
                  <li key={kind}>
                    <Glyph kind={kind} /> {kindName[kind].replace(" word", "")}
                  </li>
                ))}
            </ul>
          </>
        )}

        {phase === "clues" && me?.role !== "operator" && (
          <p className="dock-note">Get a head start. Look for words that go together.</p>
        )}

        {phase === "picks" && watching && <PickList view={view} team={watching} />}

        {picker && (
          <p className="pick-help">
            <strong role="status">
              {chosen} of {limit} picked.
            </strong>{" "}
            {chosen >= limit ? "Tap a pick to undo it." : "You can stop early."}
            {options.hazards > 0 && " One hazard cancels the whole list."}
          </p>
        )}

        {picker && (
          <div className="row row-fill">
            {me?.role === "table" && <Btn onClick={() => setOpened(null)}>Hide picks</Btn>}
            <Btn look="main" off={busy} onClick={() => lock(picker)}>
              {busy ? "Saving…" : view.picks[picker].length ? `Lock ${plural(view.picks[picker].length, "pick")}` : "Lock without picking"}
            </Btn>
          </div>
        )}

        {phase === "picks" && me?.role === "table" && !side && (
          <div className="row row-fill">
            {teams.map((each) => (
              <Btn
                key={each}
                className={`btn-${each}`}
                off={view.ready[each]}
                onClick={() => setOpened({ turn, team: each })}
              >
                {view.ready[each] ? `${teamName[each]} is locked` : `Enter ${teamName[each]}’s picks`}
              </Btn>
            ))}
          </div>
        )}

        {showAll && view.log.length > 0 && (
          <ul className="latest">
            {view.log.slice(0, 2).map((line, i) => (
              <li key={`${view.log.length - i}`}>{line}</li>
            ))}
          </ul>
        )}

        {phase === "reveal" &&
          (isHost ? (
            <Btn look="main" off={busy} onClick={() => send({ type: "next" })}>
              Next round
            </Btn>
          ) : (
            <p className="dock-note">Waiting for {host?.name ?? "the host"} to start the next round.</p>
          ))}

        {phase === "over" &&
          (isHost ? (
            <div className="row row-fill">
              <Btn off={busy} onClick={() => send({ type: "lobby" })}>
                Change teams
              </Btn>
              <Btn look="main" off={busy} onClick={() => send({ type: "start" })}>
                Play again
              </Btn>
            </div>
          ) : (
            <p className="dock-note">Waiting for {host?.name ?? "the host"} to start another game.</p>
          ))}
      </div>

      {passing === turn && picker && view.picks[picker].length === 0 && (
        <Modal title="Lock without picking?" close={() => setPassing(null)}>
          <p>{teamName[picker]} won’t guess any words this round.</p>
          <div className="row row-fill">
            <Btn onClick={() => setPassing(null)}>Keep picking</Btn>
            <Btn
              look="main"
              off={busy}
              onClick={() => {
                setPassing(null);
                void send({ type: "lock", team: picker });
              }}
            >
              Lock anyway
            </Btn>
          </div>
        </Modal>
      )}
    </main>
  );
}

/* ---------- room ---------- */

function roleLabel(seat: Seat) {
  if (seat.role === "table") return "Shared table";
  if (!seat.team || seat.role === "spectator") return "Watching";
  return `${teamName[seat.team]} ${seat.role}`;
}

function ReplaceSeat({ view, send, busy, done }: Pick<Controls, "view" | "send" | "busy"> & { done: () => void }) {
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const leaving = view.seats.filter((seat) => seat.role !== "spectator" && seat.id !== view.host);
  const watching = view.seats.filter((seat) => seat.role === "spectator");
  // Fall back to the first valid person so a choice that left the room can never be sent.
  const outgoing = leaving.find((seat) => seat.id === outId) ?? leaving[0];
  const incoming = watching.find((seat) => seat.id === inId) ?? watching[0];
  const ready = Boolean(outgoing && incoming);

  return (
    <details className="history replace">
      <summary>Replace a missing player</summary>
      <p>Have their replacement join as a watcher first.</p>
      {!ready ? (
        <p className="replace-none">{watching.length === 0 ? "Nobody is watching yet." : "Nobody can be replaced."}</p>
      ) : (
        <div className="replace-form">
          <label className="field">
            <span>Missing player</span>
            <select
              value={outgoing!.id}
              onChange={(event) => {
                setOutId(event.target.value);
                setConfirming(false);
              }}
            >
              {leaving.map((seat) => (
                <option key={seat.id} value={seat.id}>
                  {seat.name}, {roleLabel(seat)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Replacement watcher</span>
            <select
              value={incoming!.id}
              onChange={(event) => {
                setInId(event.target.value);
                setConfirming(false);
              }}
            >
              {watching.map((seat) => (
                <option key={seat.id} value={seat.id}>
                  {seat.name}
                </option>
              ))}
            </select>
          </label>
          {confirming ? (
            <div className="row row-fill">
              <Btn onClick={() => setConfirming(false)}>Cancel</Btn>
              <Btn
                look="main"
                off={busy}
                onClick={async () => {
                  if (await send({ type: "replace", id: outgoing!.id, with: incoming!.id })) done();
                }}
              >
                Seat {incoming!.name} for {outgoing!.name}
              </Btn>
            </div>
          ) : (
            <Btn off={busy} onClick={() => setConfirming(true)}>
              Replace…
            </Btn>
          )}
        </div>
      )}
    </details>
  );
}

export function Room({ view, send, busy, connected, exit }: Controls) {
  const [panel, setPanel] = useState<"rules" | "invite" | "menu" | "end" | "leave" | null>(null);
  const muted = useStored("paircast-muted") === "1";
  const isHost = view.me === view.host;
  const inLobby = view.phase === "lobby";
  const canLeave = inLobby || view.phase === "over";
  const close = () => setPanel(null);

  async function leave() {
    close();
    if (await send({ type: "leave" })) exit();
  }

  return (
    <div className={`room ${inLobby ? "room-lobby" : "room-game"}`}>
      <header className="bar">
        <button type="button" className="bar-home" onClick={exit} aria-label="Paircast home. Your seat is kept.">
          <Mark />
          <span className="bar-name">Paircast</span>
        </button>
        {!inLobby && (
          <button type="button" className="bar-code" onClick={() => setPanel("invite")} aria-label={`Invite to room ${view.code}`}>
            {view.code}
          </button>
        )}
        <Btn look="quiet" className="btn-icon" aria-label="How to play" onClick={() => setPanel("rules")}>
          <Icon name="rules" />
        </Btn>
        <Btn
          look="quiet"
          className="btn-icon"
          aria-label="Mute sound"
          aria-pressed={muted}
          title={muted ? "Sound is muted. Tap to unmute." : "Sound is on. Tap to mute."}
          onClick={() => writeStorage("paircast-muted", muted ? "0" : "1")}
        >
          <Icon name={muted ? "muted" : "sound"} />
        </Btn>
        <Btn look="quiet" className="btn-icon" aria-label="Room menu" onClick={() => setPanel("menu")}>
          <Icon name="menu" />
        </Btn>
      </header>
      {/* Its own full-width line, so the message is never squeezed beside the buttons. */}
      <p className={`bar-state ${connected ? "" : "bar-state-on"}`} role="status">
        {connected ? null : "Reconnecting…"}
      </p>

      {view.canTakeHost && (
        <div className="takeover" role="status">
          <p>The host has disconnected.</p>
          <Btn off={busy} onClick={() => send({ type: "takeHost" })}>
            Become host
          </Btn>
        </div>
      )}

      {inLobby ? <Lobby view={view} send={send} busy={busy} /> : <Game view={view} send={send} busy={busy} />}

      {panel === "rules" && (
        <Modal key="rules" title="How to play" close={close}>
          <Rules />
        </Modal>
      )}

      {panel === "invite" && (
        <Modal key="invite" title="Invite friends" close={close}>
          <Invite code={view.code} />
        </Modal>
      )}

      {panel === "menu" && (
        <Modal key="menu" title={`Room ${view.code}`} close={close}>
          <ul className="roster">
            {view.seats.map((seat) => (
              <li key={seat.id}>
                <span className="person-name">{seat.name}</span>
                <PersonTags seat={seat} view={view} />
                <span className="roster-role">{roleLabel(seat)}</span>
              </li>
            ))}
          </ul>
          {isHost && ["clues", "picks", "reveal"].includes(view.phase) && (
            <ReplaceSeat view={view} send={send} busy={busy} done={close} />
          )}
          {!inLobby && view.log.length > 0 && (
            <details className="history">
              <summary>Game history</summary>
              <ol reversed>
                {view.log.map((line, i) => (
                  <li key={view.log.length - i}>{line}</li>
                ))}
              </ol>
            </details>
          )}
          <div className="choice-list">
            {isHost && !inLobby && (
              <Btn
                off={busy}
                onClick={() => {
                  if (view.phase !== "over") return setPanel("end");
                  close();
                  void send({ type: "lobby" });
                }}
              >
                Return everyone to the lobby
              </Btn>
            )}
            <Btn onClick={exit}>Go home and keep my seat</Btn>
            {canLeave && (
              <Btn look="danger" off={busy} onClick={() => setPanel("leave")}>
                Leave room
              </Btn>
            )}
          </div>
        </Modal>
      )}

      {panel === "end" && (
        <Modal key="end" title="End this game?" close={close}>
          <p>Everyone goes back to the lobby and the current score is lost.</p>
          <div className="row row-fill">
            <Btn onClick={close}>Keep playing</Btn>
            <Btn
              look="danger"
              off={busy}
              onClick={() => {
                close();
                void send({ type: "lobby" });
              }}
            >
              End game
            </Btn>
          </div>
        </Modal>
      )}

      {panel === "leave" && (
        <Modal key="leave" title="Leave this room?" close={close}>
          <p>You’ll give up your seat. You can join again with code {view.code}.</p>
          <div className="row row-fill">
            <Btn onClick={close}>Stay</Btn>
            <Btn look="danger" off={busy} onClick={leave}>
              Leave room
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
