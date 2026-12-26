"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ButtonHTMLAttributes, CSSProperties, FormEvent, ReactNode } from "react";
import QRCode from "react-qr-code";
import { defaults, teams } from "../lib/types";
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

// Red is always a circle and Blue always a square, here and on every tile and badge.
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 44 24" aria-hidden="true">
      <circle className="mark-red" cx="12" cy="12" r="10.5" />
      <rect className="mark-blue" x="23" y="2" width="20" height="20" rx="2" />
    </svg>
  );
}

// Shape as well as color, so the key never depends on color vision.
function Glyph({ kind }: { kind: Kind }) {
  return (
    <svg className={`glyph glyph-${kind}`} viewBox="0 0 12 12" aria-hidden="true">
      {kind === "red" && <circle cx="6" cy="6" r="5" />}
      {kind === "blue" && <rect x="1.2" y="1.2" width="9.6" height="9.6" />}
      {kind === "neutral" && <path d="M2 6h8" />}
      {kind === "hazard" && <path d="M2 2l8 8M10 2l-8 8" />}
      {kind === "shared" && (
        <>
          <path className="half-red" d="M5.3 1a5 5 0 0 0 0 10z" />
          <path className="half-blue" d="M6.7 1.200h4.300v9.600h-4.300z" />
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
          // Words settled this round stay vivid. Older ones fade back.
          tile.claimed ? (chosenBy.length ? "tile-fresh" : "tile-claimed") : "",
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
                  <span className="sr">, {teamName[team]} guess </span>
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
    </div>
  );
}

/* ---------- how to play ---------- */

const exampleBoard: Tile[] = ["Moon", "Toast", "Owl", "Piano"].map((word) => ({ word }));

function Guide({ team = null, options = defaults, full = false }: { team?: Team | null; options?: Options; full?: boolean }) {
  const own = team ?? "red";
  const picks: Record<Team, number[]> = { ...noPicks, [own]: [0, 2] };
  return (
    <div className="guide">
      <ol className="guide-steps">
        <li>
          <strong>Operators choose a clue.</strong> One word and a number. When both are ready, they say them aloud.
        </li>
        <li>
          <strong>Guessers pick words.</strong> Both teams pick at the same time, surest word first.
        </li>
        <li>
          <strong>The guesses open together.</strong> First to {options.targets} points wins.
        </li>
      </ol>

      <figure className="example">
        <p>
          {teamName[own]}’s operator says <strong>“Night, 2”</strong>
        </p>
        <div aria-hidden="true">
          <Board board={exampleBoard} rows={1} cols={4} picks={picks} />
        </div>
        <figcaption>Two words fit “night”, so {teamName[own]}’s guessers pick Moon and Owl.</figcaption>
      </figure>

      <dl className="key-list">
        <div>
          <dt>
            {team ? <Glyph kind={team} /> : <Mark />} Your team’s word
          </dt>
          <dd>1 point</dd>
        </div>
        <div>
          <dt>
            {team ? <Glyph kind={other(team)} /> : <Mark />} Other team’s word
          </dt>
          <dd>Their point. Your later guesses don’t count</dd>
        </div>
        <div>
          <dt>
            <Glyph kind="neutral" /> Neutral
          </dt>
          <dd>Your later guesses don’t count</dd>
        </div>
        {(full || options.hazards > 0) && (
          <div>
            <dt>
              <Glyph kind="hazard" /> Hazard
            </dt>
            <dd>None of your guesses count this round</dd>
          </div>
        )}
        {(full || options.shared > 0) && (
          <div>
            <dt>
              <Glyph kind="shared" /> Shared word
            </dt>
            <dd>1 point for either team, or nothing if both pick it</dd>
          </div>
        )}
      </dl>

      {full && (
        <p>
          If both teams reach {options.targets} in the same round, the higher score wins. Equal scores are a draw. You can guess fewer words than the number, or none. Until the other team submits, you can edit what you
          submitted.
        </p>
      )}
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
  enter: (name: string, code?: string, display?: boolean) => Promise<boolean>;
  busy: boolean;
  lastRoom?: string;
}) {
  const savedName = useStored("paircast-name");
  const [typedName, setTypedName] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const [missingName, setMissingName] = useState(false);
  const [screen, setScreen] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const invite = cleanCode(code);
  const invited = invite.length === 5;
  const name = typedName ?? savedName;
  const room = invited ? invite : cleanCode(typedCode ?? code);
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
    setScreen(false);
    void enter(trimmed, joining ? room : undefined);
  }

  return (
    <main className="home">
      <div className="home-intro">
        <h1>Paircast</h1>
        <p>A word game for two teams in the same room. One clue, a few guesses, and everyone finds out together.</p>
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
          <span className="say">
            <Glyph kind="red" /> Red hears “night, 3”
          </span>
          <span className="say">
            <Glyph kind="blue" /> Blue hears “breakfast, 2”
          </span>
        </figcaption>
      </figure>

      <div className="home-start">
        <form className="home-form" onSubmit={go} noValidate>
          {invited && <h2>Join room {invite}</h2>}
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
          {!invited && (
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
          )}
          <Btn type="submit" look="main" off={busy || !ready}>
            {busy && !screen ? "Opening the room…" : joining ? "Join room" : "Create a room"}
          </Btn>
        </form>

        {!joining && (
          <section className="home-screen" aria-labelledby="screen-title">
            <h2 id="screen-title">On a laptop or TV everyone can see?</h2>
            <p>Make it the room screen. It shows the board while everyone plays on their phones.</p>
            <Btn
              off={busy}
              onClick={() => {
                setScreen(true);
                void enter("Room screen", undefined, true);
              }}
            >
              {busy && screen ? "Opening the room…" : "Open a room screen"}
            </Btn>
          </section>
        )}

        <div className="home-more">
          <Btn look="quiet" onClick={() => setRules(true)}>
            How to play
          </Btn>
          {invited && (
            <Btn look="quiet" onClick={() => window.location.assign(window.location.pathname)}>
              Start a different room
            </Btn>
          )}
        </div>
      </div>

      {rules && (
        <Modal title="How to play" close={() => setRules(false)}>
          <Guide full />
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
  const [big, setBig] = useState(false);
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
        <button type="button" className="qr-open" aria-label={`Enlarge QR code for room ${code}`} onClick={() => setBig(true)}>
          <QRCode value={url} size={256} bgColor="#ffffff" fgColor="#000000" title={`QR code to join room ${code}`} />
          <span aria-hidden="true">Tap to enlarge</span>
        </button>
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
      {big && (
        <Modal key="qr" title="Scan to join" close={() => setBig(false)}>
          <button type="button" className="qr-big" aria-label="Close large QR code" onClick={() => setBig(false)}>
            <QRCode value={url} size={512} bgColor="#ffffff" fgColor="#000000" title={`Large QR code to join room ${code}`} />
          </button>
          <p className="invite-code qr-big-code">{code}</p>
        </Modal>
      )}
    </div>
  );
}

/* ---------- lobby ---------- */

function roleLabel(seat: Seat) {
  if (seat.role === "display") return "Room screen";
  if (seat.role === "table") return "Pass-around device";
  if (!seat.team || seat.role === "spectator") return "Watching";
  return `${teamName[seat.team]} ${seat.role === "operator" ? "operator" : "guesser"}`;
}

const hostName = (host: Seat | undefined) => (host && host.role !== "display" ? host.name : "the host");

function PersonTags({ seat, view }: { seat: Seat; view: View }) {
  return (
    <>
      {seat.id === view.me && <span className="tag">You</span>}
      {seat.id === view.host && <span className="tag">Host</span>}
    </>
  );
}

function missingSeats(view: View) {
  const has = (role: Role, team: Team) => view.seats.some((seat) => seat.role === role && seat.team === team);
  const passing = view.seats.some((seat) => seat.role === "table");
  return teams.flatMap((team) => [
    ...(has("operator", team) ? [] : [`${teamName[team]} operator`]),
    ...(passing || has("player", team) ? [] : [`${teamName[team]} guesser`]),
  ]);
}

function seatPrompt(me: Seat | undefined, isHost: boolean) {
  if (me?.role === "display")
    return `This is the room screen. Everyone picks a seat on their own phone.${isHost ? " Tap a name to move someone." : ""}`;
  if (me?.role === "table")
    return `This device will be passed between the teams to enter guesses.${isHost ? " Tap a name to move someone." : ""}`;
  if (!me?.team) return "You don’t have a seat yet. Pick one below.";
  return me.role === "operator"
    ? `You’re ${teamName[me.team]}’s operator. Keep your screen hidden once the game starts.`
    : `You’re guessing for ${teamName[me.team]}.`;
}

function Lobby({ view, send, busy }: Pick<Controls, "view" | "send" | "busy">) {
  const [editing, setEditing] = useState<string | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const settings = useSettingsQueue(view.options, send);
  const isHost = view.me === view.host;
  const me = view.seats.find((seat) => seat.id === view.me);
  const host = view.seats.find((seat) => seat.id === view.host);
  const edited = view.seats.find((seat) => seat.id === editing);
  // Shared devices have no seat buttons of their own. The host moves them from the roster.
  const canSit = me?.role !== "display" && me?.role !== "table";
  // Shuffling reseats everyone except shared devices, so only ask once someone already has a team.
  const seated = view.seats.some((seat) => (seat.role === "operator" || seat.role === "player") && seat.team);
  const devices = view.seats.filter((seat) => seat.role === "display" || seat.role === "table");
  const watchers = view.seats.filter((seat) => !devices.includes(seat) && (seat.role === "spectator" || !seat.team));
  const table = view.seats.find((seat) => seat.role === "table");
  const missing = missingSeats(view);
  // A seat is taken when someone other than the person being seated holds it.
  const takenBy = (role: Role, team: Team | null, who: string) =>
    view.seats.some((seat) => seat.id !== who && seat.role === role && (role === "table" || seat.team === team));

  const sit = (id: string, role: Role, team: Team | null) => send({ type: "seat", id, role, team });

  const person = (seat: Seat) => {
    const label = roleLabel(seat);
    const inside = (
      <>
        <span className="person-name">{seat.name}</span>
        <PersonTags seat={seat} view={view} />
        {(seat.role === "table" || seat.role === "display") && seat.name !== label && <span className="tag">{label}</span>}
      </>
    );
    // A room screen keeps its role, so the host can only remove one that isn't hosting.
    const canChange = isHost && (seat.role !== "display" || seat.id !== view.host);
    return (
      <li key={seat.id}>
        {canChange ? (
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
      <main className={`lobby ${isHost ? "lobby-host" : ""}`}>
        <section className="lobby-invite" aria-label="Invite friends">
          <Invite code={view.code} />
        </section>

        <section className="lobby-seats" aria-labelledby="seats-title">
          <div className="section-head">
            <h1 id="seats-title">{canSit ? "Pick your side" : "Teams"}</h1>
            {isHost && (
              <Btn off={busy} onClick={() => (seated ? setShuffling(true) : void send({ type: "randomize" }))}>
                Shuffle teams
              </Btn>
            )}
          </div>
          <p className="seat-prompt">{seatPrompt(me, isHost)}</p>
          <div className="sides">
            {teams.map((team) => {
              const operators = view.seats.filter((seat) => seat.team === team && seat.role === "operator");
              const players = view.seats.filter((seat) => seat.team === team && seat.role === "player");
              const mine = me?.team === team ? me.role : null;
              return (
                <div key={team} className={`side side-${team}`}>
                  <h2>
                    <Glyph kind={team} /> {teamName[team]}
                  </h2>
                  <h3>
                    Operator <small>Sees the key and gives clues</small>
                  </h3>
                  {operators.length > 0 && <ul>{operators.map(person)}</ul>}
                  {operators.length === 0 &&
                    (canSit ? (
                      <Btn className="btn-seat" off={busy} onClick={() => sit(view.me, "operator", team)}>
                        Be {teamName[team]}’s operator
                      </Btn>
                    ) : (
                      <p className="side-empty">Nobody yet</p>
                    ))}
                  <h3>
                    Guessers <small>Talk it over and pick words</small>
                  </h3>
                  {players.length > 0 && <ul>{players.map(person)}</ul>}
                  {canSit && mine !== "player" && (
                    <Btn className="btn-seat" off={busy} onClick={() => sit(view.me, "player", team)}>
                      Guess for {teamName[team]}
                    </Btn>
                  )}
                  {!canSit && players.length === 0 && <p className="side-empty">Nobody yet</p>}
                </div>
              );
            })}
          </div>

          {devices.length > 0 && (
            <div className="watchers">
              <h2>Shared devices</h2>
              <ul>{devices.map(person)}</ul>
            </div>
          )}
          <div className="watchers">
            <h2>Watching</h2>
            {watchers.length > 0 ? (
              <ul>{watchers.map(person)}</ul>
            ) : (
              <p className="hint">Everyone has a seat. Latecomers appear here first.</p>
            )}
            {canSit && me?.role !== "spectator" && (
              <div className="row">
                <Btn off={busy} onClick={() => sit(view.me, "spectator", null)}>
                  Just watch
                </Btn>
              </div>
            )}
          </div>
          {isHost && !table && (
            <details className="fold">
              <summary>Not enough phones?</summary>
              <p>
                Pass one device between the guessers. Each team enters its guesses in turn, so only the operators need
                their own phones. This is different from a room screen, which everyone watches and nobody taps.
              </p>
              {canSit ? (
                <Btn off={busy} onClick={() => sit(view.me, "table", null)}>
                  Pass this device around
                </Btn>
              ) : (
                <p>To set one up, join from that device, then tap its name here.</p>
              )}
            </details>
          )}
        </section>

        <Settings options={settings.options} editable={isHost} busy={busy} trimmed={settings.trimmed} save={settings.save} />
      </main>

      <div className="lobby-dock">
        <p role="status">
          {view.canStart
            ? isHost
              ? "Everyone is set."
              : `Ready. Waiting for ${hostName(host)} to start.`
            : missing.length === 4
              ? "Each team needs an operator and a guesser."
              : missing.length > 0
              ? `Still needed: ${missing.join(", ")}`
              : view.reason}
        </p>
        {isHost && (
          <Btn look="main" off={busy || settings.saving || !view.canStart} onClick={() => send({ type: "start" })}>
            Start game
          </Btn>
        )}
      </div>

      {shuffling && isHost && (
        <Modal key="shuffle" title="Shuffle teams?" close={() => setShuffling(false)}>
          <p>Everyone except shared devices gets a new seat. Current seats are replaced.</p>
          <div className="row row-fill">
            <Btn onClick={() => setShuffling(false)}>Keep teams</Btn>
            <Btn
              look="danger"
              off={busy}
              onClick={() => {
                setShuffling(false);
                void send({ type: "randomize" });
              }}
            >
              Shuffle teams
            </Btn>
          </div>
        </Modal>
      )}

      {edited && isHost && (
        <Modal title={edited.name} close={() => setEditing(null)}>
          <div className="choice-list">
            {edited.role !== "display" &&
              seatChoices.map((choice) => {
                const current = edited.role === choice.role && edited.team === choice.team;
                const taken =
                  (choice.role === "operator" || choice.role === "table") && takenBy(choice.role, choice.team, edited.id);
                return (
                  <Btn
                    key={choice.label}
                    className="choice"
                    aria-pressed={current}
                    off={busy || taken}
                    onClick={() => {
                      setEditing(null);
                      if (!current) void sit(edited.id, choice.role, choice.team);
                    }}
                  >
                    {choice.team && <Glyph kind={choice.team} />}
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
  { label: "Red guesser", role: "player", team: "red" },
  { label: "Blue guesser", role: "player", team: "blue" },
  { label: "Watching", role: "spectator", team: null },
  { label: "Pass-around device", role: "table", team: null },
];

const timerChoices = [15, 30, 45, 60, 90, 120, 180, 300, 600];

function timerLabel(seconds: number) {
  if (seconds === 0) return "Off";
  if (seconds <= 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest} s` : plural(minutes, "minute");
}

const maxTargets = (o: Options) => Math.floor((o.rows * o.cols - o.shared - o.hazards) / 2);

// Settings show the host's latest tap at once. A loop saves the newest pending options until none
// are left, so rapid taps never queue up. A failed save drops the pending draft and falls back to
// the room's confirmed options. `saving` holds Start until everything is confirmed.
// Shrinking the board trims the word count to fit rather than blocking the change. The note shows
// only if the newest change saved, and clears on the next change.
type Trimmed = { from: number; to: number };

function useSettingsQueue(confirmed: Options, send: Controls["send"]) {
  const [draft, setDraft] = useState<Options | null>(null);
  const [trimmed, setTrimmed] = useState<Trimmed | null>(null);
  const latest = useRef<{ options: Options; trimmed: Trimmed | null } | null>(null);
  const running = useRef(false);

  const flush = async () => {
    running.current = true;
    let saved = true;
    let note: Trimmed | null = null;
    while (saved && latest.current) {
      const next = latest.current;
      latest.current = null;
      saved = await send({ type: "settings", options: next.options });
      note = next.trimmed;
    }
    latest.current = null;
    running.current = false;
    setDraft(null);
    if (saved) setTrimmed(note);
  };

  const save = (next: Options) => {
    const targets = Math.min(next.targets, maxTargets(next));
    const options = { ...next, targets };
    setDraft(options);
    setTrimmed(null);
    latest.current = { options, trimmed: targets < next.targets ? { from: next.targets, to: targets } : null };
    if (!running.current) void flush();
  };

  return { options: draft ?? confirmed, saving: draft !== null, trimmed, save };
}

function Settings(props: {
  options: Options;
  editable: boolean;
  busy: boolean;
  trimmed: Trimmed | null;
  save: (options: Options) => void;
}) {
  const { options, editable, busy, trimmed, save: change } = props;
  const neutral = options.rows * options.cols - options.targets * 2 - options.shared - options.hazards;
  const mix: [Kind, number][] = [
    ["red", options.targets],
    ["blue", options.targets],
    ["shared", options.shared],
    ["neutral", neutral],
    ["hazard", options.hazards],
  ];

  const roomFor = (next: Options) => maxTargets(next) >= 2;
  // Turning the timer back on restores the length it had.
  const [lastSeconds, setLastSeconds] = useState(options.seconds || defaults.seconds || 60);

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
      <label className="setting">
        <span>
          Timer
          <small>When time runs out, the game moves on</small>
        </span>
        {editable ? (
          <input
            type="checkbox"
            role="switch"
            aria-label="Timer"
            className="switch"
            checked={options.seconds > 0}
            disabled={busy}
            onChange={(event) => {
              if (options.seconds > 0) setLastSeconds(options.seconds);
              change({ ...options, seconds: event.target.checked ? lastSeconds : 0 });
            }}
          />
        ) : (
          <strong>{timerLabel(options.seconds)}</strong>
        )}
      </label>
      {editable && options.seconds > 0 && (
        <label className="setting">
          <span>Time for each step</span>
          <select value={options.seconds} disabled={busy} onChange={(event) => change({ ...options, seconds: Number(event.target.value) })}>
            {[...new Set([...timerChoices, options.seconds])]
              .sort((a, b) => a - b)
              .map((seconds) => (
                <option key={seconds} value={seconds}>
                  {timerLabel(seconds)}
                </option>
              ))}
          </select>
        </label>
      )}
      <label className="setting">
        <span>
          Type clues too
          <small>Shows each clue on every screen</small>
        </span>
        {editable ? (
          <input
            type="checkbox"
            role="switch"
            aria-label="Type clues too"
            className="switch"
            checked={options.typed}
            disabled={busy}
            onChange={(event) => change({ ...options, typed: event.target.checked })}
          />
        ) : (
          <strong>{options.typed ? "On" : "Off"}</strong>
        )}
      </label>

      <details className="fold board-settings">
        <summary>
          Board
          <small>
            {options.rows} × {options.cols}, {plural(options.targets, "word")} per team
          </small>
        </summary>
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
      </details>
    </section>
  );
}

/* ---------- countdowns ---------- */

// Milliseconds left, or null before the first tick so server and client markup match.
function useTimeLeft(deadline: number | null) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (deadline === null) return;
    const update = () => setNow(Date.now());
    const first = setTimeout(update, 0);
    const every = setInterval(update, 250);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [deadline]);
  return deadline === null || !now ? null : Math.max(0, deadline - now);
}

function Timer({ deadline, seconds }: { deadline: number; seconds: number }) {
  const ms = useTimeLeft(deadline);
  if (ms === null) return null;
  const left = Math.ceil(ms / 1000);
  const share = seconds > 0 ? Math.min(1, ms / (seconds * 1000)) : 0;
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

function Countdown({ deadline, label }: { deadline: number | null; label: string }) {
  const ms = useTimeLeft(deadline);
  const left = ms === null ? null : Math.ceil(ms / 1000);
  return (
    <p className="countdown" role="timer">
      {left === null ? (
        `${label} soon`
      ) : left === 0 ? (
        `${label} now`
      ) : (
        <>
          {label} in <strong>{left}</strong>
        </>
      )}
    </p>
  );
}

/* ---------- introduction ---------- */

function introRole(me: Seat | undefined): { title: string; text: string } {
  if (me?.role === "display")
    return {
      title: "This is the room screen",
      text: "Keep it where everyone can see. It shows the words, clues and results. Everyone plays on their phones.",
    };
  if (me?.role === "table")
    return {
      title: "Pass this device around",
      text: "Each team enters its guesses here in turn. Hide your guesses before you hand it over.",
    };
  if (!me?.team || me.role === "spectator")
    return { title: "You’re watching", text: "Follow along here, and keep any ideas to yourself." };
  if (me.role === "operator")
    return {
      title: `You’re ${teamName[me.team]}’s operator`,
      text: `Only operators see whose word is whose, so hide your screen. Give your clue, then stay silent and don’t react while ${teamName[me.team]} guesses.`,
    };
  return {
    title: `You’re guessing for ${teamName[me.team]}`,
    text: "Listen for your operator’s clue, talk it over with your team, then tap your guesses.",
  };
}

function Intro({ view, send, busy, openRules }: Pick<Controls, "view" | "send" | "busy"> & { openRules: () => void }) {
  const me = view.seats.find((seat) => seat.id === view.me);
  const role = introRole(me);
  return (
    <>
      <main className="intro">
        <section className={`intro-role ${me?.team ? `intro-${me.team}` : ""}`}>
          <h1>
            {me?.team && <Glyph kind={me.team} />}
            {role.title}
          </h1>
          <p>{role.text}</p>
        </section>
        <section aria-labelledby="round-title">
          <div className="intro-head">
            <h2 id="round-title">How a round works</h2>
            {/* The header’s rules panel stays open when the countdown ends. */}
            <Btn onClick={openRules}>Keep rules open</Btn>
          </div>
          <Guide team={me?.team} options={view.options} />
        </section>
      </main>
      <div className="lobby-dock">
        <Countdown deadline={view.deadline} label="Round 1 starts" />
        {view.me === view.host && (
          <Btn look="main" off={busy} onClick={() => send({ type: "begin" })}>
            Start now
          </Btn>
        )}
      </div>
    </>
  );
}

/* ---------- game ---------- */

function TeamPanel({ team, view }: { team: Team; view: View }) {
  const clue = view.clues[team];
  const score = view.score[team];
  const members = view.seats.filter((seat) => seat.team === team);
  const ready = view.ready[team];
  const playing = view.phase !== "clues";
  const status =
    view.phase === "clues"
      ? ready
        ? "Clue ready"
        : "Choosing a clue"
      : view.phase === "picks" && clue
        ? ready
          ? "Guesses submitted"
          : "Guessing"
        : "";

  return (
    <section className={`panel panel-${team}`} aria-label={`${teamName[team]} team`}>
      <div className="panel-top">
        <h2>
          <Glyph kind={team} /> {teamName[team]}
        </h2>
        <p className="score" aria-label={`${score} of ${view.options.targets} points`}>
          {score}
          <small>/{view.options.targets}</small>
        </p>
      </div>
      <div className="pips" aria-hidden="true">
        {Array.from({ length: view.options.targets }, (_, i) => (
          <span key={i} className={i < score ? "pip pip-done" : "pip"} />
        ))}
      </div>
      {playing && (
        <p className="clue">
          {clue ? (
            <>
              <strong>{clue.text || "Clue"}</strong>
              <span className="clue-count">{plural(clue.count, "word")}</span>
            </>
          ) : (
            "No clue this round"
          )}
        </p>
      )}
      {status && <p className={`panel-status ${ready ? "panel-ready" : ""}`}>{status}</p>}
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
  // After an edit, the server returns the clue as it was submitted.
  const before = view.clues[team];
  const [count, setCount] = useState(Math.min(before?.count ?? 2, max));
  const [text, setText] = useState(before?.text ?? "");
  const needsText = view.options.typed && !text.trim();
  const rival = teamName[other(team)];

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
      <p className="clue-ask">
        How many {teamName[team]} words fit your clue?
        {count >= max && (
          <span id="clue-why" className="clue-max">
            {" "}
            Only {max} left.
          </span>
        )}
      </p>
      <Stepper label="Words that fit your clue" value={count} min={1} max={max} why={count >= max ? "clue-why" : undefined} set={setCount} />
      <Btn type="submit" look="main" off={busy || needsText}>
        Submit clue
      </Btn>
      <p className="after">
        {view.ready[other(team)]
          ? `${rival} is ready, so guessing starts as soon as you submit.`
          : `You can edit it until ${rival} submits. Then guessing starts.`}
      </p>
    </form>
  );
}

function PickList({ view, team }: { view: View; team: Team }) {
  const picks = view.picks[team];
  if (picks.length === 0) return null;
  return (
    <ol className={`pick-list pick-list-${team}`} aria-label={`${teamName[team]} guesses in order`}>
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

// What this person should do right now, and why.
function directions(view: View, me: Seat | undefined, side: Team | null): { title: string; text?: string } {
  const { phase, options, ready, clues } = view;
  const team = me?.team ?? null;
  const own = team ? teamName[team] : "";
  const rival = team ? teamName[other(team)] : "";

  if (phase === "clues") {
    if (team && me?.role === "operator")
      return ready[team]
        ? { title: `Waiting for ${rival}’s operator`, text: "Your clue is submitted. Don’t say it yet." }
        : {
            title: `Think of a clue for ${own}’s words`,
            text: "Don’t say it yet. You’ll say it aloud when both operators are ready.",
          };
    if (team)
      return {
        title: ready[team] ? `${own}’s clue is ready. Waiting for ${rival}.` : `${own}’s operator is choosing a clue`,
        text: "You guess next. Look for words that go together.",
      };
    return { title: "The operators are choosing clues", text: "They’ll say them aloud when both are ready." };
  }

  if (phase === "picks") {
    if (me?.role === "table")
      return side
        ? {
            title: `${teamName[side]}, pick up to ${plural(clues[side]?.count ?? 0, "word")}`,
            text: "Surest word first. Tap again to undo.",
          }
        : { title: "Take turns entering guesses", text: "Pass this device to a team, then tap its button." };
    if (!team)
      return { title: "Both teams are guessing", text: "Listen for the clues. The results open when both teams submit." };
    const clue = clues[team];
    if (!clue) return { title: `${own} has no clue this round`, text: `Time ran out. Wait while ${rival} guesses.` };
    if (me?.role === "operator")
      return ready[team]
        ? { title: `${own} has submitted`, text: "Stay silent until the results open." }
        : {
            title: clue.text ? `Say it aloud now: “${clue.text}, ${clue.count}”` : `Say your clue aloud now, then “${clue.count}”`,
            text: "Then stay silent. No hints and no reactions until the results open.",
          };
    return ready[team]
      ? { title: `Waiting for ${rival} to submit`, text: "The results open as soon as they do. You can edit until then." }
      : {
          title: `Pick up to ${plural(clue.count, "word")} for ${own}`,
          text: "Talk it over. Surest word first. Tap again to undo.",
        };
  }

  if (phase === "reveal") return { title: `Round ${view.round} results` };
  return {
    title: view.winner === "draw" ? "It’s a draw" : view.winner ? `${teamName[view.winner]} wins` : "Game over",
    text: `First to ${options.targets} points.`,
  };
}

function Result({ line }: { line: string }) {
  const [round, points, ...notes] = line.split(" · ");
  return (
    <p className="latest">
      <span className="sr">{round} result: </span>
      <strong>{points}</strong> {notes.map((note) => `${note}.`).join(" ")}
    </p>
  );
}

function Game({ view, send, busy }: Pick<Controls, "view" | "send" | "busy">) {
  const me = view.seats.find((seat) => seat.id === view.me);
  const host = view.seats.find((seat) => seat.id === view.host);
  const isHost = view.me === view.host;
  const team = me?.team ?? null;
  const { phase, options } = view;

  // On a passed device, a team's guesses stay covered until that team opens them.
  const turn = `${view.id}-${view.round}-${phase}`;
  const [opened, setOpened] = useState<{ turn: string; team: Team } | null>(null);
  const [passing, setPassing] = useState<string | null>(null);
  const side = me?.role === "table" && opened?.turn === turn && !view.ready[opened.team] ? opened.team : null;

  const showAll = phase === "reveal" || phase === "over";
  // Operators never see guesses before the reveal, so they can't react to them.
  const watching: Team | null =
    phase !== "picks" ? null : me?.role === "table" ? side : me?.role === "player" ? team : null;
  const picks: Record<Team, number[]> = {
    red: showAll || watching === "red" ? view.picks.red : [],
    blue: showAll || watching === "blue" ? view.picks.blue : [],
  };
  const picker: Team | null = watching && !view.ready[watching] ? watching : null;

  const limit = watching ? (view.clues[watching]?.count ?? 0) : 0;
  const chosen = watching ? view.picks[watching].length : 0;

  // Once both sides are in, the phase moves on. A side whose clue timed out has nothing to edit.
  const canEdit = (which: Team) => view.ready[which] && !view.ready[other(which)] && Boolean(view.clues[which]);
  const edit = (which: Team) => void send({ type: "edit", team: which });

  const submit = (which: Team) => {
    if (view.picks[which].length === 0) setPassing(turn);
    else void send({ type: "lock", team: which });
  };

  const { title, text } = directions(view, me, side);
  const winnerClass = phase === "over" && view.winner ? `headline-${view.winner}` : "";
  const ownClue = team && phase === "clues" && me?.role === "operator" ? view.clues[team] : null;

  return (
    <main className={`game game-${phase} ${options.rows > 4 ? "game-tall" : ""}`}>
      {teams.map((each) => (
        <TeamPanel key={each} team={each} view={view} />
      ))}

      <div className="status">
        {me && (
          <p className={`role ${team ? `role-${team}` : ""}`}>
            {team && <Glyph kind={team} />}
            {team ? `You’re ${me.role === "operator" ? `${teamName[team]}’s operator` : `guessing for ${teamName[team]}`}` : roleLabel(me)}
          </p>
        )}
        {view.deadline !== null && (phase === "clues" || phase === "picks") && (
          <Timer deadline={view.deadline} seconds={options.seconds} />
        )}
        <div className="directions" aria-live="polite">
          <h1 className={`headline ${winnerClass}`}>{title}</h1>
          {text && <p>{text}</p>}
        </div>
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
            {canEdit(team) && ownClue && (
              <>
                <p className="submitted">
                  Your clue: <strong>{ownClue.text ? `${ownClue.text}, ${ownClue.count}` : plural(ownClue.count, "word")}</strong>
                </p>
                <Btn off={busy} onClick={() => edit(team)}>
                  Edit clue
                </Btn>
              </>
            )}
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

        {watching && <PickList view={view} team={watching} />}

        {picker && (
          <>
            <div className="row row-fill">
              {me?.role === "table" && <Btn onClick={() => setOpened(null)}>Hide guesses</Btn>}
              <Btn look="main" off={busy} onClick={() => submit(picker)}>
                {busy ? "Saving…" : chosen ? `Submit ${chosen} ${chosen === 1 ? "guess" : "guesses"}` : "Submit no guesses"}
              </Btn>
            </div>
            <p className="after">
              <span role="status">
                {chosen} of {limit} picked.
              </span>{" "}
              {view.ready[other(picker)]
                ? "The results open as soon as you submit."
                : `You can edit until ${teamName[other(picker)]} submits. Then the results open.`}
            </p>
          </>
        )}

        {watching && me?.role === "player" && canEdit(watching) && (
          <>
            {chosen === 0 && <p className="submitted">You submitted no guesses.</p>}
            <Btn off={busy} onClick={() => edit(watching)}>
              Edit guesses
            </Btn>
          </>
        )}

        {phase === "picks" && me?.role === "table" && !side && (
          <div className="row row-fill">
            {teams.map((each) => (
              <Btn
                key={each}
                className={`btn-${each}`}
                off={view.ready[each] && (busy || !canEdit(each))}
                onClick={() => {
                  setOpened({ turn, team: each });
                  if (view.ready[each]) edit(each);
                }}
              >
                {!view.clues[each]
                  ? `${teamName[each]} has no clue`
                  : view.ready[each]
                    ? `Edit ${teamName[each]}’s guesses`
                    : `Enter ${teamName[each]}’s guesses`}
              </Btn>
            ))}
          </div>
        )}

        {showAll && view.log.length > 0 && <Result line={view.log[0]} />}

        {phase === "reveal" && (
          <div className="next">
            <Countdown deadline={view.deadline} label="Next round" />
            {isHost && (
              <Btn look="main" off={busy} onClick={() => send({ type: "next" })}>
                Next round
              </Btn>
            )}
          </div>
        )}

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
            <p className="dock-note">Waiting for {hostName(host)} to start another game.</p>
          ))}
      </div>

      {passing === turn && picker && view.picks[picker].length === 0 && (
        <Modal title="Submit no guesses?" close={() => setPassing(null)}>
          <p>{teamName[picker]} can’t score from its own guesses this round.</p>
          <div className="row row-fill">
            <Btn onClick={() => setPassing(null)}>Keep guessing</Btn>
            <Btn
              look="main"
              off={busy}
              onClick={() => {
                setPassing(null);
                void send({ type: "lock", team: picker });
              }}
            >
              Submit none
            </Btn>
          </div>
        </Modal>
      )}
    </main>
  );
}

/* ---------- room ---------- */

function ReplaceSeat({ view, send, busy, done }: Pick<Controls, "view" | "send" | "busy"> & { done: () => void }) {
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const leaving = view.seats.filter((seat) => seat.role !== "spectator" && seat.role !== "display" && seat.id !== view.host);
  const watching = view.seats.filter((seat) => seat.role === "spectator");
  // Fall back to the first valid person so a choice that left the room can never be sent.
  const outgoing = leaving.find((seat) => seat.id === outId) ?? leaving[0];
  const incoming = watching.find((seat) => seat.id === inId) ?? watching[0];
  const ready = Boolean(outgoing && incoming);

  return (
    <details className="fold replace">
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
    <div className={`room ${inLobby || view.phase === "intro" ? `room-lobby ${inLobby ? "" : "room-intro"}` : "room-game"}`}>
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

      {inLobby ? (
        <Lobby view={view} send={send} busy={busy} />
      ) : view.phase === "intro" ? (
        <Intro view={view} send={send} busy={busy} openRules={() => setPanel("rules")} />
      ) : (
        <Game view={view} send={send} busy={busy} />
      )}

      {panel === "rules" && (
        <Modal key="rules" title="How to play" close={close}>
          <Guide full team={view.seats.find((seat) => seat.id === view.me)?.team} options={view.options} />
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
          {isHost && ["intro", "clues", "picks", "reveal"].includes(view.phase) && (
            <ReplaceSeat view={view} send={send} busy={busy} done={close} />
          )}
          {!inLobby && view.log.length > 0 && (
            <details className="fold history">
              <summary>Game history</summary>
              <ol reversed>
                {view.log.map((line, i) => (
                  <li key={view.log.length - i}>{line.replaceAll(" · ", ". ")}</li>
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
            {view.canTakeHost && (
              <Btn
                off={busy}
                onClick={() => {
                  close();
                  void send({ type: "takeHost" });
                }}
              >
                Become host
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
