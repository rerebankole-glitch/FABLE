import React, { useEffect, useRef, useState } from 'react';
import { store, useStore } from './store';
import type { Game } from '../game/core/Game';
import { settings } from '../game/core/Settings';

/**
 * Touch controls: left joystick to move, drag on the right to look,
 * tap to use / place, hold to mine, plus jump / sneak / sprint buttons.
 */
export function MobileControls({ game }: { game: Game }) {
  const overlay = useStore((s) => s.overlay);
  const paused = useStore((s) => s.paused);
  const dead = useStore((s) => s.dead);
  const chatOpen = useStore((s) => s.chatOpen);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const [mining, setMining] = useState(false);
  const miningRef = useRef(false);
  const lookId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const joyId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const holdTimer = useRef<number | null>(null);
  const tapStart = useRef(0);
  const moved = useRef(false);
  const lookRef = useRef<HTMLDivElement>(null);
  const hidden = !!overlay || paused || dead || chatOpen || !settings.value.touchEnabled;

  useEffect(() => {
    const el = lookRef.current;
    if (!el || hidden) return;
    const down = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (lookId.current === null) {
          lookId.current = t.identifier;
          lookLast.current = { x: t.clientX, y: t.clientY };
          tapStart.current = performance.now();
          moved.current = false;
          holdTimer.current = window.setTimeout(() => {
            if (!moved.current) {
              game.mobileAction('mine', true);
              miningRef.current = true;
              setMining(true);
            }
          }, settings.value.touchHoldMs);
        }
      }
      e.preventDefault();
    };
    const move = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === lookId.current) {
          const dx = t.clientX - lookLast.current.x, dy = t.clientY - lookLast.current.y;
          if (Math.abs(dx) + Math.abs(dy) > 8 && !miningRef.current) moved.current = true;
          lookLast.current = { x: t.clientX, y: t.clientY };
          const ls = 2.2 * settings.value.touchLookSensitivity;
          game.look(dx * ls, dy * ls, 'touch');
        }
      }
      e.preventDefault();
    };
    const up = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === lookId.current) {
          lookId.current = null;
          if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
          const dt = performance.now() - tapStart.current;
          if (!moved.current && dt < settings.value.touchHoldMs) { game.mobileAction('use', true); setTimeout(() => game.mobileAction('use', false), 50); }
          game.mobileAction('mine', false);
          miningRef.current = false;
          setMining(false);
        }
      }
    };
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up);
      game.mobileAction('mine', false);
      miningRef.current = false;
    };
  }, [game, hidden]);

  // Releasing a menu/pause while a finger is held must not leave stale gameplay input behind.
  useEffect(() => {
    if (!hidden) return;
    if (holdTimer.current !== null) { clearTimeout(holdTimer.current); holdTimer.current = null; }
    lookId.current = null;
    joyId.current = null;
    miningRef.current = false;
    setMining(false);
    setKnob({ x: 0, y: 0, active: false });
    game.setMobileMove(0, 0);
    game.mobileAction('jump', false);
    game.mobileAction('sneak', false);
    game.mobileAction('sprint', false);
    game.mobileAction('mine', false);
    game.mobileAction('use', false);
  }, [game, hidden]);

  useEffect(() => () => {
    game.setMobileMove(0, 0);
    game.mobileAction('jump', false);
    game.mobileAction('sneak', false);
    game.mobileAction('sprint', false);
    game.mobileAction('mine', false);
    game.mobileAction('use', false);
  }, [game]);

  if (hidden || !settings.value.touchEnabled) return null;

  const joyStart = (e: React.TouchEvent) => {
    if (joyId.current !== null || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    joyId.current = t.identifier;
    joyOrigin.current = { x: t.clientX, y: t.clientY };
    setKnob({ x: 0, y: 0, active: true });
  };
  const joyMove = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== joyId.current) continue;
      let dx = t.clientX - joyOrigin.current.x, dy = t.clientY - joyOrigin.current.y;
      const len = Math.hypot(dx, dy);
      const max = 50 * settings.value.touchJoystickScale;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      setKnob({ x: dx, y: dy, active: true });
      // moveZ negative = forward; sprint when pushed all the way forward (Touch setting can disable it)
      const ms = settings.value.touchMoveScale;
      game.setMobileMove(Math.max(-1, Math.min(1, (dx / max) * ms)), Math.max(-1, Math.min(1, (dy / max) * ms)));
      game.mobileAction('sprint', settings.value.touchSprint && dy < -max * 0.92);
    }
  };
  const joyEnd = () => { joyId.current = null; setKnob({ x: 0, y: 0, active: false }); game.setMobileMove(0, 0); game.mobileAction('sprint', false); };

  // React registers touch handlers as passive listeners, so no preventDefault here; `touch-action: none` on <body> stops scrolling/zooming instead.
  const btn = (label: string, down: () => void, up?: () => void, cls = '') => (
    <button className={'touch-btn ' + cls} onTouchStart={down} onTouchEnd={() => up?.()} onTouchCancel={() => up?.()} onContextMenu={(e) => e.preventDefault()}>{label}</button>
  );

  const touch = settings.value;
  const leftHanded = touch.touchLeftHanded;
  return (
    <div className="mobile-controls">
      <div ref={lookRef} className={'touch-look' + (mining ? ' touch-mining' : '')}
        style={touch.touchSplitControls ? { width: '55%', left: leftHanded ? 0 : 'auto', right: leftHanded ? 'auto' : 0 } : { inset: 0, width: '100%' }} />
      <div className="joystick" onTouchStart={joyStart} onTouchMove={joyMove} onTouchEnd={joyEnd} onTouchCancel={joyEnd}
        style={{ left: leftHanded ? 'auto' : `${touch.touchJoystickX}px`, right: leftHanded ? `${touch.touchJoystickX}px` : 'auto', bottom: `${touch.touchJoystickBottom}px`, width: `${130 * touch.touchJoystickScale}px`, height: `${130 * touch.touchJoystickScale}px`, opacity: touch.touchJoystickOpacity }}>
        <div className="joystick-knob" style={{ width: `${56 * touch.touchJoystickScale}px`, height: `${56 * touch.touchJoystickScale}px`, transform: `translate(${knob.x}px, ${knob.y}px)`, opacity: knob.active ? 1 : 0.6 }} />
      </div>
      <div className="touch-right" style={{ left: leftHanded ? `${touch.touchButtonsX}px` : 'auto', right: leftHanded ? 'auto' : `${touch.touchButtonsX}px`, bottom: `${touch.touchButtonsBottom}px`, opacity: touch.touchButtonOpacity, transform: `scale(${touch.touchButtonScale})`, transformOrigin: leftHanded ? 'bottom left' : 'bottom right' }}>
        {touch.touchJumpButton && btn('▲', () => game.mobileAction('jump', true), () => game.mobileAction('jump', false), 'touch-jump')}
        {touch.touchSneakButton && btn('▼', () => game.mobileAction('sneak', true), () => game.mobileAction('sneak', false), 'touch-sneak')}
        {touch.touchSprintButton && btn('RUN', () => game.mobileAction('sprint', true), () => game.mobileAction('sprint', false), 'touch-sprint')}
        {touch.touchMineButton && btn('MINE', () => game.mobileAction('mine', true), () => game.mobileAction('mine', false), 'touch-mine')}
      </div>
      <div className="touch-top" style={{ left: leftHanded ? 12 : 'auto', right: leftHanded ? 'auto' : 12, transform: `scale(${touch.touchButtonScale})`, transformOrigin: leftHanded ? 'top left' : 'top right', opacity: touch.touchButtonOpacity }}>
        {btn('||', () => game.pause(), undefined, 'touch-pause')}
        {btn('INV', () => game.openOverlay({ kind: 'inventory' }), undefined, 'touch-inv')}
        {touch.chatEnabled && btn('CHAT', () => store.set({ chatOpen: true, chatDraft: '' }), undefined, 'touch-chat')}
      </div>
    </div>
  );
}
