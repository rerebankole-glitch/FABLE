import React, { useEffect, useState } from 'react';
import { store, useStore } from './ui/store';
import { MainMenu, SinglePlayer, CreateWorld, Multiplayer, RealmsScreen, FriendsScreen, LanguageScreen, CreditsScreen } from './ui/Menus';
import { SkinMarketplace } from './ui/SkinMarketplace';
import { SettingsScreen } from './ui/SettingsScreen';
import { HUD, PauseMenu, DeathScreen, WinScreen, LoadingScreen } from './ui/HUD';
import { InventoryScreen } from './ui/InventoryScreen';
import { MobileControls } from './ui/Mobile';
import { MenuBackground } from './ui/MenuBackground';
import { CANVAS_ID, currentGame, onGameChange, quitToTitle } from './ui/session';
import { settings, effectiveUiScale } from './game/core/Settings';
import { speakText } from './game/core/Speech';
import { audio } from './game/audio/Audio';
import { installFullscreenHotkey } from './ui/fullscreen';
import type { Game } from './game/core/Game';

function useGame(): Game | null {
  const [g, setG] = useState<Game | null>(currentGame());
  useEffect(() => onGameChange(setG), []);
  return g;
}

function useSettingsVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => settings.subscribe(() => {
    currentGame()?.applySettings();
    audio.applyVolumes();
    setV((n) => n + 1);
  }), []);
  return v;
}

/** Everything drawn on top of the 3D canvas while a world is active. */
function GameLayer({ game }: { game: Game }) {
  const overlay = useStore((s) => s.overlay);
  const paused = useStore((s) => s.paused);
  const dead = useStore((s) => s.dead);
  const won = useStore((s) => s.won);
  const mobile = useStore((s) => s.mobile);
  const screen = useStore((s) => s.screen);
  const quit = () => { quitToTitle(); };
  // Release the pointer whenever a UI layer needs the mouse.
  useEffect(() => {
    if ((dead || won || paused || overlay || screen !== 'game') && document.pointerLockElement) document.exitPointerLock();
  }, [dead, won, paused, overlay, screen]);
  if (screen !== 'game') return null;
  return (
    <>
      <HUD game={game} />
      {mobile && !dead && <MobileControls game={game} />}
      {overlay && !dead && <InventoryScreen game={game} />}
      {paused && !dead && <PauseMenu game={game} onQuit={quit} />}
      {dead && <DeathScreen game={game} onQuit={quit} />}
      {won && !dead && <WinScreen game={game} onQuit={quit} />}
    </>
  );
}

export default function App() {
  const screen = useStore((s) => s.screen);
  const settingsEntryPage = useStore((s) => s.settingsEntryPage);
  const session = useStore((s) => s.session);
  const game = useGame();
  useSettingsVersion();
  const inWorld = screen === 'game' || screen === 'loading' || (screen === 'settings' && !!game);
  const showMenuBg = !inWorld && !game;

  useEffect(() => installFullscreenHotkey(), []);
  useEffect(() => {
    const onFocus = (ev: FocusEvent) => {
      if (!settings.value.narrator || !settings.value.narrateMenus) return;
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const control = target.closest('button, input, select, [role="button"], a') as HTMLElement | null;
      if (!control) return;
      const label = control.getAttribute('aria-label') || control.getAttribute('title') ||
        control.querySelector('.mc-btn-inner')?.textContent || control.closest('.mc-input-wrap')?.textContent ||
        control.textContent || (control as HTMLInputElement).placeholder || '';
      speakText(label, 'menu');
    };
    document.addEventListener('focusin', onFocus, true);
    return () => document.removeEventListener('focusin', onFocus, true);
  }, []);
  // Browsers only allow audio to start from a user gesture. Create the mixer on the first gesture
  // anywhere (pointer or key), so the first button press already has a live context and its click
  // sound plays - previously that press was spent merely unlocking audio.
  useEffect(() => {
    const unlock = () => audio.init();
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(effectiveUiScale(settings.value)));
    document.documentElement.style.setProperty('--text-scale', String(settings.value.textScale));
    document.documentElement.style.setProperty('--menu-blur', `${settings.value.menuBlur}px`);
    document.documentElement.classList.toggle('reduced-flashing', settings.value.reducedFlashing);
    document.documentElement.classList.toggle('high-contrast-ui', settings.value.highContrastUI);
    document.documentElement.classList.toggle('colorblind-ui', settings.value.colorblindUI);
    document.documentElement.lang = settings.value.language;
  });

  // Auto GUI scale follows the window size, so recompute it on resize too.
  useEffect(() => {
    const onResize = () => document.documentElement.style.setProperty('--ui-scale', String(effectiveUiScale(settings.value)));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Block the browser context menu & pinch-zoom while a world is open.
  useEffect(() => {
    const prevent = (e: Event) => { if (store.state.screen === 'game') e.preventDefault(); };
    document.addEventListener('contextmenu', prevent);
    document.addEventListener('gesturestart', prevent);
    return () => { document.removeEventListener('contextmenu', prevent); document.removeEventListener('gesturestart', prevent); };
  }, []);

  return (
    <div className="app" data-screen={screen}>
      {/* The WebGL canvas is kept mounted for the whole session so the renderer context survives screen changes. */}
      <canvas key={session} id={CANVAS_ID} data-session={session} className="game-canvas" style={{ visibility: game && screen !== 'loading' ? 'visible' : 'hidden' }} />
      {showMenuBg && <MenuBackground titleScreen={screen === 'menu'} />}

      {screen === 'menu' && <MainMenu />}
      {screen === 'singleplayer' && <SinglePlayer />}
      {screen === 'create' && <CreateWorld />}
      {screen === 'multiplayer' && <Multiplayer />}
      {screen === 'realms' && <RealmsScreen />}
      {screen === 'friends' && <FriendsScreen />}
      {screen === 'language' && <LanguageScreen />}
      {screen === 'credits' && <CreditsScreen />}
      {screen === 'settings' && <SettingsScreen initialPage={settingsEntryPage} />}
      {screen === 'marketplace' && <SkinMarketplace />}
      {screen === 'loading' && <LoadingScreen />}
      {game && <GameLayer game={game} />}
    </div>
  );
}
