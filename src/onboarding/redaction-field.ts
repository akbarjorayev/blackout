import { fakeSecrets } from './fake-identities';

/**
 * Background canvas for the setup page: a wall of chat-like text in which only the private
 * fragments dissolve into dots near the pointer, the way Blackout treats a real prompt.
 */

interface Dot {
  readonly dx: number;
  readonly dy: number;
  /** The fragment's cover level at which this dot appears; scattered so redaction dissolves in, not wipes. */
  readonly threshold: number;
}

interface Fragment {
  readonly text: string;
  readonly sensitive: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly dots: readonly Dot[];
  /** 0 = readable, 1 = fully redacted; eased toward its target every frame. */
  cover: number;
}

const WORDS = ['write', 'me', 'a', 'cover', 'letter', 'for', 'the', 'job', 'my', 'name', 'is', 'and', 'I', 'live', 'at',
  'please', 'call', 'email', 'thanks', 'summarize', 'this', 'contract', 'diagnosis', 'salary', 'with', 'from', 'today'];

const FONT = '15px "Cascadia Mono", ui-monospace, Consolas, monospace';
const LINE_HEIGHT = 34;
const GAP = 12;
const SECRET_EVERY = 5;
const LENS_RADIUS = 150;
const EASE = 0.12;
/** Close enough to the target that further easing is invisible, so the frame loop can stop. */
const SETTLED = 0.005;
/** A fragment's repaint box: covers its glyphs and dot bar, and stays clear of neighbours (GAP, LINE_HEIGHT). */
const BOX_PAD = 3;
const BOX_HALF_HEIGHT = 13;
const DOT_SPACING = 4;
const DOT_SIZE = 2;
const BAR_HEIGHT = 18;
/** How long every private fragment stays redacted after the user turns protection on. */
const REDACT_ALL_MS = 1600;

/** Small seeded PRNG so the dot scatter is identical on every load. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FieldColors {
  readonly text: string;
  readonly secret: string;
  readonly bar: string;
}

/**
 * Renders on demand and only where something changed. The wall is painted once; after that a frame
 * runs only while the pointer moves or a fade is settling, and repaints just the private fragments
 * whose cover changed. Fragments never overlap, so each one can be cleared and redrawn in its own box.
 */
export class RedactionField {
  private readonly context: CanvasRenderingContext2D;
  private secrets: Fragment[] = [];
  private pointer: { x: number; y: number } | null = null;
  private redactAllUntil = 0;
  private frameRequested = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private colors: FieldColors,
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not available.');
    this.context = context;
  }

  start(): void {
    this.layout();
    addEventListener('resize', () => this.layout());
    addEventListener('pointermove', (e) => {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.requestFrame();
    });
    document.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.requestFrame();
    });
  }

  /** Called when the system theme changes. */
  setColors(colors: FieldColors): void {
    this.colors = colors;
    this.layout();
  }

  /** Redacts every private fragment for a moment, as a response to the user turning protection on. */
  redactAll(): void {
    this.redactAllUntil = performance.now() + REDACT_ALL_MS;
    this.requestFrame();
  }

  /** Full repaint: only on load, resize and theme change. */
  private layout(): void {
    const ratio = devicePixelRatio || 1;
    this.canvas.width = innerWidth * ratio;
    this.canvas.height = innerHeight * ratio;
    const ctx = this.context;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = FONT;
    ctx.textBaseline = 'middle';

    const fragments = this.fill(innerWidth, innerHeight);
    this.secrets = fragments.filter((f) => f.sensitive);
    ctx.fillStyle = this.colors.text;
    for (const f of fragments) if (!f.sensitive) ctx.fillText(f.text, f.x, f.y);
    for (const f of this.secrets) this.draw(f);
    this.requestFrame();
  }

  /** Deterministic fill so the wall looks the same on every load. */
  private fill(width: number, height: number): Fragment[] {
    const random = seededRandom(7);
    const fragments: Fragment[] = [];
    const nextSecret = fakeSecrets(random);
    let n = 0;
    for (let y = LINE_HEIGHT / 2; y < height; y += LINE_HEIGHT) {
      let x = -((y * 7) % 90);
      while (x < width) {
        const sensitive = n % SECRET_EVERY === 3;
        const text = sensitive ? nextSecret() : WORDS[Math.floor(random() * WORDS.length)];
        const w = this.context.measureText(text).width;
        fragments.push({ text, sensitive, x, y, width: w, dots: sensitive ? this.scatter(w, random) : [], cover: 0 });
        x += w + GAP;
        n++;
      }
    }
    return fragments;
  }

  private scatter(width: number, random: () => number): Dot[] {
    const dots: Dot[] = [];
    for (let dx = 0; dx < width + DOT_SPACING; dx += DOT_SPACING) {
      for (let dy = -BAR_HEIGHT / 2; dy < BAR_HEIGHT / 2; dy += DOT_SPACING) dots.push({ dx, dy, threshold: random() });
    }
    // Sorted by threshold, so drawing a cover level walks only the dots that are visible at it.
    return dots.sort((a, b) => a.threshold - b.threshold);
  }

  private requestFrame(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame((t) => this.frame(t));
  }

  private frame(time: number): void {
    this.frameRequested = false;
    const redactAll = time < this.redactAllUntil;
    let settling = redactAll;
    for (const f of this.secrets) {
      const target = this.targetCover(f, redactAll);
      if (f.cover === target) continue;
      const eased = f.cover + (target - f.cover) * EASE;
      f.cover = this.calm || Math.abs(target - eased) < SETTLED ? target : eased;
      if (f.cover !== target) settling = true;
      this.repaint(f);
    }
    if (settling) this.requestFrame();
  }

  private targetCover(f: Fragment, redactAll: boolean): number {
    if (redactAll) return 1;
    if (!this.pointer) return 0;
    const dx = Math.max(f.x - this.pointer.x, 0, this.pointer.x - (f.x + f.width));
    const dy = f.y - this.pointer.y;
    return Math.hypot(dx, dy) < LENS_RADIUS ? 1 : 0;
  }

  private repaint(f: Fragment): void {
    this.context.clearRect(f.x - BOX_PAD, f.y - BOX_HALF_HEIGHT, f.width + DOT_SPACING + 2 * BOX_PAD, 2 * BOX_HALF_HEIGHT);
    this.draw(f);
  }

  private draw(f: Fragment): void {
    const ctx = this.context;
    ctx.globalAlpha = 1 - f.cover;
    ctx.fillStyle = this.colors.secret;
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
    if (f.cover < 0.01) return;

    // One path and one fill per fragment: hundreds of separate fillRect calls per frame were the main cost.
    ctx.beginPath();
    for (const dot of f.dots) {
      if (dot.threshold >= f.cover) break;
      ctx.rect(f.x + dot.dx - DOT_SIZE / 2, f.y + dot.dy, DOT_SIZE, DOT_SIZE);
    }
    ctx.fillStyle = this.colors.bar;
    ctx.fill();
  }
}
