// Long thinking in a thread of its own, so that the page goes on: the next move of a board game, a solution, a plan.

/**
 * Asks a worker and tells the answer. `source` is the whole script of that worker, in which `thinksFor` waits for questions. Questions
 * and answers are plain data. Where a page allows no workers, or `source` is empty, `here` answers on the page itself, which then
 * stands still for as long, so let it do less there.
 */
export class Thinker<Q, A> {
  private worker: Worker | null = null;
  private broken: boolean;
  private asked: { id: number; q: Q; done(answer: A): void } | null = null;
  private n = 0;
  constructor(private source: string, private here: (question: Q) => A) { this.broken = !source; }

  /** A question that is still open is forgotten and never answered. */
  ask(question: Q, done: (answer: A) => void): void {
    this.stop();
    this.asked = { id: ++this.n, q: question, done };
    if (this.broken) return this.alone();
    try {
      if (!this.worker) {
        const url = URL.createObjectURL(new Blob([this.source], { type: 'text/javascript' })), worker = (this.worker = new Worker(url));
        worker.onmessage = ({ data }: MessageEvent<{ id: number; a: A }>) => { const now = this.asked; if (now?.id === data.id) { this.asked = null; now.done(data.a); } };
        // Some pages around us allow none, and that is only known now.
        worker.onerror = (e) => { e.preventDefault(); if (this.worker === worker) this.fail(); };
      }
      this.worker.postMessage({ id: this.n, q: question });
    } catch { this.fail(); }
  }
  private fail(): void { this.broken = true; this.worker?.terminate(); this.worker = null; if (this.asked) this.alone(); }
  private alone(): void {
    const now = this.asked!;
    // First the picture of what was done just before.
    setTimeout(() => { if (this.asked !== now) return; const a = this.here(now.q); if (this.asked === now) { this.asked = null; now.done(a); } }, 60);
  }
  /** Whether it still thinks. */
  get busy(): boolean { return !!this.asked; }
  /** Whether it has a thread of its own for that. False once it has to do it on the page. */
  get apart(): boolean { return !this.broken; }
  /** Forgets the question, and stops the work on it at once. */
  stop(): void { if (!this.asked) return; this.asked = null; this.worker?.terminate(); this.worker = null; }
  /** When the game is over for good: also ends a worker that waits. */
  end(): void { this.stop(); this.worker?.terminate(); this.worker = null; }
}

/** The other end, called once in the script of the worker: answers every question with this. */
export function thinksFor<Q, A>(think: (question: Q) => A): void {
  const here = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; q: Q }>) => void) | null; postMessage(m: { id: number; a: A }): void };
  here.onmessage = ({ data }) => here.postMessage({ id: data.id, a: think(data.q) });
}
