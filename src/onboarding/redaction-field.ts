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
 * Renders on demand: a frame is drawn only while the pointer moves or a fragment is still fading,
 * so an idle setup page costs no CPU. Plain words never change, so they are drawn once into a
 * cached layer and copied in; only the private fragments are redrawn per frame.
 */
export class RedactionField {
  private readonly context: CanvasRenderingContext2D;
  private readonly wordsLayer = document.createElement('canvas');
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

  private layout(): void {
    const ratio = devicePixelRatio || 1;
    for (const canvas of [this.canvas, this.wordsLayer]) {
      canvas.width = innerWidth * ratio;
      canvas.height = innerHeight * ratio;
    }
    const words = this.wordsLayer.getContext('2d');
    if (!words) throw new Error('Canvas 2D is not available.');
    for (const ctx of [this.context, words]) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = FONT;
      ctx.textBaseline = 'middle';
    }

    const fragments = this.fill(innerWidth, innerHeight);
    this.secrets = fragments.filter((f) => f.sensitive);
    words.fillStyle = this.colors.text;
    for (const f of fragments) if (!f.sensitive) words.fillText(f.text, f.x, f.y);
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
    return dots;
  }

  private requestFrame(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame((t) => this.frame(t));
  }

  private frame(time: number): void {
    this.frameRequested = false;
    const ctx = this.context;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.drawImage(this.wordsLayer, 0, 0, innerWidth, innerHeight);

    const redactAll = time < this.redactAllUntil;
    let settling = redactAll;
    for (const f of this.secrets) {
      const target = this.targetCover(f, redactAll);
      const eased = f.cover + (target - f.cover) * EASE;
      f.cover = this.calm || Math.abs(target - eased) < SETTLED ? target : eased;
      if (f.cover !== target) settling = true;
      this.draw(f);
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

  private draw(f: Fragment): void {
    const ctx = this.context;
    ctx.globalAlpha = 1 - f.cover;
    ctx.fillStyle = this.colors.secret;
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
    if (f.cover < 0.01) return;

    ctx.fillStyle = this.colors.bar;
    for (const dot of f.dots) {
      if (dot.threshold < f.cover) ctx.fillRect(f.x + dot.dx - DOT_SIZE / 2, f.y + dot.dy, DOT_SIZE, DOT_SIZE);
    }
  }
}
