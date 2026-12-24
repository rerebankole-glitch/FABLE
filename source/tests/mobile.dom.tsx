import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MobileControls } from '../src/ui/Mobile';
import { settings } from '../src/game/core/Settings';
import { store } from '../src/ui/store';
import type { Game } from '../src/game/core/Game';

let passed = 0, failed = 0;
function check(condition: boolean, label: string): void {
  if (condition) { passed++; console.log(`PASS ${label}`); }
  else { failed++; console.error(`FAIL ${label}`); }
}
function touch(type: string, changedTouches: { identifier: number; clientX: number; clientY: number }[]): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'changedTouches', { value: changedTouches });
  return event;
}

export async function run(doc: Document): Promise<void> {
  const previousHold = settings.value.touchHoldMs;
  settings.value.touchEnabled = true;
  settings.value.touchHoldMs = 25;
  settings.value.touchJumpButton = true;
  store.set({ screen: 'game', mobile: true, overlay: null, paused: false, dead: false, chatOpen: false });

  const input = { mine: false, jump: false, sneak: false, sprint: false, moveX: 0, moveZ: 0 };
  const game = {
    look() {}, pause() {}, openOverlay() {},
    setMobileMove(x: number, z: number) { input.moveX = x; input.moveZ = z; },
    mobileAction(action: 'jump' | 'sneak' | 'sprint' | 'mine' | 'use', down: boolean) {
      if (action !== 'use') input[action] = down;
    },
  } as unknown as Game;
  let root: Root | null = null;
  try {
    await act(async () => {
      root = createRoot(doc.getElementById('root')!);
      root.render(<MobileControls game={game} />);
    });

    const look = doc.querySelector('.touch-look');
    check(!!look, 'touch look/mining surface mounts when mobile controls are enabled');
    if (look) {
      const point = { identifier: 1, clientX: 300, clientY: 220 };
      await act(async () => {
        look.dispatchEvent(touch('touchstart', [point]));
        await new Promise((resolve) => setTimeout(resolve, 45));
      });
      check(input.mine, 'hold-to-mine remains active after its state update rerenders the component');
      await act(async () => { look.dispatchEvent(touch('touchend', [point])); });
      check(!input.mine, 'touchend releases hold-to-mine');
    }

    const joystick = doc.querySelector('.joystick');
    const jump = doc.querySelector('.touch-jump');
    check(!!joystick && !!jump, 'joystick and jump button mount');
    if (joystick && jump) {
      const start = { identifier: 2, clientX: 80, clientY: 300 };
      const moved = { identifier: 2, clientX: 125, clientY: 300 };
      await act(async () => {
        joystick.dispatchEvent(touch('touchstart', [start]));
        joystick.dispatchEvent(touch('touchmove', [moved]));
        jump.dispatchEvent(touch('touchstart', [{ identifier: 3, clientX: 500, clientY: 300 }]));
      });
      check(input.moveX !== 0 && input.jump, 'joystick movement and jump input register together');
      await act(async () => { store.set({ overlay: { kind: 'inventory' } }); });
      check(input.moveX === 0 && input.moveZ === 0 && !input.jump && !input.sprint && !input.sneak && !input.mine,
        'opening an overlay releases all held mobile inputs');
    }
  } finally {
    if (root) await act(async () => root!.unmount());
    settings.value.touchHoldMs = previousHold;
    store.set({ overlay: null, paused: false, dead: false, chatOpen: false });
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}
