import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FriendsScreen, MainMenu, Multiplayer, RealmsScreen } from '../src/ui/Menus';
import { SettingsScreen } from '../src/ui/SettingsScreen';
import { settings } from '../src/game/core/Settings';
import { store } from '../src/ui/store';

let pass = 0, fail = 0;
const ok = (name: string, condition: boolean, extra = '') => {
  console.log((condition ? 'PASS ' : 'FAIL ') + name + (extra ? `  ${extra}` : ''));
  if (condition) pass++; else fail++;
};

export async function run(doc: Document): Promise<void> {
  settings.reset();
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let root: Root;
  act(() => { root = createRoot(host); root.render(<MainMenu />); });

  const findButton = (label: string): HTMLButtonElement | null => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent?.trim() === label) ?? null;
  const clickText = (label: string): boolean => {
    const button = findButton(label);
    if (!button) return false;
    act(() => { button.dispatchEvent(new (doc.defaultView!.MouseEvent)('click', { bubbles: true })); });
    return true;
  };
  const resetMenu = () => { act(() => store.goto('menu')); };

  ok('title logo stays clear of oversized random splash text', !host.querySelector('.title-logo-wrap .splash'));
  const oldFullscreenRequest = Object.getOwnPropertyDescriptor(doc.documentElement, 'requestFullscreen');
  let fullscreenRequests = 0;
  Object.defineProperty(doc.documentElement, 'requestFullscreen', {
    configurable: true,
    value: () => { fullscreenRequests++; return Promise.resolve(); },
  });
  act(() => { root.render(<MainMenu />); });
  const fullscreenButton = host.querySelector<HTMLButtonElement>('button[aria-label="Fullscreen"]');
  ok('title menu offers a fullscreen shortcut when the browser supports it', !!fullscreenButton);
  if (fullscreenButton) act(() => { fullscreenButton.dispatchEvent(new (doc.defaultView!.MouseEvent)('click', { bubbles: true })); });
  ok('title fullscreen shortcut calls the browser fullscreen API', fullscreenRequests === 1);
  if (oldFullscreenRequest) Object.defineProperty(doc.documentElement, 'requestFullscreen', oldFullscreenRequest);
  else Reflect.deleteProperty(doc.documentElement, 'requestFullscreen');

  ok('title menu exposes Singleplayer', !!findButton('Single Player'));
  ok('title menu exposes Multiplayer', !!findButton('Multiplayer'));
  ok('title menu exposes Minecraft Realms', !!findButton('Minecraft Realms'));
  ok('title menu keeps Marketplace reachable', !!findButton('Marketplace'));
  ok('title menu exposes Options and Quit Game', !!findButton('Options...') && !!findButton('Quit Game'));

  ok('Singleplayer opens the saved-world screen', clickText('Single Player') && store.state.screen === 'singleplayer'); resetMenu();
  ok('Multiplayer opens the server connection screen', clickText('Multiplayer') && store.state.screen === 'multiplayer'); resetMenu();
  ok('Minecraft Realms opens its menu', clickText('Minecraft Realms') && store.state.screen === 'realms'); resetMenu();
  ok('Marketplace remains functional', clickText('Marketplace') && store.state.screen === 'marketplace'); resetMenu();
  ok('Options opens main settings', clickText('Options...') && store.state.screen === 'settings' && store.state.settingsEntryPage === 'main'); resetMenu();

  act(() => { store.gotoSettings('main'); root.render(<SettingsScreen initialPage="main" />); });
  const screenshotCategories = [
    'Skin Customization...', 'Music & Sounds...', 'Video Settings...', 'Controls...', 'Language...',
    'Chat Settings...', 'Resource Packs...', 'Accessibility Settings...',
  ];
  ok('Options hub matches the reference categories', screenshotCategories.every((label) => !!findButton(label)) && !!findButton('Online...'));
  ok('Online opens real multiplayer settings', clickText('Online...') && (host.textContent ?? '').includes('Last Server'));
  clickText('Done');
  ok('More Options keeps secondary settings accessible', clickText('More Options...') &&
    ['Gameplay...', 'Mouse...', 'Touch Controls...', 'Interface & HUD...', 'Storage...', 'Advanced...', 'Credits...'].every((label) => !!findButton(label)));
  ok('Credits opens its content from the options hub', clickText('Credits...') && (host.textContent ?? '').includes('Created by'));
  clickText('Done');
  ok('Video Settings exposes the Improved Fog control', clickText('Video Settings...') && !!findButton('Improved Fog: ON'));
  ok('Improved Fog toggle updates the saved setting', clickText('Improved Fog: ON') && settings.value.improvedFog === false && !!findButton('Improved Fog: OFF'));
  clickText('Done');
  settings.reset();
  ok('Skin Customization opens the working character editor', clickText('Skin Customization...') && (host.textContent ?? '').includes('Your skin, 3D'));
  act(() => { store.goto('menu'); root.render(<MainMenu />); });

  const clickAria = (label: string): boolean => {
    const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!button) return false;
    act(() => { button.dispatchEvent(new (doc.defaultView!.MouseEvent)('click', { bubbles: true })); });
    return true;
  };
  ok('Character icon remains wired to character settings', clickAria('Character') && store.state.screen === 'settings' && store.state.settingsEntryPage === 'character'); resetMenu();
  ok('Language icon opens language settings', clickAria('Language') && store.state.screen === 'language'); resetMenu();
  ok('Accessibility icon opens the accessibility settings page', clickAria('Accessibility Settings...') && store.state.screen === 'settings' && store.state.settingsEntryPage === 'accessibility'); resetMenu();
  ok('Friends icon opens the Friends menu', clickAria('Friends') && store.state.screen === 'friends'); resetMenu();

  let closeCalls = 0;
  Object.defineProperty(doc.defaultView, 'close', { configurable: true, value: () => { closeCalls++; } });
  ok('Quit Game requests the browser to close the game tab', clickText('Quit Game') && closeCalls === 1);
  await act(async () => { await new Promise((resolve) => doc.defaultView!.setTimeout(resolve, 170)); });
  ok('blocked browser close explains how to quit', store.state.error?.includes('Close the tab') === true);

  // Realms is a real page with clear, honest choices rather than a dead button or a fake account flow.
  act(() => { store.goto('realms'); root.render(<RealmsScreen />); });
  ok('Realms menu explains official account support and offers multiplayer',
    (host.textContent ?? '').includes('not connected to FABLE') && !!findButton('Multiplayer'));
  ok('Realms menu links to Friends', clickText('Friends') && store.state.screen === 'friends');
  act(() => store.back());
  ok('Friends returns to the Realms menu', store.state.screen === 'realms');
  ok('Realms menu can open Multiplayer', clickText('Multiplayer') && store.state.screen === 'multiplayer');
  act(() => root.render(<Multiplayer />));
  ok('Multiplayer Back returns to Realms', clickText('Back') && store.state.screen === 'realms');

  // Saved contacts are browser-local and removable. This test does not attempt a network join.
  doc.defaultView!.localStorage.clear();
  act(() => root.render(<FriendsScreen />));
  const inputs = Array.from(host.querySelectorAll<HTMLInputElement>('input'));
  const setInput = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(doc.defaultView!.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    act(() => { input.dispatchEvent(new (doc.defaultView!.Event)('input', { bubbles: true })); });
  };
  if (inputs.length >= 2) {
    setInput(inputs[0], 'Riley');
    setInput(inputs[1], 'ws://192.168.1.8:3000');
  }
  const addButton = findButton('Add Friend');
  if (addButton && !addButton.disabled) act(() => { addButton.dispatchEvent(new (doc.defaultView!.MouseEvent)('click', { bubbles: true })); });
  const saved = JSON.parse(doc.defaultView!.localStorage.getItem('fable.friends') ?? '[]') as { name?: string; address?: string }[];
  ok('Friends menu saves a named server contact', saved.length === 1 && saved[0].name === 'Riley' && saved[0].address === 'ws://192.168.1.8:3000');
  const removeButton = findButton('Remove');
  if (removeButton) act(() => { removeButton.dispatchEvent(new (doc.defaultView!.MouseEvent)('click', { bubbles: true })); });
  ok('Friends menu removes saved contacts', JSON.parse(doc.defaultView!.localStorage.getItem('fable.friends') ?? '[]').length === 0);

  act(() => root.unmount());
  host.remove();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}
