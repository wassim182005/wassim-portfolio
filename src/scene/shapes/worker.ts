import { JOBS, type Job } from './jobs';
import { buffers } from './pack';

/** One job at a time: `[number, name, fine]` in, `[number, result or null, what went wrong, milliseconds]` out, buffers moved and not copied. */
const self_ = self as unknown as { onmessage: ((e: MessageEvent<[number, Job, boolean]>) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
self_.onmessage = ({ data: [id, name, fine] }) => {
  const t = performance.now();
  try { const r = JOBS[name](fine); self_.postMessage([id, r, null, performance.now() - t], buffers(r)); }
  catch (err) { self_.postMessage([id, null, String(err), performance.now() - t]); }
};
