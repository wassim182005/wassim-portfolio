import type { Job, Shape } from './shapes/jobs';

/**
 * Orders shapes from the workers and hands them on as they arrive (shapes/jobs.ts has the list).
 *
 * Two workers at most: one makes the rocks and then all that stands on them, the other the ground and the things
 * people built. What waits can change places while the visitor rides: whatever is nearest comes first. Without
 * workers the same jobs run on the page, one at a time with a breath between them.
 */
type Order = { id: number; name: Job; fine: boolean; urgency: number; done: (r: never) => void; fail: (e: unknown) => void };
/** Jobs that need the rocks to have been made beforehand, by the same worker. */
const ON_ROCKS: Job[] = ['rocks', 'flora', 'telegraph'];

export class Workshop {
  /** Milliseconds each job took, where it ran. */
  readonly took: Record<string, number> = {};
  private benches: { w: Worker | null; busy: Order | null; list: Order[] }[] = [];
  private orders = new Map<string, Promise<unknown>>();
  private next = 1;
  private open = true;

  /** `fine` false: the lighter shapes for small devices. Known only after the workers have been called (quality.ts detect). */
  constructor(public fine = true) {
    const make = () => { try { return new Worker(new URL('./shapes/worker.ts', import.meta.url), { type: 'module', name: 'shapes' }); } catch { return null; } };
    const many = (navigator.hardwareConcurrency || 2) > 2 ? 2 : 1;
    for (let i = 0; i < many; i++) {
      const b: Workshop['benches'][number] = { w: make(), busy: null, list: [] };
      if (b.w) {
        b.w.onmessage = (e: MessageEvent<[number, unknown, string | null, number]>) => {
          const o = b.busy; if (!o || o.id !== e.data[0]) return;
          b.busy = null; this.took[o.name] = Math.round(e.data[3]);
          if (e.data[2]) o.fail(new Error(`${o.name}: ${e.data[2]}`)); else o.done(e.data[1] as never);
          this.go(b);
        };
        // the worker could not start (blocked, or a file that did not come): do its work here
        b.w.onerror = e => { e.preventDefault(); b.w?.terminate(); b.w = null; if (b.busy) { b.list.unshift(b.busy); b.busy = null; } this.go(b); };
      }
      this.benches.push(b);
    }
  }

  /**
   * Order something. The higher its urgency, the sooner it is made. The page orders the first things before the
   * landscape's own code has arrived; whoever asks again gets the same piece. `fine`: other than the rest of the order.
   */
  want<K extends Job>(name: K, urgency = 0, fine = this.fine): Promise<Shape<K>> {
    const key = `${name}${fine}`, before = this.orders.get(key) as Promise<Shape<K>> | undefined;
    if (before) { this.reorder((n, was) => (n === name ? Math.max(was, urgency) : was)); return before; }
    const order = new Promise<Shape<K>>((done, fail) => {
      if (!this.open) { fail(new Error('the workshop is closed')); return; }
      const b = this.benches[this.benches.length > 1 && ON_ROCKS.includes(name) ? 1 : 0];
      b.list.push({ id: this.next++, name, fine, urgency, done, fail }); this.go(b);
    });
    order.catch(() => {});                                                                            // whoever waits for it hears of it; nobody else has to
    this.orders.set(key, order); return order;
  }
  /** Taken away: whoever asks for it again gets a new one, and nobody keeps the arrays alive. */
  forget(name: Job, fine = this.fine) { this.orders.delete(`${name}${fine}`); }
  /** The visitor has gone somewhere else: what waits gets a new order. */
  reorder(urgency: (name: Job, was: number) => number) { for (const b of this.benches) for (const o of b.list) o.urgency = urgency(o.name, o.urgency); }

  private go(b: Workshop['benches'][number]) {
    if (b.busy || !b.list.length || !this.open) return;
    b.list.sort((x, y) => y.urgency - x.urgency || x.id - y.id);
    const o = b.busy = b.list.shift()!;
    if (b.w) { b.w.postMessage([o.id, o.name, o.fine]); return; }
    void (async () => {
      const t = performance.now();
      try {
        const { JOBS } = await import('./shapes/jobs');
        await new Promise(r => setTimeout(r, 0));
        const r = JOBS[o.name](o.fine); this.took[o.name] = Math.round(performance.now() - t); o.done(r as never);
      } catch (err) { o.fail(err); }
      b.busy = null; this.go(b);
    })();
  }

  /** Nothing more is needed from here. */
  close() {
    this.open = false; this.orders.clear();
    for (const b of this.benches) { b.w?.terminate(); b.w = null; for (const o of [b.busy, ...b.list]) o?.fail(new Error('the workshop is closed')); b.list = []; b.busy = null; }
  }
}
