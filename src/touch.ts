// On-screen controls for phones and tablets.
//
// Everything is laid out in the same 1280x720 paper units as the HUD and painted
// onto the same canvas, so a thumb lands where the drawing is whatever the
// screen's real size. The left side is a floating stick, the right side is the
// look, and the buttons sit where the right thumb rests without covering the
// reticle. Menus are not duplicated here: when the overlay is down a tap goes
// through the host's own tap handler, the same one a mouse click uses.
import { PAL, VIEW_H, VIEW_W } from './config';
import type { Game } from './game';
import { paperEllipse, paperText } from './paper';
import { sensMul } from './settings';

/** A finger device rather than a mouse: the overlay should be up at all. */
export function coarsePointer(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches === true;
}

export type TouchButton =
  | 'fire'
  | 'jump'
  | 'reload'
  | 'use'
  | 'leave'
  | 'wheel'
  | 'phone'
  | 'map'
  | 'pause';

interface Btn {
  id: TouchButton;
  x: number;
  y: number;
  r: number;
  label: string;
  /** Small buttons are the top-left column; they take a tap, not a hold. */
  small: boolean;
}

type Role = 'move' | 'look' | 'hold' | 'tap';

interface Finger {
  id: number;
  role: Role;
  /** Where it went down, in game units. */
  ox: number;
  oy: number;
  /** Where it is now. */
  x: number;
  y: number;
  btn?: Btn;
}

/** Look speed per game unit of drag, in the same units the mouse uses. */
const SENS = 0.0034;
/** How far the stick has to leave its centre before it counts as movement. */
const DEAD = 0.22;
// A 16:9 canvas on a phone is about 700 wide, so a game unit is roughly half a
// CSS pixel: these radii are chosen to land on Apple's 44px minimum target.
const STICK_R = 92;
const STICK_REST = { x: 160, y: VIEW_H - 150 };

/** The buttons for this frame: a shop counter keeps fewer of them. */
function buttons(game: Game): Btn[] {
  if (game.interior) {
    return [
      { id: 'use', x: 1148, y: 566, r: 72, label: 'BUY', small: false },
      { id: 'leave', x: 1148, y: 430, r: 46, label: 'EXIT', small: false },
      { id: 'pause', x: 1240, y: 122, r: 40, label: 'II', small: true },
    ];
  }
  return [
    { id: 'fire', x: 1148, y: 566, r: 72, label: 'FIRE', small: false },
    { id: 'jump', x: 1012, y: 640, r: 46, label: 'JUMP', small: false },
    { id: 'use', x: 1012, y: 540, r: 46, label: 'USE', small: false },
    { id: 'reload', x: 1148, y: 430, r: 44, label: 'RELOAD', small: false },
    // Menus across the top, under the wallet: out of the way of both thumbs
    // during a fight, which is where a pause button belongs.
          { id: 'pause', x: 1240, y: 122, r: 40, label: 'II', small: true },
      { id: 'map', x: 1164, y: 122, r: 40, label: 'M', small: true },
      { id: 'phone', x: 1088, y: 122, r: 40, label: 'P', small: true },
      { id: 'wheel', x: 1012, y: 122, r: 40, label: 'W', small: true },
  ];
}

export class Touch {
  /** Whether the overlay belongs on this device at all. */
  on = coarsePointer();
  /** A tap when no overlay was up: menus, the reel, a respawn. */
  onTap: ((x: number, y: number) => void) | null = null;

  private fingers = new Map<number, Finger>();
  private held = new Set<string>();
  private stick = { x: 0, y: 0 };
  /** Buttons a finger is resting on, so a hold can draw as pressed. */
  private pressed = new Set<TouchButton>();

  /** Whether the on-screen controls are up this frame. */
  up(game: Game): boolean {
    if (!this.on) return false;
    if (game.mode !== 'playing') return false;
    if (game.phoneOpen || game.mapOpen || game.wheelOpen) return false;
    return true;
  }

  attach(canvas: HTMLCanvasElement, game: Game): void {
    const pos = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return {
        x: ((ev.clientX - r.left) / r.width) * VIEW_W,
        y: ((ev.clientY - r.top) / r.height) * VIEW_H,
      };
    };

    canvas.addEventListener(
      'pointerdown',
      (ev) => {
        // A mouse or pen is the desktop path's business.
        if (ev.pointerType === 'mouse') return;
        this.on = true;
        const p = pos(ev);
        if (!p) return;
        ev.preventDefault();

        if (!this.up(game)) {
          // The wheel has no button of its own: a finger anywhere takes the
          // spoke under the reticle and puts it away, like letting Tab up.
          if (game.wheelOpen) {
            game.closeWheel(true);
            return;
          }
          // The map, a phone call and the pause menu all want a finger too.
          if (game.mapOpen) {
            game.mapDragStart(p.x, p.y);
            this.fingers.set(ev.pointerId, { id: ev.pointerId, role: 'look', ox: p.x, oy: p.y, x: p.x, y: p.y });
            return;
          }
          if (game.phoneOpen) {
            game.phoneClick(p.x, p.y);
            return;
          }
          this.onTap?.(p.x, p.y);
          return;
        }

        const btn = buttons(game).find((b) => Math.hypot(b.x - p.x, b.y - p.y) <= b.r + 10);
        if (btn) {
          this.pressed.add(btn.id);
          if (btn.id === 'fire') {
            game.shootHeld = true;
            this.fingers.set(ev.pointerId, { id: ev.pointerId, role: 'hold', btn, ox: p.x, oy: p.y, x: p.x, y: p.y });
            return;
          }
          // A tap fires once, on the way down: a shop counter and a pause
          // button should not wait for the finger to come back up.
          this.tap(btn.id, game);
          this.fingers.set(ev.pointerId, { id: ev.pointerId, role: 'tap', btn, ox: p.x, oy: p.y, x: p.x, y: p.y });
          return;
        }

        // Left of the middle is where the feet are; right of it is the eyes.
        const role: Role = p.x < VIEW_W * 0.45 ? 'move' : 'look';
        this.fingers.set(ev.pointerId, { id: ev.pointerId, role, ox: p.x, oy: p.y, x: p.x, y: p.y });
        if (role === 'move') this.steer(game, p.x, p.y, p.x, p.y);
      },
      { passive: false },
    );

    canvas.addEventListener(
      'pointermove',
      (ev) => {
        const f = this.fingers.get(ev.pointerId);
        if (!f) return;
        const p = pos(ev);
        if (!p) return;
        ev.preventDefault();
        if (f.role === 'move') {
          this.steer(game, f.ox, f.oy, p.x, p.y);
        } else if (f.role === 'look') {
          const dx = p.x - f.x;
          const dy = p.y - f.y;
          if (game.mapOpen) game.mapDragMove(p.x, p.y);
          else if (game.wheelOpen) game.wheelMove(dx, dy);
          else if (game.mode === 'playing') {
            const s = SENS * sensMul();
            game.lookBy(dx * s, dy * s);
          }
        }
        f.x = p.x;
        f.y = p.y;
      },
      { passive: false },
    );

    const end = (ev: PointerEvent) => {
      const f = this.fingers.get(ev.pointerId);
      if (!f) return;
      this.fingers.delete(ev.pointerId);
      if (f.role === 'hold') game.shootHeld = false;
      if (f.role === 'move') {
        this.release();
        this.stick.x = 0;
        this.stick.y = 0;
      }
      if (f.btn) this.pressed.delete(f.btn.id);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    window.addEventListener('pointerup', end);

    // Leaving the tab mid-thumb must not leave a stick pushed over.
    window.addEventListener('blur', () => this.release());
  }

  /** Whether the overlay is holding a movement key right now. */
  holding(): boolean {
    return this.held.size > 0;
  }

  /** Let go of the movement keys, leaving a menu's own drag alone. */
  dropKeys(): void {
    for (const k of this.held) this.off(k);
    this.held.clear();
    this.stick.x = 0;
    this.stick.y = 0;
  }

  /** Everything goes down: used when the tab blurs or the run is put away. */
  release(): void {
    this.dropKeys();
    this.fingers.clear();
    this.pressed.clear();
  }

  /** Turn a stick offset into the same keys the keyboard would have pressed. */
  private steer(game: Game, ox: number, oy: number, x: number, y: number): void {
    const dx = Math.max(-1, Math.min(1, (x - ox) / STICK_R));
    const dy = Math.max(-1, Math.min(1, (y - oy) / STICK_R));
    this.stick.x = dx * STICK_R;
    this.stick.y = dy * STICK_R;
    // Screen down is backwards, and the stick is a circle: normalise so a
    // diagonal is not faster than a straight push.
    const len = Math.hypot(dx, dy);
    const live = len > DEAD;
    const nx = live ? dx / len : 0;
    const ny = live ? dy / len : 0;
    this.hold('w', ny < -0.4);
    this.hold('s', ny > 0.4);
    this.hold('a', nx < -0.4);
    this.hold('d', nx > 0.4);
    void game;
  }

  private hold(key: string, on: boolean): void {
    if (on) {
      if (this.held.has(key)) return;
      this.held.add(key);
      this.onKey?.(key, true);
      return;
    }
    if (!this.held.has(key)) return;
    this.held.delete(key);
    this.onKey?.(key, false);
  }

  /** Set by the host, so the keys land on the same set the keyboard uses. */
  onKey: ((key: string, down: boolean) => void) | null = null;

  private off(key: string): void {
    this.onKey?.(key, false);
  }

  private tap(id: TouchButton, game: Game): void {
    switch (id) {
      case 'jump':
        this.hold(' ', true);
        window.setTimeout(() => this.hold(' ', false), 120);
        break;
      case 'reload':
        game.reload();
        break;
      case 'use':
        game.interact();
        break;
      case 'leave':
        game.leaveInterior();
        this.release();
        break;
      case 'wheel':
        if (game.wheelOpen) game.closeWheel(true);
        else game.openWheel();
        break;
      case 'phone':
        game.togglePhone();
        break;
      case 'map':
        game.toggleMap();
        break;
      case 'pause':
        game.openPause();
        this.release();
        break;
      case 'fire':
        break;
    }
  }

  draw(ctx: CanvasRenderingContext2D, game: Game): void {
    if (!this.up(game)) return;
    const list = buttons(game);

    // The stick rests faded where the thumb naturally falls, and comes alive
    // under the finger: a fixed stick fights a moving hand.
    const moving = this.fingers.size > 0 && [...this.fingers.values()].some((f) => f.role === 'move');
    const origin = moving ? [...this.fingers.values()].find((f) => f.role === 'move')! : null;
    const cx = origin ? origin.ox : STICK_REST.x;
    const cy = origin ? origin.oy : STICK_REST.y;
    const alpha = moving ? 0.3 : 0.14;
    paperEllipse(ctx, cx, cy, STICK_R, STICK_R, `rgba(250,246,236,${alpha})`, 7100, 0.6, 26, {
      shadow: 0,
      stroke: `rgba(43,39,36,${alpha + 0.14})`,
    });
    paperEllipse(
      ctx,
      cx + this.stick.x,
      cy + this.stick.y,
      STICK_R * 0.42,
      STICK_R * 0.42,
      `rgba(250,246,236,${moving ? 0.72 : 0.22})`,
      7101,
      0.5,
      20,
      { shadow: 0, stroke: 'rgba(43,39,36,0.5)' },
    );

    for (const b of list) {
      const on = this.pressed.has(b.id);
      const fill = on ? 'rgba(224,173,60,0.92)' : 'rgba(250,246,236,0.62)';
      paperEllipse(ctx, b.x, b.y, b.r, b.r, fill, 7200 + b.x, 0.5, 24, {
        shadow: 0.16,
        stroke: 'rgba(43,39,36,0.72)',
      });
      const size = b.r >= 70 ? 22 : b.small ? 17 : 15;
      paperText(ctx, b.label, b.x, b.y + size * 0.36, size, PAL.black, {
        align: 'center',
        shadow: 0,
        stroke: null,
      });
    }
  }
}
