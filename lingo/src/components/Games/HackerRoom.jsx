import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  Terminal,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Play as PlayIcon,
  Loader2,
  LogOut,
  ArrowRight,
  ArrowLeft,
  Fingerprint,
  Zap,
  Trophy,
  Users,
  Eye,
  Lock,
  AlertTriangle,
  Radio,
  X,
  UserPlus,
  Sparkles,
} from 'lucide-react';
import { ChallengeInvitePanel } from '../Social/GameInvitePanel.jsx';
import { copyTextReliably } from '../../services/speechAudio.js';
import './hacker.css';

/**
 * HackerRoom: Dark-green CRT terminal game flow for Friends Mode (`theme: "hacker"`).
 * Strictly isolated to `.theme-hacker` / `[data-game-theme="hacker"]`.
 * Every stage (identity, lobby, countdown, passphrase, play, mystery boxes,
 * hack sequence, and results) renders as a full-screen adaptive terminal page.
 */

const CREDIT_FMT = new Intl.NumberFormat('en-US');

const IDENTITY_AVATARS = ['🐯', '🦊', '🐺', '🦁', '🐼', '🐨', '🐵', '🦉', '🐸', '🐙', '🦖', '🐳', '🦄', '🐝', '🐧', '🦇'];

function fmtCredits(value) {
  return CREDIT_FMT.format(Math.max(0, Math.floor(Number(value) || 0)));
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function useServerNow(game) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const offset = (game?.serverTime && game?.clientReceivedAt)
    ? (game.serverTime - game.clientReceivedAt)
    : 0;
  return tick + offset;
}

/* -------------------------------------------------------------------------- */
/* Motion primitives (60fps, reduced-motion aware)                            */
/* -------------------------------------------------------------------------- */

function RollingNumber({ value, suffix = '' }) {
  const target = Math.max(0, Math.floor(Number(value) || 0));
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = target;
    if (startVal === target || prefersReducedMotion()) {
      setDisplay(target);
      return undefined;
    }
    const durationMs = 420;
    const t0 = performance.now();
    let rafId = 0;
    const step = nowTs => {
      const p = Math.min(1, (nowTs - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return <>{fmtCredits(display)}{suffix}</>;
}

function TypeLines({ lines, speedMs = 16, showCursor = true }) {
  const fullList = lines || [];
  const joined = fullList.join('\n');
  const [count, setCount] = useState(() => (prefersReducedMotion() ? joined.length : 0));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setCount(joined.length);
      return undefined;
    }
    setCount(0);
    const id = setInterval(() => {
      setCount(prev => {
        if (prev >= joined.length) {
          clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => clearInterval(id);
  }, [joined, speedMs]);

  const rendered = joined.slice(0, count).split('\n');
  const done = count >= joined.length;

  return (
    <div className="hk-term-lines" aria-label={fullList.join(' ')}>
      {rendered.map((line, i) => {
        const isLast = i === rendered.length - 1;
        return (
          <span key={i} className="hk-term-line">
            {line}
            {showCursor && isLast && <span className={`hk-cursor ${done ? 'is-idle' : ''}`} aria-hidden="true" />}
          </span>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Original flat-vector SVG art (Reference C style, no external assets)       */
/* -------------------------------------------------------------------------- */

function HackAngrySvg() {
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label="Hack icon">
      <rect x="10" y="10" width="120" height="120" rx="26" fill="#ff4742" stroke="#061809" strokeWidth="8" />
      <rect x="18" y="18" width="104" height="104" rx="20" fill="none" stroke="#ff8884" strokeWidth="3" opacity="0.55" />
      {/* Furrowed angry brows */}
      <path d="M32 42 L60 54" stroke="#061809" strokeWidth="8" strokeLinecap="round" />
      <path d="M108 42 L80 54" stroke="#061809" strokeWidth="8" strokeLinecap="round" />
      {/* Eyes */}
      <circle cx="48" cy="64" r="9" fill="#061809" />
      <circle cx="92" cy="64" r="9" fill="#061809" />
      <circle cx="45" cy="61" r="3" fill="#ffffff" />
      <circle cx="89" cy="61" r="3" fill="#ffffff" />
      {/* Gritted angry mouth */}
      <rect x="38" y="88" width="64" height="20" rx="8" fill="#061809" />
      <path d="M52 88 V108 M70 88 V108 M88 88 V108" stroke="#ffffff" strokeWidth="4" />
    </svg>
  );
}

function BrainBotSvg() {
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label="Multiplier Brain Bot icon">
      {/* Antenna */}
      <line x1="70" y1="8" x2="70" y2="24" stroke="#061809" strokeWidth="7" strokeLinecap="round" />
      <circle cx="70" cy="8" r="6" fill="#5ef26e" stroke="#061809" strokeWidth="4" />
      {/* Glass brain dome */}
      <path d="M34 46 C34 22, 106 22, 106 46 Z" fill="#b4f8c1" stroke="#061809" strokeWidth="7" strokeLinejoin="round" />
      <path d="M46 42 C46 30, 68 30, 68 42 C68 30, 94 30, 94 42" fill="#f79bb4" stroke="#061809" strokeWidth="5" strokeLinejoin="round" />
      {/* Robot head */}
      <rect x="18" y="46" width="104" height="82" rx="22" fill="#9fb5a4" stroke="#061809" strokeWidth="8" />
      {/* Visor */}
      <rect x="30" y="60" width="80" height="32" rx="10" fill="#061809" />
      <circle cx="52" cy="76" r="8" fill="#5ef26e" />
      <circle cx="88" cy="76" r="8" fill="#5ef26e" />
      {/* Mouth grille */}
      <rect x="46" y="102" width="48" height="12" rx="5" fill="#061809" />
      <line x1="58" y1="102" x2="58" y2="114" stroke="#5ef26e" strokeWidth="3" />
      <line x1="70" y1="102" x2="70" y2="114" stroke="#5ef26e" strokeWidth="3" />
      <line x1="82" y1="102" x2="82" y2="114" stroke="#5ef26e" strokeWidth="3" />
    </svg>
  );
}

function CreditChipBotSvg() {
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label="Credits chip icon">
      <rect x="14" y="14" width="112" height="112" rx="24" fill="#5ec96b" stroke="#061809" strokeWidth="8" />
      <rect x="24" y="24" width="92" height="92" rx="16" fill="none" stroke="#8df298" strokeWidth="3" />
      {/* Eyes */}
      <circle cx="50" cy="60" r="8" fill="#061809" />
      <circle cx="90" cy="60" r="8" fill="#061809" />
      <circle cx="48" cy="57" r="2.5" fill="#9cffaa" />
      <circle cx="88" cy="57" r="2.5" fill="#9cffaa" />
      {/* Happy terminal smile */}
      <path d="M48 86 Q70 104 92 86" fill="none" stroke="#061809" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

function EmptyBoxNoiseSvg() {
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label="Empty output icon">
      <rect x="16" y="16" width="108" height="108" rx="14" fill="#06220c" stroke="#57f06d" strokeWidth="7" />
      <rect x="30" y="30" width="80" height="80" rx="8" fill="#031206" stroke="#3c9a49" strokeWidth="3" strokeDasharray="8 6" />
      <line x1="42" y1="98" x2="98" y2="42" stroke="#57f06d" strokeWidth="8" strokeLinecap="round" />
      <circle cx="70" cy="70" r="14" fill="none" stroke="#8df298" strokeWidth="5" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* HUD controls                                                               */
/* -------------------------------------------------------------------------- */

function Clock({ endsAt, serverNow }) {
  const remaining = Math.max(0, (endsAt || 0) - serverNow);
  const total = Math.ceil(remaining / 1000);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return (
    <span className={`hk-clock ${remaining <= 30000 ? 'is-low' : ''}`} aria-label="Time remaining">
      <Radio size={13} />
      {mm}:{ss}
    </span>
  );
}

function ExitButton({ action, iconOnly = false }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <span className="hk-exit-confirm">
        <span>Leave?</span>
        <button type="button" className="hk-chip-btn" onClick={() => setConfirming(false)}>Stay</button>
        <button type="button" className="hk-chip-btn is-danger" onClick={() => action('leave')}>Exit</button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`hk-chip-btn ${iconOnly ? 'is-icon' : ''}`}
      onClick={() => setConfirming(true)}
      aria-label="Exit room"
    >
      <LogOut size={14} />
      {!iconOnly && <span>Exit</span>}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Page shell & inline action error bar                                       */
/* -------------------------------------------------------------------------- */

const HackerActionErrorContext = createContext(null);

function HackerPage({ label, right, children, className = '' }) {
  const errCtx = useContext(HackerActionErrorContext);
  const actionError = errCtx?.actionError;
  return (
    <div className={`theme-hacker hk-page ${className}`} data-game-theme="hacker">
      <div className="hk-veil" aria-hidden="true" />
      <div className="hk-vignette" aria-hidden="true" />
      <div className="hk-page-inner">
        <header className="hk-bar">
          <div className="hk-brand">
            <Terminal size={15} />
            <span>LINGO // HACKER</span>
          </div>
          <div className="hk-bar-right">
            {label && (
              <span className="hk-status">
                <span className="hk-dot" />
                {label}
              </span>
            )}
            {right}
          </div>
        </header>
        {actionError?.message && (
          <div className="hk-action-error" role="alert">
            <span className="hk-action-error-text">&gt; ERROR: {actionError.message}</span>
            <div className="hk-action-error-actions">
              {errCtx?.onRetryAction && (
                <button
                  type="button"
                  className="hk-action-retry"
                  disabled={Boolean(errCtx?.busy)}
                  onClick={errCtx.onRetryAction}
                >
                  Retry
                </button>
              )}
              {errCtx?.onClearActionError && (
                <button
                  type="button"
                  className="hk-action-dismiss"
                  aria-label="Dismiss error"
                  onClick={errCtx.onClearActionError}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}
        <div className="hk-scroll">{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Identity: nickname, then avatar                                            */
/* -------------------------------------------------------------------------- */

function IdentityNameScreen({ game, user, hacker, busy, action }) {
  const [name, setName] = useState(hacker.identity.name || user?.name || '');
  const [error, setError] = useState('');

  function submit(event) {
    event?.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Pick a nickname with at least 2 characters.');
      return;
    }
    setError('');
    action('identity', { name: trimmed });
  }

  return (
    <HackerPage label="NEW NODE" right={<ExitButton action={action} iconOnly />}>
      <div className="hk-identity hk-screen-enter">
        <h1 className="hk-display">WELCOME HACKER</h1>
        <TypeLines lines={[
          '> New User Detected!',
          `> Node ${game.code} open — enter your nickname:`
        ]} />
        <form className="hk-input-row" onSubmit={submit}>
          <input
            className="hk-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            maxLength={20}
            placeholder="Nickname"
            value={name}
            onChange={event => {
              setName(event.target.value);
              setError('');
            }}
            aria-label="Nickname"
          />
          <button type="submit" className="hk-input-go" disabled={busy} aria-label="Continue">
            {busy ? <Loader2 size={18} className="hk-spin" /> : <ArrowRight size={18} />}
          </button>
        </form>
        {error && (
          <p className="hk-error" role="alert">
            <AlertTriangle size={14} /> {error}
          </p>
        )}
        <p className="hk-foot-note">
          <Lock size={12} /> Room {game.code} · nickname is session-only, not your account
        </p>
      </div>
    </HackerPage>
  );
}

function IdentityAvatarScreen({ game, user, hacker, busy, action }) {
  const [picked, setPicked] = useState(hacker.identity.avatar || null);

  function choose(avatar) {
    if (busy) return;
    setPicked(avatar);
  }

  function confirmAvatar() {
    if (busy || !picked) return;
    action('identity', { avatar: picked });
  }

  return (
    <HackerPage label="SELECT ICON" right={<ExitButton action={action} iconOnly />}>
      <div className="hk-identity hk-screen-enter">
        <h1 className="hk-display">SELECT AVATAR</h1>
        <TypeLines lines={[
          `> Nickname: ${hacker.identity.name || user?.name}`,
          picked
            ? `> Selected avatar ${picked} — confirm to lock and enter lobby:`
            : '> Choose an avatar for the live leaderboard:'
        ]} />

        <div className="hk-avatar-grid" role="radiogroup" aria-label="Operator icons">
          {IDENTITY_AVATARS.map(avatar => {
            const active = picked === avatar;
            return (
              <button
                key={avatar}
                type="button"
                role="radio"
                aria-checked={active}
                className={`hk-avatar-card ${active ? 'is-picked' : ''}`}
                onClick={() => choose(avatar)}
                disabled={busy}
              >
                <span className="hk-avatar-emoji">{avatar}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="hk-btn hk-btn-primary hk-btn-wide"
          disabled={busy || !picked}
          onClick={confirmAvatar}
        >
          {busy ? <Loader2 size={16} className="hk-spin" /> : <Check size={16} />}
          {picked ? `Confirm ${picked} & enter lobby` : 'Select an avatar first'}
        </button>

        <p className="hk-foot-note">
          <Fingerprint size={12} /> Confirm once to lock your avatar for this room
        </p>
      </div>
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Access key (Reference A, shown after session starts)                       */
/* -------------------------------------------------------------------------- */

function PasswordGate({ game, hacker, busy, action }) {
  const choices = hacker.passwordChoices || [];
  const [pending, setPending] = useState(null);

  function pick(index) {
    if (busy || pending !== null) return;
    setPending(index);
    action('password', { choiceIndex: index });
  }

  return (
    <HackerPage label="SESSION LIVE" right={<ExitButton action={action} iconOnly />}>
      <div className="hk-identity hk-screen-enter">
        <h1 className="hk-display">WELCOME HACKER</h1>
        <TypeLines lines={[
          '> New User Detected!',
          '> Welcome to the Terminal Hacking Portal',
          '> Please select a password:'
        ]} />

        <div className="hk-key-list" role="radiogroup" aria-label="Password options">
          {choices.map((phrase, index) => {
            const isPicked = pending === index;
            return (
              <button
                key={phrase}
                type="button"
                role="radio"
                aria-checked={isPicked}
                className={`hk-key-row ${isPicked ? 'is-picked' : ''}`}
                style={{ animationDelay: `${index * 0.045}s` }}
                onClick={() => pick(index)}
                disabled={busy}
              >
                <span className="hk-key-text">{phrase}</span>
                <span className="hk-key-mark" aria-hidden="true">
                  {isPicked ? <Loader2 size={15} className="hk-spin" /> : <Fingerprint size={15} />}
                </span>
              </button>
            );
          })}
        </div>

        <p className="hk-foot-note">
          <Lock size={12} /> Room {game.code} · nobody waits on you — lock a key and start hacking
        </p>
      </div>
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Lobby                                                                      */
/* -------------------------------------------------------------------------- */

function OperatorRow({ member, isHost, isMe }) {
  const name = member.name || member.username;
  return (
    <li className={`hk-operator ${isMe ? 'is-me' : ''}`}>
      <span className="hk-operator-avatar">{member.avatar || name.slice(0, 1).toUpperCase()}</span>
      <span className="hk-operator-name">
        {name}
        {isHost && <em className="hk-tag">HOST</em>}
        {isMe && <em className="hk-tag is-me">YOU</em>}
      </span>
      <span className={`hk-operator-key ${member.ready ? 'is-ok' : ''}`}>
        {member.ready ? 'KEY SET' : 'STANDBY'}
      </span>
    </li>
  );
}

function Lobby({ game, hacker, user, busy, action, copyCode, api, notify, socialOverview, refreshSocial }) {
  const [copied, setCopied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  const me = game.members?.find(m => m.username === user.username);
  const isSpectator = me?.role === 'spectator';
  const isHost = game.host === user.username;

  const players = (game.members || []).filter(m => (m.role || 'player') !== 'spectator');
  const spectators = (game.members || []).filter(m => m.role === 'spectator');
  const myIdentity = hacker.identity || {};

  async function handleCopy() {
    if (copyCode) await copyCode();
    else await copyTextReliably(game.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <HackerPage
      label="WAITING ROOM"
      right={
        <>
          {isHost && api && (
            <button
              type="button"
              className={`hk-chip-btn ${inviteOpen ? 'is-active' : ''}`}
              onClick={() => setInviteOpen(open => !open)}
            >
              <UserPlus size={14} />
              <span>Invite</span>
            </button>
          )}
          <ExitButton action={action} iconOnly />
        </>
      }
    >
      <div className="hk-lobby hk-screen-enter">
        <section className="hk-hero-card">
          <span className="hk-eyebrow">&gt; ACCESS CODE</span>
          <button type="button" className="hk-code" onClick={handleCopy} aria-label="Copy room code">
            <span className="hk-code-text">{(game.code || '').split('').join(' ')}</span>
            <span className="hk-code-copy">{copied ? <Check size={16} /> : <Copy size={16} />}</span>
          </button>
          <p className="hk-hint">
            {isHost
              ? '> Share this node code or invite friends below.'
              : '> Node connected. Standby for host deployment.'}
          </p>

          <dl className="hk-meta-grid">
            <div><dt>Theme</dt><dd><Terminal size={12} /> Hacker</dd></div>
            <div><dt>Topic</dt><dd>{game.topic}</dd></div>
            <div><dt>Level</dt><dd>{game.cefrLevel || game.difficulty}</dd></div>
            <div><dt>Duration</dt><dd>{game.duration} min</dd></div>
            <div><dt>Host</dt><dd>{game.host}{game.hostRole === 'spectator' ? ' (observing)' : ''}</dd></div>
            <div><dt>Operators</dt><dd>{players.length}</dd></div>
          </dl>
        </section>

        <section className="hk-card">
          <div className="hk-card-head">
            <h2><Users size={15} /> Operators ({players.length})</h2>
            <span className="hk-card-sub">
              {myIdentity.avatar ? `${myIdentity.avatar} ${myIdentity.name}` : `${players.length} connected`}
            </span>
          </div>
          <ul className="hk-operator-list">
            {players.map(member => (
              <OperatorRow
                key={member.username}
                member={member}
                isHost={member.username === game.host}
                isMe={member.username === user.username}
              />
            ))}
            {players.length === 0 && <li className="hk-empty">No operators connected yet.</li>}
          </ul>

          {spectators.length > 0 && (
            <>
              <div className="hk-card-head is-sub">
                <h2><Eye size={14} /> Observers ({spectators.length})</h2>
              </div>
              <ul className="hk-operator-list">
                {spectators.map(member => (
                  <li key={member.username} className="hk-operator">
                    <span className="hk-operator-avatar">{(member.name || member.username).slice(0, 1).toUpperCase()}</span>
                    <span className="hk-operator-name">{member.name || member.username}</span>
                    <span className="hk-operator-key">OBSERVER</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {isSpectator && (
            <p className="hk-note">
              <Eye size={14} /> Observer mode: live feed only, no questions or credits.
            </p>
          )}

          {!isHost && !isSpectator && (
            <p className="hk-note">
              <Loader2 size={14} className="hk-spin" /> Waiting for the host to launch the terminal run.
            </p>
          )}
        </section>

        {isHost && inviteOpen && api && (
          <section className="hk-card hk-invite">
            <div className="hk-card-head">
              <h2><Sparkles size={15} /> Challenge your friends</h2>
              <button type="button" className="hk-chip-btn is-icon" onClick={() => setInviteOpen(false)} aria-label="Close invite panel">
                <X size={14} />
              </button>
            </div>
            <ChallengeInvitePanel
              game={game}
              api={api}
              notify={notify}
              socialOverview={socialOverview}
              refreshSocial={refreshSocial}
            />
          </section>
        )}
      </div>

      {isHost && (
        <div className="hk-action-bar">
          <span className="hk-meta">
            <Lock size={13} /> Passphrases are chosen after the deploy timer finishes.
          </span>
          <button
            type="button"
            className="hk-btn hk-btn-primary hk-btn-wide"
            disabled={busy || players.length === 0}
            onClick={() => action('start')}
          >
            {busy ? <Loader2 size={16} className="hk-spin" /> : <PlayIcon size={16} />}
            Start hack session
          </button>
        </div>
      )}
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Countdown                                                                  */
/* -------------------------------------------------------------------------- */

function Countdown({ game }) {
  const serverNow = useServerNow(game);
  const seconds = Math.max(0, Math.ceil(((game.countdownDeadline || 0) - serverNow) / 1000));
  const progress = Math.min(100, Math.max(0, ((10 - seconds) / 10) * 100));
  return (
    <HackerPage label="DEPLOYING">
      <div className="hk-countdown hk-screen-enter">
        <span className="hk-eyebrow">&gt; INITIALIZING TERMINAL PORTAL</span>
        <div className="hk-countdown-num">{seconds}</div>
        <p className="hk-lede">{game.topic} · {game.duration} min · {game.cefrLevel || game.difficulty}</p>
        <div className="hk-progress"><span style={{ width: `${progress}%` }} /></div>
        <p className="hk-foot-note"><Lock size={12} /> Password portal opens when countdown reaches 0</p>
      </div>
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Separate Dedicated Mystery Box Page + Simplified Reveal + Hack Flow        */
/* -------------------------------------------------------------------------- */

function MysteryBoxPage({
  game,
  hacker,
  busy,
  action,
  onReleaseFinishHold,
}) {
  const [decryptingIndex, setDecryptingIndex] = useState(null);

  const boxes = hacker.boxes;
  const selected = boxes?.selected;
  const isRevealed = selected !== null && selected !== undefined && Boolean(boxes?.outcome);
  const outcome = boxes?.outcome || null;

  useEffect(() => {
    setDecryptingIndex(null);
  }, [boxes?.forCursor]);

  useEffect(() => {
    if (!isRevealed) setDecryptingIndex(null);
  }, [isRevealed]);

  async function pickBox(index) {
    if (busy || isRevealed || decryptingIndex !== null) return;
    setDecryptingIndex(index);
    const res = await action('hacker/select-box', { boxIndex: index });
    if (!res) setDecryptingIndex(null);
  }

  // 1. Before picking: Reference B "Choose an Output" + 3 square green "?" tiles
  if (!isRevealed) {
    return (
      <div className="hk-boxes-page hk-screen-enter">
        <h1 className="hk-boxes-title">Choose an Output</h1>
        <div className="hk-box-grid" role="group" aria-label="Choose an Output">
          {[0, 1, 2].map(index => {
            const isPicked = decryptingIndex === index;
            const isFaded = decryptingIndex !== null && !isPicked;
            return (
              <button
                key={index}
                type="button"
                className={`hk-box ${isPicked ? 'is-decrypting' : ''} ${isFaded ? 'is-faded' : ''}`}
                onClick={() => pickBox(index)}
                disabled={busy || decryptingIndex !== null}
                aria-label={`Output ${index + 1}`}
              >
                <span className="hk-box-q" aria-hidden="true">?</span>
              </button>
            );
          })}
        </div>
        <p className="hk-foot-note">
          {decryptingIndex !== null ? '> Decrypting output channel...' : '> Tap any output node to decrypt your reward.'}
        </p>
      </div>
    );
  }

  // 2. NOTHING outcome (10% chance)
  if (outcome?.kind === 'nothing') {
    return (
      <div className="hk-reveal-stage is-nothing hk-screen-enter">
        <div className="hk-reveal-art"><EmptyBoxNoiseSvg /></div>
        <h1 className="hk-reveal-word">NOTHING</h1>
        <p className="hk-reveal-credits is-zero">+0 CR</p>
        {game.status === 'finished' ? (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={onReleaseFinishHold}>
            View final ledger <ArrowRight size={16} />
          </button>
        ) : (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={() => action('next')}>
            Next question <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  // 3. HACK outcome with no eligible live target -> fizzled screen with exact server reason
  if (outcome?.kind === 'hack') {
    const reasonMsg = boxes?.hackReasonMessage || 'No eligible target connected. Exploit fizzled.';
    return (
      <div className="hk-reveal-stage is-hack hk-screen-enter">
        <div className="hk-reveal-art"><HackAngrySvg /></div>
        <h1 className="hk-reveal-word">HACK</h1>
        <p className="hk-lede">&gt; {reasonMsg}</p>
        {game.status === 'finished' ? (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={onReleaseFinishHold}>
            View final ledger <ArrowRight size={16} />
          </button>
        ) : (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={() => action('next')}>
            Next question <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  // 4. Simplified Credit / Multiplier Reveal (ONLY for genuine credit rewards > 0; never turn errors into +0 CR)
  const mult = Number(outcome?.multiplier) || 1;
  const gain = Number(boxes?.resolution?.gain ?? outcome?.credits ?? outcome?.base ?? 0);
  if (outcome?.kind !== 'credits' || !Number.isFinite(gain) || gain <= 0) {
    return (
      <div className="hk-reveal-stage hk-screen-enter">
        <div className="hk-hack-outcome is-denied">
          <AlertTriangle size={34} />
          <h2>REWARD ERROR</h2>
          <p className="hk-lede">&gt; Could not verify output channel. Retry or continue to next question.</p>
        </div>
        {game.status === 'finished' ? (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={onReleaseFinishHold}>
            View final ledger <ArrowRight size={16} />
          </button>
        ) : (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={() => action('next')}>
            Next question <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  const wordLabel = mult === 2
    ? 'DOUBLE'
    : mult === 3
      ? 'TRIPLE'
      : mult >= 4
        ? 'QUADRUPLE'
        : 'CREDITS';

  return (
    <div className="hk-reveal-stage hk-screen-enter">
      <div className="hk-reveal-art">
        {mult > 1 ? <BrainBotSvg /> : <CreditChipBotSvg />}
      </div>
      <h1 className="hk-reveal-word">{wordLabel}</h1>
      <p className="hk-reveal-credits">+{fmtCredits(gain)} CR</p>
      {game.status === 'finished' ? (
        <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={onReleaseFinishHold}>
          View final ledger <ArrowRight size={16} />
        </button>
      ) : (
        <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={() => action('next')}>
          Next question <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dedicated Full-Screen Hack Terminal Page (USER1)                           */
/* -------------------------------------------------------------------------- */

function HackTerminalPage({
  game,
  hacker,
  user,
  busy,
  action,
  skipIntro = false,
  onDone,
  onReleaseFinishHold,
}) {
  const hack = hacker.hack;
  const [phase, setPhase] = useState(() => {
    if (hack?.state === 'expired') return 'lost';
    if (hack?.state === 'resolved') return 'result';
    return skipIntro ? 'pick' : 'intro';
  });
  const [scanIndex, setScanIndex] = useState(0);
  const [lockedOptionId, setLockedOptionId] = useState(hack?.guessedOptionId || null);
  const [verifyMinDone, setVerifyMinDone] = useState(false);
  const [stolenCounter, setStolenCounter] = useState(0);
  const [rerouteSeconds, setRerouteSeconds] = useState(3);
  const doneSentRef = useRef(false);

  const players = (game.members || []).filter(m => (m.role || 'player') !== 'spectator' && m.username !== user.username);
  const scanPool = players.length > 0
    ? players.map(p => p.name || p.username)
    : ['NODE_ALPHA', 'CIPHER_02', 'PROXY_07'];

  const targetDisplay = hack?.targetName || hack?.target || 'UNKNOWN NODE';
  const isFinished = game.status === 'finished';

  useEffect(() => {
    doneSentRef.current = false;
    setLockedOptionId(hack?.guessedOptionId || null);
    setVerifyMinDone(false);
    setStolenCounter(0);
    setRerouteSeconds(3);
    if (hack?.state === 'expired') setPhase('lost');
    else if (hack?.state === 'resolved') setPhase('result');
    else setPhase(skipIntro ? 'pick' : 'intro');
  }, [hack?.id]);

  // Intro ("HACK") -> Target Scan -> Password Prompt
  useEffect(() => {
    if (!hack || hack.state !== 'pending') return undefined;
    if (isFinished) {
      setPhase('lost');
      return undefined;
    }
    if (phase === 'intro') {
      const t = setTimeout(() => setPhase('scan'), prefersReducedMotion() ? 50 : 550);
      return () => clearTimeout(t);
    }
    if (phase === 'scan') {
      const spin = setInterval(() => setScanIndex(i => (i + 1) % scanPool.length), 90);
      const t = setTimeout(() => {
        clearInterval(spin);
        setPhase('pick');
      }, prefersReducedMotion() ? 50 : 700);
      return () => {
        clearInterval(spin);
        clearTimeout(t);
      };
    }
    return undefined;
  }, [hack, hack?.state, phase, isFinished, scanPool.length]);

  // Handle session ending or target disconnecting mid-hack
  useEffect(() => {
    if (!hack) return;
    if (hack.state === 'expired' || (isFinished && hack.state === 'pending')) {
      setPhase('lost');
    }
  }, [hack, hack?.state, isFinished]);

  // Complete VERIFYING -> RESULT once BOTH >= 850ms elapsed AND server resolved
  useEffect(() => {
    if (phase !== 'verifying' || !hack) return undefined;
    if (hack.state === 'expired') {
      setPhase('lost');
      return undefined;
    }
    if (verifyMinDone && hack.state === 'resolved') {
      setPhase('result');
    }
    return undefined;
  }, [phase, verifyMinDone, hack, hack?.state]);

  // Brief "Connection lost" -> Final ledger
  useEffect(() => {
    if (phase !== 'lost') return undefined;
    const t = setTimeout(() => {
      if (isFinished) onReleaseFinishHold?.();
      else finishAndAdvance();
    }, prefersReducedMotion() ? 250 : 1200);
    return () => clearTimeout(t);
  }, [phase, isFinished]);

  // Trigger +N CR count-up and 3s auto-continue on RESULT
  useEffect(() => {
    if (phase !== 'result' || !hack || hack.state !== 'resolved') return undefined;
    const won = Boolean(hack.result?.success);
    if (won) {
      setStolenCounter(Number(hack.result?.transferred) || 0);
    }
    setRerouteSeconds(3);
    const interval = setInterval(() => {
      setRerouteSeconds(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    const autoTimer = setTimeout(() => {
      finishAndAdvance();
    }, prefersReducedMotion() ? 1200 : 3200);
    return () => {
      clearInterval(interval);
      clearTimeout(autoTimer);
    };
  }, [phase, hack?.id, hack?.state]);

  async function finishAndAdvance() {
    if (doneSentRef.current) return;
    doneSentRef.current = true;
    if (isFinished) {
      onDone?.();
      onReleaseFinishHold?.();
      return;
    }
    const res = await action('next');
    if (res) {
      onDone?.();
    } else {
      doneSentRef.current = false;
    }
  }

  async function handleChooseOption(optionId) {
    if (!hack || busy || lockedOptionId || hack.state !== 'pending') return;
    setLockedOptionId(optionId);
    setVerifyMinDone(false);
    setPhase('verifying');
    setTimeout(() => setVerifyMinDone(true), prefersReducedMotion() ? 100 : 850);
    const res = await action('hacker/hack/guess', { hackId: hack.id, optionId });
    if (!res) {
      setLockedOptionId(null);
      setVerifyMinDone(false);
      setPhase('pick');
    }
  }

  if (!hack) return null;

  if (phase === 'intro') {
    return (
      <div className="hk-reveal-stage is-hack hk-screen-enter">
        <div className="hk-reveal-art"><HackAngrySvg /></div>
        <h1 className="hk-reveal-word">HACK</h1>
      </div>
    );
  }

  if (phase === 'scan') {
    return (
      <div className="hk-hack-stage">
        <div className="hk-scan-box">
          <span className="hk-eyebrow">&gt; SCANNING LIVE NETWORK...</span>
          <div className="hk-scan-roulette">{scanPool[scanIndex % scanPool.length]}</div>
          <p className="hk-hint">Locking active target with live credits...</p>
        </div>
      </div>
    );
  }

  if (phase === 'lost') {
    return (
      <div className="hk-hack-stage">
        <div className="hk-hack-outcome is-denied">
          <AlertTriangle size={34} />
          <h2>CONNECTION LOST</h2>
          <p className="hk-lede">&gt; Session closed or node disconnected before key verified. 0 CR moved.</p>
        </div>
        {isFinished ? (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={() => { onDone?.(); onReleaseFinishHold?.(); }}>
            View final ledger <ArrowRight size={16} />
          </button>
        ) : (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={finishAndAdvance}>
            Next question <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  if (phase === 'verifying') {
    const selectedText = (hack.options || []).find(o => o.id === lockedOptionId)?.text || '';
    return (
      <div className="hk-hack-stage">
        <div className="hk-target-banner">
          <div className="hk-target-banner-id">
            <span className="hk-target-avatar">
              {hack.targetAvatar || String(targetDisplay || '?').slice(0, 1).toUpperCase()}
            </span>
            <div>
              <span className="hk-eyebrow">TARGET LOCKED</span>
              <div className="hk-target-name">{targetDisplay}</div>
            </div>
          </div>
          <span className="hk-hack-status is-live">VERIFYING</span>
        </div>

        <div className="hk-scan-box is-verifying">
          <span className="hk-eyebrow"><Loader2 size={14} className="hk-spin" /> VERIFYING ACCESS KEY...</span>
          <div className="hk-scan-roulette">{selectedText || 'DECRYPTING'}</div>
          <div className="hk-verify-bar" aria-hidden="true"><span /></div>
          <p className="hk-hint">&gt; Checking passphrase hash on {targetDisplay}...</p>
        </div>
      </div>
    );
  }

  if (phase === 'result' && hack.state === 'resolved') {
    const won = Boolean(hack.result?.success);
    const transferred = Math.max(0, Math.floor(Number(hack.result?.transferred) || 0));
    return (
      <div className="hk-hack-stage">
        <div className={`hk-hack-outcome ${won ? 'is-granted' : 'is-denied is-glitch'}`}>
          {won && transferred > 0 && (
            <span className="hk-fly-credits" aria-hidden="true">+{fmtCredits(transferred)} CR</span>
          )}
          {won ? <ShieldAlert size={36} /> : <X size={38} />}
          <h2>{won ? 'ACCESS GRANTED' : 'ACCESS DENIED'}</h2>
          {won ? (
            <>
              <span className="hk-outcome-tag is-ok">CREDITS STOLEN</span>
              <p className="hk-reveal-credits">+<RollingNumber value={stolenCounter} suffix=" CR" /></p>
              <p className="hk-lede">&gt; Transferred 90% live balance from {targetDisplay}.</p>
            </>
          ) : (
            <>
              <span className="hk-outcome-tag is-bad">0 CR CHANGED</span>
              <p className="hk-lede">
                &gt; Incorrect password. Breach rejected — Re-routing in {Math.max(1, rerouteSeconds)}...
              </p>
            </>
          )}
        </div>

        <div className="hk-reroute-track" aria-hidden="true">
          <span className={won ? 'is-ok' : 'is-bad'} />
        </div>

        {isFinished ? (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={() => { onDone?.(); onReleaseFinishHold?.(); }}>
            View final ledger <ArrowRight size={16} />
          </button>
        ) : (
          <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" disabled={busy} onClick={finishAndAdvance}>
            Next question <ArrowRight size={16} />
          </button>
        )}
      </div>
    );
  }

  // phase === 'pick'
  return (
    <div className="hk-hack-stage">
      <div className="hk-target-banner">
        <div className="hk-target-banner-id">
          <span className="hk-target-avatar">
            {hack.targetAvatar || String(targetDisplay || '?').slice(0, 1).toUpperCase()}
          </span>
          <div>
            <span className="hk-eyebrow">TARGET LOCKED</span>
            <div className="hk-target-name">{targetDisplay}</div>
          </div>
        </div>
        <span className="hk-hack-status is-live">BREACH OPEN</span>
      </div>

      <div className="hk-terminal-prompt" aria-live="polite">
        <div>&gt; TARGET LOCKED: {targetDisplay}</div>
        <div>&gt; Enter access key. Choose the correct password:</div>
      </div>

      <div className="hk-guess-list" role="radiogroup" aria-label="Target password options">
        {(hack.options || []).map(option => (
          <button
            key={option.id}
            type="button"
            className="hk-guess"
            disabled={busy || Boolean(lockedOptionId)}
            onClick={() => handleChooseOption(option.id)}
          >
            <span className="hk-key-text">{option.text}</span>
            <Fingerprint size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Defense mini-game                                                          */
/* -------------------------------------------------------------------------- */

function DefenseOverlay({ defense, serverNow, credits, action, onDismiss }) {
  const challenge = defense.challenge || {};
  const type = challenge.type || defense.prompt;
  const durationMs = Math.max(1000, Number(defense.durationMs) || 15000);
  const [tapped, setTapped] = useState([]);
  const [phase, setPhase] = useState('show');
  const [sent, setSent] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [nowLocal, setNowLocal] = useState(() => serverNow);
  const expiredSentRef = useRef(false);

  const serverOffset = serverNow - Date.now();
  const remainingMs = Math.max(0, (defense.deadlineAt || 0) - nowLocal);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const pct = Math.min(1, Math.max(0, remainingMs / durationMs));
  const attackerDisplay = defense.attackerName || defense.attacker || 'UNKNOWN';
  const stolen = Math.max(0, Math.floor(Number(defense.stolenAmount) || 0));

  useEffect(() => {
    setTapped([]);
    setSent(false);
    setFeedback('');
    setPhase('show');
    expiredSentRef.current = false;
  }, [defense.id]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowLocal(Date.now() + serverOffset);
    }, 100);
    return () => clearInterval(id);
  }, [serverOffset]);

  useEffect(() => {
    if (remainingMs <= 0 && !expiredSentRef.current) {
      expiredSentRef.current = true;
      onDismiss?.(defense.id);
      action('hacker/hack/defend', { hackId: defense.id, expired: true });
    }
  }, [remainingMs, defense.id]);

  useEffect(() => {
    if (type !== 'memory_sequence') {
      setPhase('input');
      return undefined;
    }
    const id = setTimeout(() => setPhase('input'), Math.max(600, Number(challenge.showMs) || 1600));
    return () => clearTimeout(id);
  }, [defense.id, type, challenge.showMs]);

  async function submit(answer) {
    if (sent) return;
    setSent(true);
    setFeedback('');
    const res = await action('hacker/hack/defend', { hackId: defense.id, answer });
    if (res?.hackerDefenseFeedback === 'incorrect') {
      setSent(false);
      setTapped([]);
      setFeedback('> Incorrect sequence — try again!');
    } else if (!res) {
      setSent(false);
      setFeedback('> Network error — tap again.');
    }
  }

  function pushNumber(value, expectedLength) {
    if (sent) return;
    setFeedback('');
    setTapped(prev => {
      const next = [...prev, value];
      if (next.length >= expectedLength) submit(next);
      return next;
    });
  }

  return (
    <div className="hk-overlay is-intrusion" role="dialog" aria-modal="true" aria-label="Intrusion alert">
      <div className="hk-overlay-card">
        <header className="hk-overlay-head">
          <span className="hk-eyebrow is-alert"><ShieldAlert size={15} /> INTRUSION DETECTED</span>
          <span className="hk-intrusion-timer">{remainingSec}s</span>
        </header>

        <div className="hk-intrusion-banner">
          <h2 className="hk-intrusion-by">HACKED BY {attackerDisplay}</h2>
          <div className="hk-intrusion-metrics">
            <span className="hk-intrusion-stolen">-{fmtCredits(stolen)} CR STOLEN</span>
            <span className="hk-intrusion-bal">BALANCE: <RollingNumber value={credits} suffix=" CR" /></span>
          </div>
          <div className="hk-intrusion-progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${pct})` }} />
          </div>
        </div>

        <h3 className="hk-overlay-title">{defense.prompt}</h3>

        {type === 'number_sequence' && (
          <div className="hk-tile-grid">
            {(challenge.tiles || []).map(number => (
              <button
                key={number}
                type="button"
                className={`hk-tile ${tapped.includes(number) ? 'is-used' : ''}`}
                onClick={() => pushNumber(number, (challenge.tiles || []).length)}
                disabled={sent || tapped.includes(number)}
              >
                {number}
              </button>
            ))}
          </div>
        )}

        {type === 'memory_sequence' && (
          <>
            <div className={`hk-memory ${phase === 'show' ? 'is-showing' : 'is-hidden'}`}>
              {(challenge.sequence || []).map((digit, index) => (
                <span key={`${digit}-${index}`} className="hk-memory-digit">
                  {phase === 'show' ? digit : '•'}
                </span>
              ))}
            </div>
            <div className="hk-keypad">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(digit => (
                <button
                  key={digit}
                  type="button"
                  className="hk-key"
                  onClick={() => pushNumber(digit, (challenge.sequence || []).length)}
                  disabled={sent || phase === 'show'}
                >
                  {digit}
                </button>
              ))}
            </div>
            <div className="hk-memory-echo">
              {tapped.map((digit, index) => <span key={index}>{digit}</span>)}
            </div>
          </>
        )}

        {type === 'pattern_recognition' && (
          <>
            <div className="hk-pattern">
              {(challenge.terms || []).map((term, index) => (
                <span key={index} className="hk-pattern-term">
                  {term}
                  {index < (challenge.terms || []).length - 1 && <i>,</i>}
                </span>
              ))}
              <span className="hk-pattern-term is-next">?</span>
            </div>
            <div className="hk-pattern-options">
              {(challenge.options || []).map(option => (
                <button
                  key={option}
                  type="button"
                  className="hk-btn hk-btn-primary"
                  onClick={() => submit(option)}
                  disabled={sent}
                >
                  {option}
                </button>
              ))}
            </div>
          </>
        )}

        {feedback && <p className="hk-overlay-feedback">{feedback}</p>}
        <p className="hk-overlay-foot">
          {sent ? '> Validating firewall trace...' : `> Solve to clear alert (${remainingSec}s remaining)`}
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Leaderboard (floating from header trophy icon)                             */
/* -------------------------------------------------------------------------- */

function LeaderboardSheet({ board, user, onClose }) {
  return (
    <div className="hk-sheet-backdrop" onClick={onClose} role="presentation">
      <section
        className="hk-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Live leaderboard"
        onClick={event => event.stopPropagation()}
      >
        <header className="hk-sheet-head">
          <h2><Trophy size={15} /> Live balances</h2>
          <button type="button" className="hk-chip-btn is-icon" onClick={onClose} aria-label="Close leaderboard">
            <X size={15} />
          </button>
        </header>
        <ol className="hk-sheet-list">
          {board.map((entry, index) => (
            <li key={entry.username} className={`hk-sheet-row ${entry.username === user.username ? 'is-me' : ''}`}>
              <span className="hk-sheet-rank">{String(index + 1).padStart(2, '0')}</span>
              <span className="hk-sheet-avatar">{entry.avatar || (entry.name || entry.username).slice(0, 1).toUpperCase()}</span>
              <span className="hk-sheet-name">{entry.name || entry.username}</span>
              <span className="hk-sheet-credits"><RollingNumber value={entry.credits} suffix=" CR" /></span>
            </li>
          ))}
          {board.length === 0 && <li className="hk-empty">No operators yet.</li>}
        </ol>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Gameplay + Box Page Routing                                                */
/* -------------------------------------------------------------------------- */

function Play({
  game,
  hacker,
  user,
  busy,
  action,
  onRewardHoldChange,
  onReleaseFinishHold,
}) {
  const serverNow = useServerNow(game);
  const [choice, setChoice] = useState(null);
  const [stage, setStage] = useState('question'); // 'question' | 'boxes'
  const [activeHackId, setActiveHackId] = useState(null);
  const [skipHackIntro, setSkipHackIntro] = useState(false);
  const [dismissedDefenseId, setDismissedDefenseId] = useState(null);
  const [boardOpen, setBoardOpen] = useState(false);

  const answered = Boolean(game.answer);
  const isCorrect = answered && (game.answer?.isCorrect || game.answer?.selected === game.answer?.correct);
  const boxes = hacker.boxes;
  const boxesCurrent = Boolean(boxes && boxes.current);
  const boxesAvailable = Boolean(isCorrect && boxesCurrent && boxes.available);
  const boxesSelected = Boolean(boxesCurrent && boxes.selected !== null && boxes.selected !== undefined);
  const hack = hacker.hack;
  const hackActive = Boolean(hack && boxesCurrent && boxes.hackId && boxes.hackId === hack.id);
  const hackPending = Boolean(hack?.state === 'pending');
  const inHackFlow = Boolean(hack && (hack.state === 'pending' || activeHackId === hack.id));
  const defense = hacker.defense && hacker.defense.id !== dismissedDefenseId ? hacker.defense : null;
  const board = game.hackerLeaderboard || [];
  const myRank = board.findIndex(entry => entry.username === user.username) + 1;

  // Reset question UI cleanly when advancing to a new cursor
  useEffect(() => {
    setChoice(null);
    setStage('question');
    setActiveHackId(null);
    setSkipHackIntro(false);
  }, [game.index]);

  // Enter dedicated HackTerminalPage immediately when a HACK box starts or restores
  useEffect(() => {
    if (hackActive && hackPending && activeHackId !== hack.id) {
      setSkipHackIntro(stage !== 'boxes');
      setActiveHackId(hack.id);
    } else if (hackPending && activeHackId !== hack.id) {
      setSkipHackIntro(true);
      setActiveHackId(hack.id);
    }
  }, [hackActive, hackPending, hack?.id, activeHackId, stage]);

  useEffect(() => {
    if (hacker.defense?.id && hacker.defense.id !== dismissedDefenseId) {
      setDismissedDefenseId(null);
    }
  }, [hacker.defense?.id]);

  // Keep player on the dedicated box/hack page if timer expires mid-reveal or mid-hack
  useEffect(() => {
    const inReward = stage === 'boxes' || boxesSelected || inHackFlow;
    onRewardHoldChange?.(Boolean(inReward && (game.status !== 'finished' || stage === 'boxes' || boxesSelected || inHackFlow)));
  }, [stage, boxesSelected, inHackFlow, game.status, onRewardHoldChange]);

  // If the page reloads while a box or hack is already selected for this cursor, jump right to it
  useEffect(() => {
    if (boxesSelected && !inHackFlow) {
      setStage('boxes');
    }
  }, [boxesSelected, inHackFlow]);

  const defenseElement = defense ? (
    <DefenseOverlay
      defense={defense}
      serverNow={serverNow}
      credits={hacker.credits}
      action={action}
      onDismiss={id => setDismissedDefenseId(id)}
    />
  ) : null;

  const hudRight = (
    <>
      <span className="hk-credit-chip"><Zap size={13} /> <RollingNumber value={hacker.credits} suffix=" CR" /></span>
      <Clock endsAt={game.endsAt} serverNow={serverNow} />
      <button
        type="button"
        className="hk-chip-btn is-icon"
        onClick={() => setBoardOpen(true)}
        aria-label={`Open leaderboard, you are rank ${myRank || board.length}`}
      >
        <Trophy size={15} />
      </button>
      <ExitButton action={action} iconOnly />
    </>
  );

  if (inHackFlow) {
    return (
      <HackerPage label="HACK TERMINAL" right={hudRight}>
        {defense && (
          <div className="hk-intrusion-mini" role="status">
            <ShieldAlert size={14} />
            <span>
              INTRUSION: -{fmtCredits(defense.stolenAmount)} CR by {defense.attackerName || defense.attacker}
            </span>
          </div>
        )}
        <HackTerminalPage
          game={game}
          hacker={hacker}
          user={user}
          busy={busy}
          action={action}
          skipIntro={skipHackIntro}
          onDone={() => setActiveHackId(null)}
          onReleaseFinishHold={onReleaseFinishHold}
        />
        {boardOpen && <LeaderboardSheet board={board} user={user} onClose={() => setBoardOpen(false)} />}
      </HackerPage>
    );
  }

  if (stage === 'boxes' && boxesCurrent) {
    return (
      <HackerPage label={null} right={hudRight}>
        <MysteryBoxPage
          game={game}
          hacker={hacker}
          busy={busy}
          action={action}
          onReleaseFinishHold={onReleaseFinishHold}
        />
        {defenseElement}
        {boardOpen && <LeaderboardSheet board={board} user={user} onClose={() => setBoardOpen(false)} />}
      </HackerPage>
    );
  }

  return (
    <HackerPage label={null} right={hudRight}>
      <div className="hk-stage hk-screen-enter">
        <div className="hk-stage-head">
          <span className="hk-eyebrow">&gt; {game.topic} · {game.cefrLevel || game.difficulty}</span>
          <span className="hk-stage-stats">
            {hacker.stats.correct} correct · {hacker.stats.hackSucceeded} hacks
          </span>
        </div>

        <div className="hk-prompt-wrap">
          <h1 className="hk-prompt">{game.question?.prompt}</h1>
        </div>

        <div className="hk-answers" role="radiogroup" aria-label="Answer choices">
          {(game.question?.options || []).map((option, index) => {
            const selected = game.answer?.selected === index || (game.answer?.selected === undefined && choice === index);
            const correct = answered && game.answer?.correct === index;
            const wrong = answered && selected && !correct;
            let stateClass = '';
            if (answered) {
              if (correct) stateClass = 'is-correct';
              else if (wrong) stateClass = 'is-wrong';
              else stateClass = 'is-muted';
            } else if (choice === index) stateClass = 'is-selected';
            return (
              <button
                key={`${game.index}-${index}`}
                type="button"
                role="radio"
                aria-checked={choice === index}
                className={`hk-answer ${stateClass}`}
                disabled={busy || answered}
                onClick={() => setChoice(index)}
              >
                <span className="hk-answer-key">{String.fromCharCode(65 + index)}</span>
                <span className="hk-answer-text">{option}</span>
                {correct && <Check size={16} strokeWidth={3} />}
                {wrong && <X size={16} strokeWidth={3} />}
              </button>
            );
          })}
        </div>

        {!answered && (
          <button
            type="button"
            className="hk-btn hk-btn-primary hk-btn-wide"
            disabled={busy || choice === null}
            onClick={() => action('answer', { index: game.index, questionId: game.question?.id, choice })}
          >
            {busy ? <Loader2 size={16} className="hk-spin" /> : <ArrowRight size={16} />}
            Transmit answer
          </button>
        )}

        {answered && (
          <div className={`hk-feedback ${isCorrect ? 'is-ok' : 'is-bad'}`}>
            <strong>{isCorrect ? '> CORRECT — REWARD CHANNEL OPEN' : '> ACCESS ERROR — NO REWARD THIS ROUND'}</strong>
            {game.answer?.explanation && <span>{game.answer.explanation}</span>}
          </div>
        )}

        {answered && (
          <div className="hk-stage-foot">
            <span className="hk-meta">
              <Shield size={13} /> Hacks: {hacker.stats.hackAttempted} · defended {hacker.stats.defenseSuccesses}
            </span>
            {isCorrect && boxesAvailable ? (
              <button
                type="button"
                className="hk-btn hk-btn-primary"
                onClick={() => setStage('boxes')}
              >
                Continue to rewards <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="hk-btn hk-btn-primary"
                disabled={busy}
                onClick={() => action('next')}
              >
                Next question <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      {defenseElement}
      {boardOpen && <LeaderboardSheet board={board} user={user} onClose={() => setBoardOpen(false)} />}
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Spectator                                                                  */
/* -------------------------------------------------------------------------- */

function Spectate({ game, action }) {
  const serverNow = useServerNow(game);
  const board = game.hackerLeaderboard || [];
  return (
    <HackerPage
      label="OBSERVER MODE"
      right={<><Clock endsAt={game.endsAt} serverNow={serverNow} /><ExitButton action={action} iconOnly /></>}
    >
      <div className="hk-stage hk-screen-enter">
        <span className="hk-eyebrow">&gt; LIVE FEED</span>
        <h1 className="hk-prompt is-small">{game.topic}</h1>
        <p className="hk-lede">
          {game.activePlayerCount} operators · {game.duration} min session. Observers never earn credits,
          answer questions or appear on the leaderboard.
        </p>
        <section className="hk-card">
          <div className="hk-card-head">
            <h2><Trophy size={15} /> Live balances</h2>
            <span className="hk-card-sub">{board.length} operators</span>
          </div>
          <ol className="hk-sheet-list">
            {board.map((entry, index) => (
              <li key={entry.username} className="hk-sheet-row">
                <span className="hk-sheet-rank">{String(index + 1).padStart(2, '0')}</span>
                <span className="hk-sheet-avatar">{entry.avatar || (entry.name || entry.username).slice(0, 1).toUpperCase()}</span>
                <span className="hk-sheet-name">{entry.name || entry.username}</span>
                <span className="hk-sheet-credits"><RollingNumber value={entry.credits} suffix=" CR" /></span>
              </li>
            ))}
            {board.length === 0 && <li className="hk-empty">No operators yet.</li>}
          </ol>
        </section>
      </div>
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

function Results({ game, user, hacker, action }) {
  const board = game.hackerLeaderboard || [];
  const me = game.members?.find(m => m.username === user.username);
  const isSpectator = me?.role === 'spectator';
  const myRank = isSpectator ? null : board.findIndex(entry => entry.username === user.username) + 1;
  const winner = board[0] || null;
  const winnerName = winner ? (winner.name || winner.username) : null;

  return (
    <HackerPage label="SESSION CLOSED">
      <div className="hk-stage hk-screen-enter">
        <span className="hk-eyebrow">&gt; FINAL STANDINGS</span>
        <h1 className="hk-display is-small">
          {winnerName ? `${winnerName} owned the network` : 'Session complete'}
        </h1>
        <p className="hk-lede">{game.topic} · {game.cefrLevel || game.difficulty} · {game.duration} min</p>

        {winner && (
          <section className="hk-winner hk-podium">
            <div className="hk-podium-avatar-wrap">
              <span className="hk-winner-avatar">{winner.avatar || winnerName.slice(0, 1).toUpperCase()}</span>
            </div>
            <div className="hk-podium-block">
              <div className="hk-podium-plate">
                <strong className="hk-winner-name">{winnerName}</strong>
              </div>
              <span className="hk-winner-credits"><RollingNumber value={winner.credits} suffix=" CR" /></span>
              <span className="hk-podium-place">1<sup>st</sup></span>
            </div>
          </section>
        )}

        {!isSpectator && (
          <div className="hk-result-strip">
            <div>
              <span className="hk-result-label">YOUR RANK</span>
              <b>{myRank ? `#${myRank}` : '—'}</b>
            </div>
            <div>
              <span className="hk-result-label">FINAL CREDITS</span>
              <b><RollingNumber value={hacker.credits} /></b>
            </div>
            <div>
              <span className="hk-result-label">CORRECT</span>
              <b><RollingNumber value={hacker.stats.correct} /></b>
            </div>
            <div>
              <span className="hk-result-label">HACKS</span>
              <b><RollingNumber value={hacker.stats.hackSucceeded} /></b>
            </div>
          </div>
        )}

        <section className="hk-card">
          <div className="hk-card-head">
            <h2><Trophy size={15} /> Hacker leaderboard</h2>
            <span className="hk-card-sub">Ranked by credits</span>
          </div>

          <ol className="hk-standings">
            {board.map((entry, index) => {
              const name = entry.name || entry.username;
              const isMe = entry.username === user.username;
              return (
                <li key={entry.username} className={`hk-stand-row ${isMe ? 'is-me' : ''}`}>
                  <span className={`hk-stand-rank ${index === 0 ? 'is-first' : ''}`}>{index + 1}</span>
                  <span className="hk-stand-avatar">{entry.avatar || name.slice(0, 1).toUpperCase()}</span>
                  <span className="hk-stand-main">
                    <span className="hk-stand-name">
                      {name}
                      {entry.username === game.host && <em className="hk-tag">HOST</em>}
                      {isMe && <em className="hk-tag is-me">YOU</em>}
                    </span>
                    <span className="hk-stand-sub">
                      {entry.correct} correct · {entry.hackSuccess} hacks · {entry.defenseSuccess} defended
                    </span>
                  </span>
                  <span className="hk-stand-credits"><RollingNumber value={entry.credits} suffix=" CR" /></span>
                </li>
              );
            })}
            {board.length === 0 && <li className="hk-empty">No operators were ranked.</li>}
          </ol>

          {isSpectator && (
            <p className="hk-note"><Eye size={13} /> You observed this session and are not ranked.</p>
          )}
        </section>

        <button type="button" className="hk-btn hk-btn-primary hk-btn-wide" onClick={() => action('leave')}>
          <ArrowLeft size={16} /> Back to Play
        </button>
      </div>
    </HackerPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Router                                                                     */
/* -------------------------------------------------------------------------- */

export function HackerRoom({
  game,
  user,
  busy,
  action,
  actionError,
  onRetryAction,
  onClearActionError,
  copyCode,
  api,
  notify,
  socialOverview,
  refreshSocial,
}) {
  const [holdForReveal, setHoldForReveal] = useState(false);
  const [ledgerReleased, setLedgerReleased] = useState(false);

  const hacker = game.hacker || {
    credits: 0,
    identity: { name: null, avatar: null, set: false },
    passwordChoices: [],
    passwordSelected: false,
    stats: { correct: 0, incorrect: 0, answered: 0, hackAttempted: 0, hackSucceeded: 0, hackFailed: 0, defenseSuccesses: 0, defenseFailures: 0 },
    boxes: null,
    hack: null,
    defense: null,
  };

  useEffect(() => {
    setHoldForReveal(false);
    setLedgerReleased(false);
  }, [game.code]);

  const me = game.members?.find(m => m.username === user.username);
  const isSpectator = me?.role === 'spectator';
  const identity = hacker.identity || { name: null, avatar: null, set: false };
  const identityName = identity.name || me?.name || me?.username || user.username;

  let content = null;

  // 1. Identity (players only): nickname, then operator icon.
  if (!isSpectator && !identity.name) {
    content = <IdentityNameScreen game={game} user={user} hacker={{ ...hacker, identity }} busy={busy} action={action} />;
  } else if (!isSpectator && !identity.avatar) {
    content = (
      <IdentityAvatarScreen
        game={game}
        user={user}
        hacker={{ ...hacker, identity: { ...identity, name: identityName } }}
        busy={busy}
        action={action}
      />
    );
  } else if (game.status === 'waiting') {
    content = (
      <Lobby
        game={game}
        hacker={{ ...hacker, identity }}
        user={user}
        busy={busy}
        action={action}
        copyCode={copyCode}
        api={api}
        notify={notify}
        socialOverview={socialOverview}
        refreshSocial={refreshSocial}
      />
    );
  } else if (game.status === 'countdown' || game.status === 'starting') {
    content = <Countdown game={game} />;
  } else if (!isSpectator && !hacker.passwordSelected && (hacker.passwordChoices || []).length > 0) {
    content = <PasswordGate game={game} hacker={hacker} busy={busy} action={action} />;
  } else {
    const activeReveal = Boolean(
      !isSpectator
      && !ledgerReleased
      && holdForReveal
      && (
        hacker.hack?.state === 'pending'
        || hacker.hack?.state === 'expired'
        || (hacker.boxes?.current && hacker.boxes?.selected !== null && hacker.boxes?.selected !== undefined)
      )
    );
    if (game.status === 'finished' && !activeReveal) {
      content = <Results game={game} user={user} hacker={hacker} action={action} />;
    } else if (isSpectator) {
      content = <Spectate game={game} action={action} />;
    } else {
      content = (
        <Play
          game={game}
          user={user}
          hacker={hacker}
          busy={busy}
          action={action}
          onRewardHoldChange={setHoldForReveal}
          onReleaseFinishHold={() => setLedgerReleased(true)}
        />
      );
    }
  }

  return (
    <HackerActionErrorContext.Provider value={{ actionError, onRetryAction, onClearActionError, busy }}>
      {content}
    </HackerActionErrorContext.Provider>
  );
}

export default HackerRoom;
