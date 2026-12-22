import React, { useEffect, useState } from 'react';
import { DIMENSIONS } from '../game/world/Dimensions';
import { Btn, TextInput, Cycle, Toggle, Confirm } from './components';
import { store, useStore } from './store';
import { SaveManager, type WorldSummary } from '../game/save/SaveManager';
import { t, settings } from '../game/core/Settings';
import { MARKET_LANGUAGES, MARKET_LANGUAGE_CODES, mt } from './market-i18n';
import type { Difficulty, GameMode, WorldType } from '../game/core/types';
import { createWorld, joinServer, loadWorld } from './session';
import { Logo } from './Logo';
import { fullscreenSupported, toggleFullscreen } from './fullscreen';
import { GAME_TITLE, GAME_VERSION } from '../game/core/brand';

export const GAME_NAME = GAME_TITLE;
export const VERSION = `${GAME_TITLE} ${GAME_VERSION}`;

// `localStorage` itself throws (SecurityError) when site data is blocked — e.g. third-party-cookie /
// "block all cookies" settings, or a sandboxed embed. Settings and saves already guard every access;
// the server address remembered by the Multiplayer screen must do the same, or simply opening that
// menu would throw during render and replace the UI with the error boundary.
const LAST_SERVER_KEY = 'fable.lastServer';
function readLastServer(): string {
  // The canonical copy lives in Settings (Multiplayer Settings shows/edits it); the legacy
  // localStorage key is only a fallback for profiles saved before the field existed.
  if (settings.value.lastServer) return settings.value.lastServer;
  try { return localStorage.getItem(LAST_SERVER_KEY) ?? ''; } catch { return ''; }
}
function writeLastServer(value: string): void {
  try { settings.set('lastServer', value); } catch { /* settings store guards its own storage */ }
  try { localStorage.setItem(LAST_SERVER_KEY, value); } catch { /* the address just is not remembered */ }
}

interface SavedFriendServer { id: string; name: string; address: string }
const FRIENDS_KEY = 'fable.friends';
function readFriends(): SavedFriendServer[] {
  try {
    const raw = localStorage.getItem(FRIENDS_KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((friend): friend is SavedFriendServer => !!friend && typeof friend === 'object' &&
      typeof friend.id === 'string' && typeof friend.name === 'string' && typeof friend.address === 'string')
      .slice(0, 100);
  } catch { return []; }
}
function writeFriends(friends: SavedFriendServer[]): boolean {
  try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends)); return true; }
  catch { return false; }
}

export function MainMenu() {
  const error = useStore((s) => s.error);
  return (
    <div className="menu-screen title-menu-screen">
      <div className="menu-center main-menu title-main-menu">
        <div className="title-logo-wrap">
          <Logo text="FABLE" className="logo fable-wordmark" animated />
          <span className="logo-sub">BROWSER EDITION</span>
        </div>
        {error && <div className="menu-error" onClick={() => store.set({ error: null })}>{error}</div>}
        <nav className="main-menu-actions" aria-label="Primary menu">
          <Btn onClick={() => store.goto('singleplayer')}>{t('singleplayer')}</Btn>
          <Btn onClick={() => store.goto('multiplayer')}>{t('multiplayer')}</Btn>
          <Btn onClick={() => store.goto('realms')}>{t('realms')}</Btn>
          <Btn onClick={() => store.goto('marketplace')}>{mt('marketplace')}</Btn>
        </nav>
        <nav className="main-menu-shortcuts" aria-label="Quick settings, social, and display">
          <Btn className="mc-btn-icon" onClick={() => store.gotoSettings('character')} aria-label="Character" title="Character">
            <CharacterIcon />
          </Btn>
          <Btn className="mc-btn-icon" onClick={() => store.goto('language')} aria-label={t('language')} title={t('language')}>
            <GlobeIcon />
          </Btn>
          <Btn className="mc-btn-icon" onClick={() => store.gotoSettings('accessibility')} aria-label={t('accessibility_btn')} title={t('accessibility_btn')}>
            <AccessibilityIcon />
          </Btn>
          <Btn className="mc-btn-icon" onClick={() => store.goto('friends')} aria-label={t('friends')} title={t('friends')}>
            <FriendsIcon />
          </Btn>
          {fullscreenSupported() && (
            <Btn className="mc-btn-icon" onClick={() => { void toggleFullscreen(); }} aria-label="Fullscreen" title="Fullscreen">
              <FullscreenIcon />
            </Btn>
          )}
        </nav>
        <div className="main-menu-bottom">
          <Btn onClick={() => store.gotoSettings('main')}>{t('options')}</Btn>
          <Btn onClick={quitGame}>{t('quit')}</Btn>
        </div>
        <div className="menu-footer"><span>{VERSION}</span><span>FABLE · A voxel adventure for the browser</span></div>
      </div>
    </div>
  );
}

/** Browsers only let a page close itself if it opened the tab; otherwise tell the player how to leave. */
function quitGame(): void {
  try { window.close(); } catch { /* browsers may reject closing a tab they did not open */ }
  window.setTimeout(() => {
    if (!window.closed) store.set({ error: 'Your browser blocked closing this tab. Close the tab to quit the game.' });
  }, 150);
}

function FullscreenIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M2 6V2h4 M10 2h4v4 M14 10v4h-4 M6 14H2v-4" fill="none" stroke="#e8e8e8" strokeWidth="2" />
    </svg>
  );
}

function CharacterIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="4" height="5" fill="#e8e8e8" />
      <rect x="5" y="2" width="1" height="3" fill="#a0a0a0" />
      <rect x="10" y="2" width="1" height="3" fill="#a0a0a0" />
      <rect x="4" y="7" width="8" height="6" fill="#e8e8e8" />
      <rect x="3" y="8" width="1" height="4" fill="#a0a0a0" />
      <rect x="12" y="8" width="1" height="4" fill="#a0a0a0" />
      <rect x="5" y="13" width="2" height="2" fill="#e8e8e8" />
      <rect x="9" y="13" width="2" height="2" fill="#e8e8e8" />
    </svg>
  );
}

function AccessibilityIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="4" height="4" fill="#e8e8e8" />
      <rect x="3" y="6" width="10" height="2" fill="#e8e8e8" />
      <rect x="7" y="7" width="2" height="4" fill="#e8e8e8" />
      <rect x="4" y="9" width="2" height="5" fill="#e8e8e8" />
      <rect x="10" y="9" width="2" height="5" fill="#e8e8e8" />
      <rect x="2" y="5" width="2" height="2" fill="#a0a0a0" />
      <rect x="12" y="5" width="2" height="2" fill="#a0a0a0" />
    </svg>
  );
}

function FriendsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="3" y="1" width="4" height="4" fill="#e8e8e8" />
      <rect x="10" y="3" width="4" height="4" fill="#a0a0a0" />
      <rect x="1" y="6" width="9" height="7" fill="#e8e8e8" />
      <rect x="8" y="8" width="7" height="6" fill="#a0a0a0" />
      <rect x="3" y="13" width="2" height="2" fill="#e8e8e8" />
      <rect x="11" y="14" width="2" height="1" fill="#a0a0a0" />
    </svg>
  );
}

/** 16x16 pixel globe, like the language button on the title screen. */
function GlobeIcon() {
  const rows = [
    '.....XXXXXX.....', '...XXggggggXX...', '..XgggbbgggggX..', '.XggbbbbbggggbX.', '.XgbbbbbbgggbbX.', 'XggbbbbbggggbbbX', 'XgggbbbggggbbbbX', 'XggggggggggbbggX',
    'XgggggggbbbbgggX', 'XggggggbbbbbbggX', 'XgggggbbbbbbgggX', '.XggggbbbbbgggX.', '.XgggggbbbggggX.', '..XgggggggggXX..', '...XXggggggXX...', '.....XXXXXX.....',
  ];
  const col: Record<string, string> = { X: '#1b1b1b', g: '#3fa34d', b: '#3c7bd8' };
  const rects: string[] = [];
  rows.forEach((r, y) => { for (let x = 0; x < 16; x++) if (col[r[x]]) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${col[r[x]]}"/>`); });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  return <img alt="" draggable={false} width={20} height={20} src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} />;
}

function fmtPlayTime(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function SinglePlayer() {
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  // worlds arrive sorted newest-first; pre-select the most recent so "Play Selected World" is ready
  const refresh = () => SaveManager.list().then((list) => { setWorlds(list); setSelected((cur) => cur ?? list[0]?.id ?? null); });
  useEffect(() => { refresh(); }, []);
  const sel = worlds?.find((w) => w.id === selected);

  const play = async (id: string) => { if (busy) return; setBusy(true); await loadWorld(id); setBusy(false); };

  if (confirmDelete && sel) {
    return <Confirm title={`${t('delete')} '${sel.name}'?`} text="This world will be lost forever! (A long time!)" yes={t('delete')} no={t('cancel')}
      onYes={async () => { await SaveManager.delete(sel.id); setConfirmDelete(false); setSelected(null); refresh(); }} onNo={() => setConfirmDelete(false)} />;
  }

  return (
    <div className="menu-screen dirt-bg list-screen">
      <div className="menu-header">{t('select_world')}</div>
      <div className="world-list-wrap">
      <div className="world-list">
        {worlds === null && <div className="menu-text muted">{t('loading')}</div>}
        {worlds?.length === 0 && <div className="menu-text muted">{t('no_worlds')}</div>}
        {worlds?.map((w) => (
          <div key={w.id} className={'world-entry' + (selected === w.id ? ' world-selected' : '')} onClick={() => setSelected(w.id)} onDoubleClick={() => play(w.id)}>
            <div className="world-icon">{w.preview ? <img src={w.preview} alt="" draggable={false} /> : <div className="world-icon-blank" />}</div>
            <div className="world-info">
              <div className={'world-name' + (w.mode === 'hardcore' ? ' hc' : '')}>{w.name}</div>
              <div className="world-meta">{t('last_played')}: {new Date(w.lastPlayed).toLocaleString()} · {t(w.mode)} · {t(w.difficulty)}</div>
              <div className="world-meta muted">{t('seed')}: {w.seedText} · Day {w.day + 1} · {fmtPlayTime(w.playTime)} · {w.worldType}</div>
            </div>
          </div>
        ))}
      </div>
      </div>
      {renaming && sel && (
        <div className="menu-row" style={{ justifyContent: 'center' }}>
          <TextInput value={newName} onChange={setNewName} autoFocus maxLength={32} onEnter={async () => { await SaveManager.rename(sel.id, newName.trim() || sel.name); setRenaming(false); refresh(); }} />
          <Btn small onClick={async () => { await SaveManager.rename(sel.id, newName.trim() || sel.name); setRenaming(false); refresh(); }}>{t('done')}</Btn>
          <Btn small onClick={() => setRenaming(false)}>{t('cancel')}</Btn>
        </div>
      )}
      <div className="menu-bottom">
        <div className="menu-row">
          <Btn disabled={!sel || busy} onClick={() => sel && play(sel.id)}>{t('play_selected')}</Btn>
          <Btn onClick={() => store.goto('create')}>{t('create_world')}</Btn>
        </div>
        <div className="menu-row">
          <Btn small disabled={!sel} onClick={() => { if (sel) { setNewName(sel.name); setRenaming(true); } }}>{t('rename')}</Btn>
          <Btn small disabled={!sel} onClick={() => setConfirmDelete(true)} danger>{t('delete')}</Btn>
          <Btn small disabled={!sel} onClick={async () => {
            if (!sel) return; const json = await SaveManager.exportWorld(sel.id); if (!json) return;
            const blob = new Blob([json], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${sel.name.replace(/[^a-z0-9_-]+/gi, '_')}.mcwe.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}>Export</Btn>
          <Btn small onClick={() => {
            const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
            inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const w = await SaveManager.importWorld(await f.text()); if (!w) store.set({ error: `Not a valid ${GAME_TITLE} world file.` }); refresh(); };
            inp.click();
          }}>Import</Btn>
          <Btn small onClick={() => store.goto('menu')}>{t('cancel')}</Btn>
        </div>
      </div>
    </div>
  );
}

const MODES: GameMode[] = ['survival', 'creative', 'hardcore', 'spectator'];
const DIFFS: Difficulty[] = ['peaceful', 'easy', 'normal', 'hard'];
const TYPES: WorldType[] = ['default', 'flat', 'amplified', 'islands'];
const MODE_DESC: Record<GameMode, string> = {
  survival: 'Gather resources, craft, fight monsters and manage hunger.',
  creative: 'Unlimited blocks, flight, and no damage. Build freely.',
  hardcore: 'One life only: death deletes the world. Locked to Hard difficulty.',
  spectator: 'Fly through the world without interacting with it.',
};
const TYPE_LABELS: Record<WorldType, string> = { default: 'Default', flat: 'Superflat', amplified: 'Amplified', islands: 'Islands' };

export function CreateWorld() {
  const [name, setName] = useState(t('new_world'));
  const [seed, setSeed] = useState('');
  const [mode, setMode] = useState<GameMode>('survival');
  const [diff, setDiff] = useState<Difficulty>('normal');
  const [type, setType] = useState<WorldType>('default');
  const [structures, setStructures] = useState(true);
  const [cheats, setCheats] = useState(false);
  const [bonus, setBonus] = useState(false);
  const [keepInv, setKeepInv] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  // Remember what the player had chosen before switching to Hardcore, so leaving
  // Hardcore restores it (difficulty gets locked to Hard while in Hardcore mode).
  const [prevDiff, setPrevDiff] = useState<Difficulty>('normal');
  const [prevKeep, setPrevKeep] = useState(false);
  const [prevCheats, setPrevCheats] = useState(false);

  const pickMode = (m: GameMode) => {
    if (m === 'hardcore' && mode !== 'hardcore') { setPrevDiff(diff); setPrevKeep(keepInv); setPrevCheats(cheats); setDiff('hard'); setKeepInv(false); setCheats(false); }
    if (mode === 'hardcore' && m !== 'hardcore') { setDiff(prevDiff); setKeepInv(prevKeep); setCheats(prevCheats); }
    setMode(m);
  };

  const create = async () => {
    if (busy) return;
    setBusy(true);
    await createWorld({ name, seedText: seed, mode, difficulty: diff, worldType: type, structures, bonusItems: bonus, keepInventory: keepInv, cheats });
    setBusy(false);
  };

  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('create_world')}</div>
      <div className="menu-center menu-scroll">
        <div className="menu-list">
          <TextInput label={t('world_name')} value={name} onChange={setName} maxLength={32} autoFocus />
          <Cycle label={t('game_mode')} value={mode} options={MODES} labels={{ survival: t('survival'), creative: t('creative'), hardcore: t('hardcore'), spectator: t('spectator') }} onChange={pickMode} />
          <div className="menu-text small muted">{MODE_DESC[mode]}</div>
          {mode === 'hardcore'
            ? <Btn disabled onClick={() => undefined}>{t('difficulty')}: {t('hard')} <span className="hardcore-lock">(locked)</span></Btn>
            : <Cycle label={t('difficulty')} value={diff} options={DIFFS} labels={{ peaceful: t('peaceful'), easy: t('easy'), normal: t('normal'), hard: t('hard') }} onChange={setDiff} />}
          {!more && <Btn onClick={() => setMore(true)}>{t('more_options')}</Btn>}
          {more && (
            <>
              <TextInput label={t('seed')} value={seed} onChange={setSeed} placeholder={`${t('random')} – leave blank`} maxLength={64} />
              <Cycle label={t('world_type')} value={type} options={TYPES} labels={TYPE_LABELS} onChange={setType} />
              <Toggle label={t('structures')} value={structures} onChange={setStructures} on={t('on')} off={t('off')} />
              <Toggle label={t('bonus_items')} value={bonus} onChange={setBonus} on={t('on')} off={t('off')} />
              {mode !== 'hardcore' && <Toggle label={t('keep_inventory')} value={keepInv} onChange={setKeepInv} on={t('on')} off={t('off')} />}
              {mode !== 'hardcore' && <Toggle label={t('cheats')} value={cheats} onChange={setCheats} on={t('on')} off={t('off')} />}
            </>
          )}
        </div>
      </div>
      <div className="menu-bottom">
        <div className="menu-row">
          <Btn onClick={create} disabled={busy}>{t('generate')}</Btn>
          <Btn onClick={() => store.goto('singleplayer')}>{t('cancel')}</Btn>
        </div>
      </div>
    </div>
  );
}

export function RealmsScreen() {
  const lastServer = readLastServer();
  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('realms')}</div>
      <div className="menu-center menu-scroll">
        <div className="menu-list realms-panel">
          <h2 className="menu-title">FABLE Realms</h2>
          <p className="menu-text">Official Minecraft Realms accounts and hosted worlds are not connected to FABLE.</p>
          <p className="menu-text small muted">For online play, connect to a self-hosted FABLE server. Enter a server address in Multiplayer, or save a friend's address in the Friends menu. LAN hosts can share their local address; browsers do not support automatic LAN discovery.</p>
          {lastServer && <p className="menu-text small realms-last-server">Last server: <code>{lastServer}</code></p>}
        </div>
      </div>
      <div className="menu-bottom">
        <div className="menu-row">
          {lastServer && <Btn onClick={() => { void joinServer(lastServer); }}>Join Last Server</Btn>}
          <Btn onClick={() => store.goto('multiplayer')}>{t('multiplayer')}</Btn>
          <Btn onClick={() => store.goto('friends')}>{t('friends')}</Btn>
          <Btn onClick={() => store.back()}>{t('back')}</Btn>
        </div>
      </div>
    </div>
  );
}

export function FriendsScreen() {
  const [friends, setFriends] = useState<SavedFriendServer[]>(readFriends);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState('');

  const save = (next: SavedFriendServer[], message: string) => {
    setFriends(next);
    setNotice(writeFriends(next) ? message : 'Saved for this session only; browser storage is unavailable.');
  };
  const addFriend = () => {
    const cleanName = name.trim();
    const cleanAddress = address.trim();
    if (!cleanName || !cleanAddress) { setNotice('Enter both a name and a FABLE server address.'); return; }
    if (friends.some((friend) => friend.address.trim().toLocaleLowerCase() === cleanAddress.toLocaleLowerCase())) {
      setNotice('That server is already in your friends list.'); return;
    }
    if (friends.length >= 100) { setNotice('Friends list is full (100 maximum).'); return; }
    const friend: SavedFriendServer = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: cleanName, address: cleanAddress };
    save([...friends, friend], `${cleanName} added.`);
    setName(''); setAddress('');
  };
  const joinFriend = (friend: SavedFriendServer) => {
    writeLastServer(friend.address);
    void joinServer(friend.address);
  };

  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('friends')}</div>
      <div className="menu-center menu-scroll friends-screen-scroll">
        <div className="menu-list friends-form">
          <p className="menu-text small muted">Friends are saved on this browser. FABLE has no global presence or matchmaking service, so add a friend's FABLE server address to connect.</p>
          <TextInput label="Friend name" value={name} onChange={setName} maxLength={32} autoFocus />
          <TextInput label="FABLE server address" value={address} onChange={setAddress} placeholder="ws://host:port or wss://host:port" maxLength={256} onEnter={addFriend} />
          <Btn disabled={!name.trim() || !address.trim()} onClick={addFriend}>Add Friend</Btn>
          {notice && <div className="menu-text small muted" role="status">{notice}</div>}
        </div>
        <div className="friends-list" aria-label="Saved friends">
          {!friends.length && <div className="menu-text muted">No friends saved yet.</div>}
          {friends.map((friend) => (
            <div className="friend-entry" key={friend.id}>
              <div className="friend-entry-info">
                <strong>{friend.name}</strong>
                <span className="friend-address">{friend.address}</span>
              </div>
              <div className="friend-entry-actions">
                <Btn small onClick={() => joinFriend(friend)}>Join</Btn>
                <Btn small danger onClick={() => save(friends.filter((f) => f.id !== friend.id), `${friend.name} removed.`)}>Remove</Btn>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="menu-bottom">
        <div className="menu-row">
          <Btn onClick={() => store.goto('multiplayer')}>{t('multiplayer')}</Btn>
          <Btn onClick={() => store.back()}>{t('back')}</Btn>
        </div>
      </div>
    </div>
  );
}

export function Multiplayer() {
  const [addr, setAddr] = useState(readLastServer);
  const [name, setName] = useState(settings.value.playerName);
  const [busy, setBusy] = useState(false);
  const error = useStore((s) => s.error);
  const connect = async () => {
    const a = addr.trim();
    if (!a || busy) return;
    settings.set('playerName', name.trim() || 'Player');
    writeLastServer(a);
    setBusy(true);
    await joinServer(a);
    setBusy(false);
  };
  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('multiplayer')}</div>
      <div className="menu-center">
        <div className="menu-list">
          <TextInput label="Player Name" value={name} onChange={setName} maxLength={16} />
          <TextInput label={t('server_address')} value={addr} onChange={setAddr} placeholder="ws://host:port" onEnter={connect} autoFocus />
          {error && <div className="menu-error" onClick={() => store.set({ error: null })}>{error}</div>}
          <div className="menu-text small muted">
            <b>Self-hosted only</b> — there is no matchmaking or public server list. Run your own {GAME_TITLE} server (npm run server) or a friend's, then enter its address. For LAN, enter the host computer's local IP and port; automatic LAN discovery is blocked by browser security. Browsers may block <code>ws://</code> from an HTTPS game page; in that case, the server must provide <code>wss://</code>.
          </div>
        </div>
      </div>
      <div className="menu-bottom">
        <div className="menu-row">
          <Btn onClick={connect} disabled={!addr.trim() || busy}>{busy ? 'Connecting...' : t('direct_connect')}</Btn>
          <Btn onClick={() => { store.set({ error: null }); store.back(); }}>{t('back')}</Btn>
        </div>
      </div>
    </div>
  );
}

/** Force a re-render after mutating the settings store (used by the language picker). */
function useForce(_initial: number): [number, () => void] {
  const [v, setV] = useState(0);
  return [v, () => setV((n) => n + 1)];
}

export function LanguageScreen() {
  const [, force] = useForce(0);
  const [search, setSearch] = useState('');
  const cur = settings.value.language;
  const visible = MARKET_LANGUAGE_CODES.filter((code) => {
    const language = MARKET_LANGUAGES[code];
    return `${language.native} ${language.name} ${code}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  });
  const pick = (code: string) => {
    settings.set('language', code);
    force();
  };
  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('language')}</div>
      <div className="menu-center menu-scroll language-screen-scroll">
        <TextInput value={search} onChange={setSearch} placeholder="Search language or code" clearable />
        <div className="lang-picker-grid">
          {visible.map((code) => {
            const language = MARKET_LANGUAGES[code];
            return (
              <Btn key={code} className={code === cur ? 'mc-btn-active' : undefined} title={`${language.name} · ${code}`} onClick={() => pick(code)}>
                <span className="lang-native">{language.native}</span><span className="lang-tag">{code}</span>
              </Btn>
            );
          })}
          {!visible.length && <div className="menu-text small muted">No matching languages.</div>}
        </div>
        <p className="menu-text small muted lang-note">Marketplace text is translated for all listed languages. Untranslated game text falls back to English.</p>
      </div>
      <div className="menu-bottom">
        <div className="menu-row"><Btn onClick={() => store.back()}>{t('done')}</Btn></div>
      </div>
    </div>
  );
}

export function CreditsContent() {
  return (
    <div className="credits-scroll" role="region" aria-label={t('credits')}>
      <div className="credits-roll">
        <h2>{GAME_NAME}</h2>
        <p className="credits-creator">Created by <strong>rere</strong></p>
        <p>A voxel adventure for the browser.</p>
        <p className="muted">An original open-source voxel game. Textures, sounds, fonts, and models are made for FABLE.</p>
        <h3>Engine</h3>
        <p>TypeScript · three.js · React · Vite</p>
        <p>Procedural terrain, structures, items, textures, and sound.</p>
        <h3>World</h3>
        <p>Rivers, biomes, caves, ores, villages, temples, shipwrecks, and dungeons.</p>
        <p>{DIMENSIONS.overworld.name} above; {DIMENSIONS.void.name} beyond the portal. Beware the Wyrm.</p>
        <h3>Controls</h3>
        <p>WASD move · Space jump · Ctrl sprint · Shift sneak · E inventory · Q drop · T chat · Esc pause</p>
        <p>Double-tap Space to fly in Creative.</p>
        <h3>Typeface</h3>
        <p>Fable Pixel is an original 8-pixel typeface made for this game (SIL Open Font License 1.1).</p>
        <h3>Thanks for playing!</h3>
        <div className="credits-spacer" aria-hidden="true" />
      </div>
    </div>
  );
}

export function CreditsScreen() {
  return (
    <div className="menu-screen dirt-bg">
      <div className="menu-header">{t('credits')}</div>
      <div className="menu-center credits"><CreditsContent /></div>
      <div className="menu-bottom">
        <div className="menu-row"><Btn onClick={() => store.goto('menu')}>{t('back')}</Btn></div>
      </div>
    </div>
  );
}
