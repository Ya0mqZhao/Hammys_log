import { useEffect, useRef, useState } from 'react';
import type { Activity, Entry, EntryType } from '../shared/types';
import { HAMSTER_FRAMES, HAMSTER_PALETTE, HEART_PIXELS, type HamsterFrameName } from './pixelArt';

type Sky = 'day' | 'dusk' | 'night';

interface HamsterRoomProps {
  activity: Activity;
  latestEntry: Entry | null;
  overlayOpen: boolean;
  dayLabel: string;
  isToday: boolean;
  sky: Sky;
  rubbing: boolean;
  onHeadRub: () => void;
  onOpenWeek: () => void;
  onSelectObject: (type: EntryType) => void;
}

const W = 320;
const H = 180;

const C = {
  bg: '#8bd27d',
  interior: '#b8dda3',
  interiorLight: '#cfeab8',
  frame: '#3b3f68',
  frameLight: '#61669a',
  frameDark: '#2b2e50',
  bed: '#f2d391',
  bedLight: '#ffe9b8',
  bedDark: '#d7ac70',
  bedOrange: '#eeb066',
  white: '#fffdf7',
  grey: '#d6dae3',
  greyDark: '#a9b0c2',
  mint: '#b6dfd0',
  mintLight: '#d6f1e6',
  wheelLine: '#86bbb6',
  glass: '#b8dde5',
  glassLight: '#e4f5f7',
  glassShade: '#98c2cf',
  water: '#85c0d4',
  waterDark: '#5f9db8',
  bowl: '#f2c370',
  bowlLight: '#ffe2a3',
  bowlDark: '#c78d3f',
  metal: '#c7d3da',
  pink: '#e77b6e',
  cream: '#ffe3ad',
  orange: '#f08a3c',
} as const;

interface Spot {
  cx: number;
  footY: number;
  facing: 1 | -1;
}

const WHEEL = { cx: 262, cy: 112, r: 34 } as const;

const SPOTS: Record<Activity, Spot> = {
  idle: { cx: 160, footY: 153, facing: 1 },
  sleep: { cx: 88, footY: 145, facing: 1 },
  // Upright under the bottle with his back to us; the paw holds the tube.
  water: { cx: 55, footY: 151, facing: 1 },
  // Upright behind the bowl, front body and both paws over the rim.
  food: { cx: 140, footY: 143, facing: 1 },
  // Behind the table: footY 131 keeps his head and belly above the tabletop.
  work: { cx: 198, footY: 131, facing: 1 },
  // Inside the wheel circle, feet on the bottom of the inner rim.
  wheel: { cx: WHEEL.cx, footY: WHEEL.cy + WHEEL.r - 4, facing: 1 },
  feeling: { cx: 160, footY: 153, facing: 1 },
};

// Words in a feeling note that point to a room object. Other entry types
// already belong to their object, so they map straight to their own spot.
const FEELING_RULES: Array<{ activity: Activity; pattern: RegExp }> = [
  {
    activity: 'wheel',
    pattern: /\b(commut\w*|on (my|the) way|running|run|jog\w*|wheel|walk\w*|gym|exercise|bike|cycl\w*|travel\w*|late)\b/,
  },
  { activity: 'water', pattern: /\b(drink\w*|drank|sip\w*|water|coffee|tea|milk|juice|latte|cup|thirsty)\b/ },
  { activity: 'food', pattern: /\b(eat\w*|ate|food|lunch|dinner|breakfast|snack\w*|meal|noodle\w*|rice|hungry|bite)\b/ },
  { activity: 'sleep', pattern: /\b(sleep\w*|nap\w*|rest\w*|bed|tired|snooze|dream\w*)\b/ },
  { activity: 'work', pattern: /\b(work\w*|table|report|stud\w*|meeting|wrote|writ\w*|read\w*|office|class)\b/ },
];

/** Pick the room action for the newest log entry. */
export function activityForEntry(entry: Entry): Activity {
  if (entry.type !== 'feeling') return entry.type;
  const text = `${entry.title} ${entry.details}`.toLowerCase();
  let best: { activity: Activity; index: number } | null = null;
  for (const rule of FEELING_RULES) {
    const match = rule.pattern.exec(text);
    if (match && (best === null || match.index < best.index)) {
      best = { activity: rule.activity, index: match.index };
    }
  }
  return best ? best.activity : 'feeling';
}

const STORAGE_KEY = 'manqi-room-last-log';
const WALK_STEP = 8;
const MIN_WALK_TICKS = 5;
const TICK_MS = 125;

interface Scene {
  x: number;
  footY: number;
  facing: 1 | -1;
  target: Activity;
  walking: boolean;
  from: Spot;
  to: Spot;
  totalTicks: number;
  elapsedTicks: number;
}

interface SavedScene {
  entryId: string | null;
  activity: Activity;
}

function readSavedScene(): SavedScene | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedScene>;
    const activity = parsed.activity;
    if (typeof activity !== 'string' || !(activity in SPOTS)) return null;
    return { entryId: typeof parsed.entryId === 'string' ? parsed.entryId : null, activity: activity as Activity };
  } catch {
    return null;
  }
}

function saveSceneState(entryId: string | null, activity: Activity) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ entryId, activity }));
  } catch {
    // A private window may refuse storage. The room still works.
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function beginWalk(scene: Scene, from: Spot, activity: Activity) {
  const to = SPOTS[activity];
  const dx = to.cx - from.cx;
  const dy = to.footY - from.footY;
  const distance = Math.hypot(dx, dy);
  scene.from = { ...from };
  scene.to = { ...to };
  scene.target = activity;
  scene.x = from.cx;
  scene.footY = from.footY;
  scene.facing = distance > 0 ? (dx !== 0 ? (dx > 0 ? 1 : -1) : from.facing) : to.facing;
  scene.walking = distance > 0;
  scene.totalTicks = Math.max(MIN_WALK_TICKS, Math.round(distance / WALK_STEP));
  scene.elapsedTicks = 0;
}

function jumpScene(scene: Scene, activity: Activity) {
  const to = SPOTS[activity];
  scene.x = to.cx;
  scene.footY = to.footY;
  scene.facing = to.facing;
  scene.target = activity;
  scene.walking = false;
  scene.from = { ...to };
  scene.to = { ...to };
  scene.totalTicks = 1;
  scene.elapsedTicks = 0;
}

function createScene(activity: Activity, entryId: string | null, isToday: boolean): Scene {
  const target = SPOTS[activity];
  const base: Scene = {
    x: target.cx,
    footY: target.footY,
    facing: target.facing,
    target: activity,
    walking: false,
    from: { ...target },
    to: { ...target },
    totalTicks: 1,
    elapsedTicks: 0,
  };
  if (!isToday || prefersReducedMotion()) return base;

  // On the first load after the newest log changed, walk from the last spot.
  const saved = readSavedScene();
  if (saved) {
    if (saved.entryId !== entryId) beginWalk(base, SPOTS[saved.activity], activity);
  } else if (entryId !== null) {
    // A new device has no saved spot yet. Walk in from the middle of the room
    // so the newest log still gets a visible walk on load.
    beginWalk(base, SPOTS.idle, activity);
  }
  return base;
}

function stepScene(scene: Scene) {
  if (!scene.walking) return;
  scene.elapsedTicks += 1;
  const t = Math.min(1, scene.elapsedTicks / scene.totalTicks);
  const dx = scene.to.cx - scene.from.cx;
  scene.x = scene.from.cx + dx * t;
  scene.footY = scene.from.footY + (scene.to.footY - scene.from.footY) * t;
  if (dx !== 0) scene.facing = dx > 0 ? 1 : -1;
  if (t >= 1) {
    scene.x = scene.to.cx;
    scene.footY = scene.to.footY;
    scene.facing = scene.to.facing;
    scene.walking = false;
  }
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function pixelCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy += 1) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
  }
}

function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, thickness = 2) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    rect(ctx, x, y, thickness, thickness, color);
  }
}

// A fixed set of crumbs so the bedding never flickers between frames.
const BEDDING_BITS: Array<{ x: number; y: number; w: number; h: number; color: string }> = [];
{
  let seed = 1831;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 70; i += 1) {
    const x = 25 + Math.floor(next() * 268);
    const y = 146 + Math.floor(next() * 10);
    const w = 1 + Math.floor(next() * 3);
    const h = 1;
    const pick = next();
    const color = pick < 0.45 ? C.bedLight : pick < 0.8 ? C.bedDark : C.bedOrange;
    BEDDING_BITS.push({ x, y, w, h, color });
  }
}

function drawBed(ctx: CanvasRenderingContext2D) {
  // Plain small white pixel bed with hard white and grey planes.
  rect(ctx, 62, 124, 5, 21, C.white);
  rect(ctx, 62, 124, 2, 21, C.grey);
  rect(ctx, 61, 122, 7, 2, C.greyDark);
  rect(ctx, 67, 133, 48, 10, C.white);
  rect(ctx, 67, 140, 48, 4, C.grey);
  rect(ctx, 111, 133, 4, 10, C.grey);
  rect(ctx, 67, 144, 5, 4, C.greyDark);
  rect(ctx, 110, 144, 5, 4, C.greyDark);
  // One small white pillow with a grey underside.
  rect(ctx, 70, 128, 14, 6, C.white);
  rect(ctx, 70, 133, 14, 1, C.grey);
  rect(ctx, 70, 128, 2, 6, C.grey);
}

function drawBowl(ctx: CanvasRenderingContext2D, active: boolean, tick: number) {
  // Flat bowl with a dark pixel outline and pale food.
  rect(ctx, 123, 138, 34, 2, C.frame);
  rect(ctx, 121, 140, 2, 4, C.frame);
  rect(ctx, 157, 140, 2, 4, C.frame);
  rect(ctx, 124, 142, 30, 3, C.bowl);
  rect(ctx, 127, 145, 24, 3, C.bowl);
  rect(ctx, 132, 148, 14, 2, C.frame);
  rect(ctx, 126, 140, 28, 2, C.bowlLight);
  rect(ctx, 130, 141, 5, 2, C.bowlDark);
  rect(ctx, 138, 141, 4, 2, C.bowlDark);
  rect(ctx, 146, 141, 5, 2, C.bowlDark);
  // Food seeds on the rim.
  const nibble = active && tick % 2 === 0 ? 1 : 0;
  rect(ctx, 129 + nibble, 137, 4, 2, C.orange);
  rect(ctx, 136, 136, 4, 2, C.cream);
  rect(ctx, 144 - nibble, 137, 4, 2, C.bowlLight);
  rect(ctx, 151, 138, 3, 2, C.orange);
}

function drawTable(ctx: CanvasRenderingContext2D, active: boolean, tick: number) {
  rect(ctx, 183, 129, 40, 6, C.frame);
  rect(ctx, 185, 130, 36, 4, '#d99b53');
  rect(ctx, 185, 131, 36, 1, '#f1bd75');
  // Legs with a hard tan stripe.
  rect(ctx, 186, 135, 4, 13, C.frame);
  rect(ctx, 187, 135, 2, 12, '#c98d47');
  rect(ctx, 216, 135, 4, 13, C.frame);
  rect(ctx, 217, 135, 2, 12, '#c98d47');
  rect(ctx, 185, 146, 6, 2, C.frame);
  rect(ctx, 215, 146, 6, 2, C.frame);
  // Notebook. Manqi holds the pencil over this page.
  rect(ctx, 189, 125, 14, 5, C.frame);
  rect(ctx, 190, 125, 12, 4, C.white);
  rect(ctx, 194, 125, 1, 4, C.grey);
  // Small mug at the right side of the table.
  rect(ctx, 213, 121, 8, 7, C.mint);
  rect(ctx, 213, 121, 8, 2, C.frame);
  rect(ctx, 215, 123, 4, 3, C.mintLight);
  rect(ctx, 221, 123, 2, 4, C.mint);
  if (active) {
    const lift = tick % 2 === 0 ? 0 : 1;
    rect(ctx, 215, 118 - lift, 2, 2, C.white);
    rect(ctx, 218, 116 + lift, 2, 2, C.white);
  }
}

// Manqi's right arm reaches from his side to the notebook. His paw holds a
// small pencil, and the pencil head moves across the page as he writes.
function drawWritingHand(ctx: CanvasRenderingContext2D, spot: Spot, tick: number) {
  const P = HAMSTER_PALETTE;
  const cx = Math.round(spot.cx);
  const stroke = tick % 4;
  const dx = stroke === 1 || stroke === 3 ? 1 : stroke === 2 ? 2 : 0;
  const dy = stroke === 2 ? 1 : 0;
  const x = cx + dx;
  // The paw stays just above the tabletop edge (y 129), over the notebook.
  const y = 123 + dy;
  // Arm from his chest down to the paw, in front of the table.
  rect(ctx, cx + 8, 121, 3, 4, P.orange);
  rect(ctx, cx + 6, 122, 3, 3, P.orange);
  rect(ctx, cx + 4, 123, 3, 2, P.orange);
  rect(ctx, cx + 8, 124, 3, 1, P.orangeDark);
  rect(ctx, cx + 6, 124, 3, 1, P.orangeDark);
  // Pencil on the notebook page: orange shaft, wood tip, dark point, pink eraser.
  rect(ctx, x - 9, y + 4, 1, 1, P.ink);
  rect(ctx, x - 8, y + 3, 2, 2, P.creamDark);
  rect(ctx, x - 6, y + 2, 6, 2, P.orange);
  rect(ctx, x - 6, y + 3, 6, 1, P.orangeDark);
  rect(ctx, x, y + 2, 1, 2, P.pink);
  // Paw over the pencil, with a soft shadow underneath.
  rect(ctx, x, y, 5, 3, P.creamLight);
  rect(ctx, x, y + 3, 5, 1, P.creamDark);
  rect(ctx, x + 2, y, 1, 2, P.creamDark);
}

// Both front paws rest on the food bowl rim. They tap the rim in turn while he
// nibbles, with short orange arms from his sides behind them.
function drawEatingPaws(ctx: CanvasRenderingContext2D, spot: Spot, tick: number) {
  const P = HAMSTER_PALETTE;
  const cx = Math.round(spot.cx);
  const leftLift = tick % 2 === 0 ? 0 : 1;
  const rightLift = tick % 2 === 0 ? 1 : 0;
  rect(ctx, cx - 12, 138, 3, 3, P.orange);
  rect(ctx, cx + 9, 138, 3, 3, P.orange);
  rect(ctx, cx - 12, 140, 3, 1, P.orangeDark);
  rect(ctx, cx + 9, 140, 3, 1, P.orangeDark);
  rect(ctx, cx - 12, 137 - leftLift, 6, 3, P.creamLight);
  rect(ctx, cx - 12, 139 - leftLift, 6, 1, P.creamDark);
  rect(ctx, cx - 10, 137 - leftLift, 1, 2, P.creamDark);
  rect(ctx, cx + 6, 137 - rightLift, 6, 3, P.creamLight);
  rect(ctx, cx + 6, 139 - rightLift, 6, 1, P.creamDark);
  rect(ctx, cx + 8, 137 - rightLift, 1, 2, P.creamDark);
}

function drawWaterBottle(ctx: CanvasRenderingContext2D, active: boolean, tick: number) {
  // Hanger and cap.
  rect(ctx, 43, 49, 12, 3, C.frame);
  rect(ctx, 39, 52, 20, 4, C.frame);
  rect(ctx, 37, 56, 24, 4, C.frame);
  rect(ctx, 44, 50, 6, 1, C.frameLight);
  // Glass body with stepped pixel corners.
  rect(ctx, 40, 60, 20, 3, C.glass);
  rect(ctx, 38, 63, 24, 52, C.glass);
  rect(ctx, 40, 115, 20, 2, C.glass);
  rect(ctx, 40, 63, 3, 48, C.glassLight);
  rect(ctx, 58, 63, 3, 48, C.glassShade);
  // Water, with a hard pixel surface.
  rect(ctx, 42, 83, 17, 30, C.water);
  rect(ctx, 42, 82, 5, 1, C.water);
  rect(ctx, 48, 81, 6, 1, C.water);
  rect(ctx, 55, 82, 4, 1, C.water);
  rect(ctx, 42, 108, 17, 5, C.waterDark);
  rect(ctx, 44, 88, 2, 9, C.glassLight);
  // Dark indigo bracket around the middle.
  rect(ctx, 35, 88, 4, 6, C.frame);
  rect(ctx, 37, 89, 26, 4, C.frame);
  rect(ctx, 63, 88, 4, 6, C.frame);
  rect(ctx, 41, 89, 6, 1, C.frameLight);
  // Spout and angled tip.
  rect(ctx, 47, 117, 6, 4, C.frame);
  rect(ctx, 48, 121, 4, 8, C.metal);
  rect(ctx, 45, 131, 3, 3, C.metal);
  rect(ctx, 48, 129, 3, 3, C.metal);
  rect(ctx, 42, 134, 4, 3, C.glassLight);
  rect(ctx, 44, 133, 3, 2, C.metal);
  if (active) {
    const dropY = tick % 3;
    rect(ctx, 42, 137 + dropY * 2, 2, 2, C.waterDark);
    rect(ctx, 39, 141 + ((tick + 1) % 3), 2, 2, C.water);
  }
}

function drawWheel(ctx: CanvasRenderingContext2D, active: boolean, tick: number) {
  const { cx, cy, r } = WHEEL;
  pixelCircle(ctx, cx, cy, r, C.frame);
  pixelCircle(ctx, cx, cy, r - 4, C.mint);
  // Flat highlight blocks inside the wheel.
  rect(ctx, cx - 22, cy - 18, 8, 2, C.mintLight);
  rect(ctx, cx - 26, cy - 12, 4, 4, C.mintLight);
  // Spokes turn while Manqi runs, and stay still otherwise.
  const angle = active ? (tick * Math.PI) / 6 : 0.55;
  for (let i = 0; i < 4; i += 1) {
    const a = angle + (i * Math.PI) / 2;
    pixelLine(ctx, cx, cy, cx + Math.round(Math.cos(a) * (r - 7)), cy + Math.round(Math.sin(a) * (r - 7)), C.wheelLine, 1);
  }
  // Hub.
  rect(ctx, cx - 4, cy - 4, 8, 8, C.frame);
  rect(ctx, cx - 2, cy - 2, 4, 4, C.mint);
  // Simple pixel stand on the bedding.
  rect(ctx, cx - 12, cy + r - 1, 24, 3, C.frame);
  rect(ctx, cx - 18, cy + r + 2, 36, 2, C.frameDark);
}

function pixelRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, rOuter: number, rInner: number, color: string) {
  ctx.fillStyle = color;
  for (let dy = -rOuter; dy <= rOuter; dy += 1) {
    const outer = Math.floor(Math.sqrt(rOuter * rOuter - dy * dy));
    if (Math.abs(dy) > rInner) {
      ctx.fillRect(cx - outer, cy + dy, outer * 2 + 1, 1);
    } else {
      const inner = Math.floor(Math.sqrt(rInner * rInner - dy * dy));
      const band = outer - inner;
      if (band > 0) {
        ctx.fillRect(cx - outer, cy + dy, band, 1);
        ctx.fillRect(cx + inner + 1, cy + dy, band, 1);
      }
    }
  }
}

// Redraw the wheel rim after Manqi so he stays inside the circle.
function drawWheelRim(ctx: CanvasRenderingContext2D) {
  pixelRing(ctx, WHEEL.cx, WHEEL.cy, WHEEL.r, WHEEL.r - 4, C.frame);
}

function drawHamster(
  ctx: CanvasRenderingContext2D,
  frame: HamsterFrameName,
  spot: Spot,
  xShift: number,
  yShift = 0,
) {
  const top = spot.footY - 20 + yShift;
  for (const part of HAMSTER_FRAMES[frame]) {
    const x =
      spot.facing === 1
        ? spot.cx - 15 + part.x + xShift
        : spot.cx + 15 - (part.x + part.w) - xShift;
    rect(ctx, x, top + part.y, part.w, part.h, part.color);
  }
}

function drawPixelHeart(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  for (const [hx, hy] of HEART_PIXELS) ctx.fillRect(x + hx, y + hy, 1, 1);
}

function drawPixelZ(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  rect(ctx, x, y, 5, 1, color);
  rect(ctx, x + 3, y + 1, 1, 1, color);
  rect(ctx, x + 2, y + 2, 1, 1, color);
  rect(ctx, x + 1, y + 3, 1, 1, color);
  rect(ctx, x, y + 4, 5, 1, color);
}

function pickFrame(activity: Activity, tick: number, rubbing: boolean): { frame: HamsterFrameName; xShift: number } {
  if (rubbing) return { frame: 'happy', xShift: 0 };
  switch (activity) {
    case 'sleep':
      return { frame: 'sleep', xShift: 0 };
    case 'water':
      return { frame: 'drinkBack', xShift: 0 };
    case 'food':
      return { frame: tick % 2 === 0 ? 'eat' : 'eatBlink', xShift: 0 };
    case 'wheel':
      return { frame: tick % 2 === 0 ? 'walkA' : 'walkB', xShift: tick % 4 < 2 ? -1 : 1 };
    case 'work':
      return { frame: tick % 4 === 0 ? 'workBlink' : 'work', xShift: 0 };
    case 'feeling':
      return { frame: tick % 6 === 0 ? 'blink' : 'idle', xShift: 0 };
    default:
      return { frame: tick % 5 === 0 ? 'blink' : 'idle', xShift: 0 };
  }
}

function drawRoom(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  tick: number,
  rubbing: boolean,
) {
  ctx.imageSmoothingEnabled = false;
  rect(ctx, 0, 0, W, H, C.bg);

  // The object reacts only after Manqi arrives. During a walk nothing is active.
  const activity: Activity | null = scene.walking ? null : scene.target;
  const spot: Spot = {
    cx: Math.round(scene.x),
    footY: Math.round(scene.footY),
    facing: scene.facing,
  };

  // Everything inside the glass tank is clipped to the interior.
  ctx.save();
  ctx.beginPath();
  ctx.rect(23, 49, 273, 108);
  ctx.clip();

  rect(ctx, 23, 49, 273, 108, C.interior);
  // Hard glass highlights, no blur.
  rect(ctx, 27, 52, 34, 2, C.interiorLight);
  rect(ctx, 27, 54, 10, 2, C.interiorLight);
  rect(ctx, 270, 52, 21, 2, C.interiorLight);

  // Cream bedding strip with a chipped top edge.
  rect(ctx, 23, 147, 273, 10, C.bed);
  rect(ctx, 23, 155, 273, 2, C.bedDark);
  for (let x = 24; x < 296; x += 7) {
    const h = 1 + ((x * 3) % 3);
    rect(ctx, x, 147 - h, 4, h, C.bed);
  }
  for (const bit of BEDDING_BITS) rect(ctx, bit.x, bit.y, bit.w, bit.h, bit.color);

  drawWaterBottle(ctx, activity === 'water', tick);
  drawBed(ctx);
  drawWheel(ctx, activity === 'wheel', tick);
  // The eating bowl is drawn later, in front of his belly.
  if (activity !== 'food') drawBowl(ctx, false, tick);

  if (activity === 'work') {
    // Manqi sits behind the table. Draw him first, so the tabletop hides his
    // lower body, then add the writing paw and pencil in front of it.
    const writeFrame: HamsterFrameName = rubbing ? 'workHappy' : tick % 4 === 0 ? 'workBlink' : 'work';
    drawHamster(ctx, writeFrame, spot, 0);
    drawTable(ctx, true, tick);
    if (!rubbing) drawWritingHand(ctx, spot, tick);
  } else {
    drawTable(ctx, false, tick);
    const hidesGround = scene.target === 'wheel' || scene.target === 'work' || scene.target === 'food';
    if (!hidesGround) {
      // A flat two-pixel ground line under Manqi.
      rect(ctx, spot.cx - 14, Math.min(156, spot.footY + 1), 28, 2, activity === 'sleep' ? C.grey : C.bedDark);
    }
    let frame: HamsterFrameName;
    let xShift = 0;
    let yShift = 0;
    if (rubbing) {
      // Keep his back to us while he drinks and his front at the bowl.
      if (!scene.walking && scene.target === 'water') frame = 'drinkBack';
      else if (!scene.walking && scene.target === 'food') frame = 'eatHappy';
      else frame = 'happy';
    } else if (scene.walking) {
      frame = tick % 2 === 0 ? 'walkA' : 'walkB';
    } else {
      ({ frame, xShift } = pickFrame(scene.target, tick, false));
      // Small nod over the bowl as he nibbles.
      if (scene.target === 'food') yShift = tick % 2;
    }
    drawHamster(ctx, frame, spot, xShift, yShift);
    if (activity === 'food') {
      // Bowl hides his lower body, then both paws go on the rim.
      drawBowl(ctx, true, tick);
      drawEatingPaws(ctx, spot, tick);
    }
    if (activity === 'wheel') drawWheelRim(ctx);
  }

  const top = spot.footY - 20;
  if (activity === 'sleep' && !rubbing) {
    const zTick = tick % 4;
    drawPixelZ(ctx, spot.cx + 17, top - 8 - zTick, C.frame);
    drawPixelZ(ctx, spot.cx + 24, top - 15 - zTick, C.frameLight);
  }

  if (activity === 'water' && !rubbing) {
    // Small pixel drops between the spout and Manqi.
    const drop = tick % 3;
    rect(ctx, 40, 136 + drop * 2, 2, 2, C.waterDark);
    rect(ctx, 38, 142 + drop, 2, 1, C.water);
  }

  ctx.restore();

  // Dark indigo tank frame.
  rect(ctx, 16, 42, 288, 7, C.frame);
  rect(ctx, 16, 157, 288, 8, C.frame);
  rect(ctx, 16, 49, 7, 108, C.frame);
  rect(ctx, 296, 49, 7, 108, C.frame);
  // Hard flat highlights on the frame.
  rect(ctx, 20, 42, 62, 2, C.frameLight);
  rect(ctx, 20, 44, 18, 1, C.frameLight);
  rect(ctx, 20, 158, 24, 1, C.frameLight);
  rect(ctx, 20, 162, 64, 2, C.frameDark);
  // Handle on top.
  rect(ctx, 122, 22, 76, 6, C.frame);
  rect(ctx, 122, 28, 6, 16, C.frame);
  rect(ctx, 192, 28, 6, 16, C.frame);
  rect(ctx, 128, 22, 38, 2, C.frameLight);
  rect(ctx, 122, 28, 2, 9, C.frameLight);
  rect(ctx, 192, 34, 2, 8, C.frameDark);

  // Happy hearts float above Manqi after a head rub.
  if (rubbing) {
    for (let i = 0; i < 3; i += 1) {
      const age = (tick + i * 5) % 16;
      if (age > 13) continue;
      const hx = Math.round(spot.cx - 20 + i * 13 + (i === 1 ? 3 : 0));
      const hy = Math.round(top - 3 - age);
      drawPixelHeart(ctx, hx, hy, i === 1 ? C.pink : C.orange);
      if (i === 1) {
        rect(ctx, hx + 2, hy + 1, 1, 1, C.white);
        rect(ctx, hx + 1, hy + 2, 1, 1, C.white);
      }
    }
  }
}

interface ObjectHotspot {
  type: EntryType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Tap areas for the room objects, in the 320 x 180 canvas grid.
const OBJECT_HOTSPOTS: ObjectHotspot[] = [
  { type: 'sleep', label: 'Bed', x: 58, y: 118, w: 60, h: 32 },
  { type: 'water', label: 'Water bottle', x: 32, y: 44, w: 38, h: 80 },
  { type: 'food', label: 'Food bowl', x: 119, y: 128, w: 43, h: 25 },
  { type: 'work', label: 'Table', x: 181, y: 114, w: 46, h: 36 },
  { type: 'wheel', label: 'Wheel', x: 228, y: 76, w: 68, h: 74 },
];

function boxStyle(x: number, y: number, w: number, h: number) {
  return {
    left: `${(x / W) * 100}%`,
    top: `${(y / H) * 100}%`,
    width: `${(w / W) * 100}%`,
    height: `${(h / H) * 100}%`,
  };
}

export function HamsterRoom({
  activity,
  latestEntry,
  overlayOpen,
  isToday,
  dayLabel,
  rubbing,
  onHeadRub,
  onOpenWeek,
  onSelectObject,
}: HamsterRoomProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const entryId = latestEntry?.id ?? null;
  const sceneRef = useRef<Scene | null>(null);
  if (sceneRef.current === null) {
    sceneRef.current = createScene(activity, entryId, isToday);
  }
  const initialScene = sceneRef.current;
  const [hitSpot, setHitSpot] = useState<Spot>(() => ({
    cx: Math.round(initialScene.x),
    footY: Math.round(initialScene.footY),
    facing: initialScene.facing,
  }));
  const lastActivity = useRef(activity);
  const rubbingRef = useRef(rubbing);
  const paintRef = useRef<(() => void) | null>(null);

  // A new newest log makes Manqi walk to the matching object on today's room.
  // An open log popup hides the room, so hold the walk until the popup closes.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || overlayOpen) return;
    if (activity !== lastActivity.current) {
      lastActivity.current = activity;
      if (prefersReducedMotion()) {
        jumpScene(scene, activity);
      } else {
        beginWalk(scene, { cx: scene.x, footY: scene.footY, facing: scene.facing }, activity);
      }
      const spot = SPOTS[activity];
      if (!scene.walking) setHitSpot({ cx: spot.cx, footY: spot.footY, facing: spot.facing });
      paintRef.current?.();
    }
    if (isToday) saveSceneState(entryId, activity);
  }, [activity, entryId, isToday, overlayOpen]);

  useEffect(() => {
    rubbingRef.current = rubbing;
    paintRef.current?.();
  }, [rubbing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let raf = 0;
    let last = 0;
    let tick = 0;

    const paint = () => {
      ctx.imageSmoothingEnabled = false;
      const scene = sceneRef.current;
      if (scene) drawRoom(ctx, scene, tick, rubbingRef.current);
    };
    paintRef.current = paint;

    paint();
    if (prefersReducedMotion()) {
      return () => {
        paintRef.current = null;
      };
    }

    const loop = (time: number) => {
      if (time - last >= TICK_MS) {
        tick += 1;
        last = time;
        const scene = sceneRef.current;
        if (scene) {
          const wasWalking = scene.walking;
          stepScene(scene);
          if (wasWalking) {
            setHitSpot({ cx: Math.round(scene.x), footY: Math.round(scene.footY), facing: scene.facing });
          }
        }
        paint();
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(raf);
      paintRef.current = null;
    };
  }, []);

  const hitStyle = boxStyle(hitSpot.cx - 15, hitSpot.footY - 22, 30, 26);

  return (
    <div className="room-panel">
      <div className="room-stage">
        <canvas
          ref={canvasRef}
          className="room-canvas"
          width={W}
          height={H}
          role="img"
          aria-label={`Pixel game room with Manqi the hamster. ${dayLabel}.`}
        />
        <button
          type="button"
          className="room-day-tag"
          onClick={onOpenWeek}
          aria-label={`${dayLabel}. Open the week view`}
        >
          {dayLabel}
        </button>
        {OBJECT_HOTSPOTS.map((object) => (
          <button
            key={object.type}
            type="button"
            className="object-hit"
            style={boxStyle(object.x, object.y, object.w, object.h)}
            onClick={() => onSelectObject(object.type)}
            aria-label={`${object.label}. Open the ${object.label.toLowerCase()} log`}
          >
            <span className="object-hit-tag" aria-hidden="true">{object.label}</span>
          </button>
        ))}
        <button
          type="button"
          className="hamster-hit"
          style={hitStyle}
          onClick={onHeadRub}
          aria-label="Tap Manqi for a head rub"
        />
      </div>
    </div>
  );
}
