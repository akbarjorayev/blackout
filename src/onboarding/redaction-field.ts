/**
 * Background canvas for the setup page: a wall of chat-like text in which only the private
 * fragments get blacked out near the pointer, the way Blackout treats a real prompt.
 */

interface Fragment {
  readonly text: string;
  readonly sensitive: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** 0 = readable, 1 = fully redacted; eased toward its target every frame. */
  cover: number;
}

const WORDS = ['write', 'me', 'a', 'cover', 'letter', 'for', 'the', 'job', 'my', 'name', 'is', 'and', 'I', 'live', 'at',
  'please', 'call', 'email', 'thanks', 'summarize', 'this', 'contract', 'diagnosis', 'salary', 'with', 'from', 'today'];
const SECRETS = ['AB1234567', '+998 90 123 45 67', 'aziza.k@example.com', 'Aziza Karimova', '4111 1111 1111 1111',
  'sk-test-9f3kq2', '12 Amir Temur St, apt 4', '31010199912345', 'DOB 03.04.2006', '$2,400/mo', 'Dr. Rahimov', 'GB82 WEST 1234'];

const FONT = '15px "Cascadia Mono", ui-monospace, Consolas, monospace';
const LINE_HEIGHT = 34;
const GAP = 12;
const SECRET_EVERY = 5;
const LENS_RADIUS = 150;
const EASE = 0.18;
const SWEEP_SPEED = 1400; // px per second
const DOT_SPACING = 4;
const DOT_RADIUS = 1.1;

export class RedactionField {
  private readonly context: CanvasRenderingContext2D;
  private fragments: Fragment[] = [];
  private pointer: { x: number; y: number } | null = null;
  private sweepX: number | null = null;
  private lastTime = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly dots: CanvasPattern;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly colors: { text: string; secret: string; bar: string },
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not available.');
    this.context = context;
    this.dots = this.dotPattern();
  }

  /** Redaction drawn as a fine dot grid rather than a solid block. */
  private dotPattern(): CanvasPattern {
    const tile = document.createElement('canvas');
    tile.width = tile.height = DOT_SPACING;
    const ctx = tile.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available.');
    ctx.fillStyle = this.colors.bar;
    ctx.beginPath();
    ctx.arc(DOT_SPACING / 2, DOT_SPACING / 2, DOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    const pattern = this.context.createPattern(tile, 'repeat');
    if (!pattern) throw new Error('Could not create the redaction pattern.');
    return pattern;
  }

  start(): void {
    this.layout();
    addEventListener('resize', () => this.layout());
    addEventListener('pointermove', (e) => (this.pointer = { x: e.clientX, y: e.clientY }));
    document.addEventListener('pointerleave', () => (this.pointer = null));
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Redacts every private fragment with one left-to-right pass, as a response to the user turning protection on. */
  sweep(): void {
    this.sweepX = 0;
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
    const fragments: Fragment[] = [];
    let n = 0;
    for (let y = LINE_HEIGHT / 2; y < height; y += LINE_HEIGHT) {
      let x = -((y * 7) % 90);
      while (x < width) {
        const sensitive = n % SECRET_EVERY === 3;
        const text = sensitive ? SECRETS[(n * 7) % SECRETS.length] : WORDS[(n * 11) % WORDS.length];
        const w = this.context.measureText(text).width;
        fragments.push({ text, sensitive, x, y, width: w, cover: 0 });
        x += w + GAP;
        n++;
      }
    }
    return fragments;
  }

  private frame(time: number): void {
    const seconds = this.lastTime ? (time - this.lastTime) / 1000 : 0;
    this.lastTime = time;
    if (this.sweepX !== null) {
      this.sweepX += SWEEP_SPEED * seconds;
      if (this.sweepX > innerWidth + LENS_RADIUS) this.sweepX = null;
    }

    const ctx = this.context;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const f of this.fragments) {
      f.cover += (this.targetCover(f) - f.cover) * (this.calm ? 1 : EASE);
      this.draw(f);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private targetCover(f: Fragment): number {
    if (!f.sensitive) return 0;
    if (this.sweepX !== null && f.x < this.sweepX) return 1;
    if (!this.pointer) return 0;
    const dx = Math.max(f.x - this.pointer.x, 0, this.pointer.x - (f.x + f.width));
    const dy = f.y - this.pointer.y;
    return Math.hypot(dx, dy) < LENS_RADIUS ? 1 : 0;
  }

  private draw(f: Fragment): void {
    const ctx = this.context;
    const covered = (f.width + 4) * f.cover;
    ctx.fillStyle = f.sensitive ? this.colors.secret : this.colors.text;
    ctx.save();
    // Only the part not yet redacted shows text, so dots replace letters instead of sitting on top of them.
    ctx.beginPath();
    ctx.rect(f.x - 2 + covered, f.y - 12, f.width + 4, 24);
    ctx.clip();
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
    if (f.cover < 0.01) return;
    ctx.fillStyle = this.dots;
    ctx.fillRect(f.x - 2, f.y - 9, covered, 18);
  }
}
