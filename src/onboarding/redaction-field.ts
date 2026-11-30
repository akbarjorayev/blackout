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
const SECRETS = ['Maria Lopez', '+1 (415) 555-0132', 'maria.lopez@example.com', 'SSN 123-45-6789', '4111 1111 1111 1111',
  'sk-test-9f3kq2', '221B Baker St, London', 'DE89 3704 0044 0532 0130 00', 'DOB 03/04/1996', '$84,000/yr', 'Dr. Chen', 'Passport X1234567',
  'Kenji Tanaka', '+44 20 7946 0958']

const FONT = '15px "Cascadia Mono", ui-monospace, Consolas, monospace';
const LINE_HEIGHT = 34;
const GAP = 12;
const SECRET_EVERY = 5;
const LENS_RADIUS = 150;
const EASE = 0.12;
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

export class RedactionField {
  private readonly context: CanvasRenderingContext2D;
  private fragments: Fragment[] = [];
  private pointer: { x: number; y: number } | null = null;
  private redactAllUntil = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly colors: { text: string; secret: string; bar: string },
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not available.');
    this.context = context;
  }

  start(): void {
    this.layout();
    addEventListener('resize', () => this.layout());
    addEventListener('pointermove', (e) => (this.pointer = { x: e.clientX, y: e.clientY }));
    document.addEventListener('pointerleave', () => (this.pointer = null));
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Redacts every private fragment for a moment, as a response to the user turning protection on. */
  redactAll(): void {
    this.redactAllUntil = performance.now() + REDACT_ALL_MS;
  }

  private layout(): void {
    const ratio = devicePixelRatio || 1;
    this.canvas.width = innerWidth * ratio;
    this.canvas.height = innerHeight * ratio;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.font = FONT;
    this.context.textBaseline = 'middle';
    this.fragments = this.fill(innerWidth, innerHeight);
  }

  /** Deterministic fill so the wall looks the same on every load. */
  private fill(width: number, height: number): Fragment[] {
    const random = seededRandom(7);
    const fragments: Fragment[] = [];
    let n = 0;
    let secretCount = 0;
    for (let y = LINE_HEIGHT / 2; y < height; y += LINE_HEIGHT) {
      let x = -((y * 7) % 90);
      while (x < width) {
        const sensitive = n % SECRET_EVERY === 3;
        const text = sensitive ? SECRETS[secretCount++ % SECRETS.length] : WORDS[Math.floor(random() * WORDS.length)];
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

  private frame(time: number): void {
    const ctx = this.context;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const redactAll = time < this.redactAllUntil;
    for (const f of this.fragments) {
      const target = this.targetCover(f, redactAll);
      f.cover = this.calm ? target : f.cover + (target - f.cover) * EASE;
      this.draw(f);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private targetCover(f: Fragment, redactAll: boolean): number {
    if (!f.sensitive) return 0;
    if (redactAll) return 1;
    if (!this.pointer) return 0;
    const dx = Math.max(f.x - this.pointer.x, 0, this.pointer.x - (f.x + f.width));
    const dy = f.y - this.pointer.y;
    return Math.hypot(dx, dy) < LENS_RADIUS ? 1 : 0;
  }

  private draw(f: Fragment): void {
    const ctx = this.context;
    ctx.globalAlpha = 1 - f.cover;
    ctx.fillStyle = f.sensitive ? this.colors.secret : this.colors.text;
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
    if (f.cover < 0.01) return;

    ctx.fillStyle = this.colors.bar;
    for (const dot of f.dots) {
      if (dot.threshold < f.cover) ctx.fillRect(f.x + dot.dx - DOT_SIZE / 2, f.y + dot.dy, DOT_SIZE, DOT_SIZE);
    }
  }
}
