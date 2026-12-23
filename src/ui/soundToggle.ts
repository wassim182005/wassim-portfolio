/**
 * The sound switch. There is one wish (`wanted`) and one worker that brings the audio in line with it,
 * so a slow module load followed by a quick on/off can never leave sound running behind an "off" label.
 */
import type { Score } from './sound';

type Load = () => Promise<{ Score: new () => Score }>;

export function initSound(progress: () => number, load: Load = () => import('./sound')) {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-sound]'));
  if (!buttons.length) return { setProgress(_p: number) {} };

  let wanted = false;                       // what the visitor asked for, always what the label says
  let applied = false;                      // what the audio is doing
  let failed = false;
  let working = false;
  let score: Score | null = null;
  let loading: ReturnType<Load> | null = null;   // one module load, shared by every click

  const module = () => (loading ??= load().catch(err => { loading = null; throw err; }));

  const paint = () => buttons.forEach(b => {
    b.setAttribute('aria-pressed', String(wanted));
    b.classList.toggle('is-loading', wanted && !applied && !failed);
    const label = b.querySelector('.sound__label');
    if (label) label.textContent = failed ? 'Sound unavailable' : wanted ? 'Sound on' : 'Sound off';
  });

  const sync = async () => {
    if (working) return;
    working = true;
    try {
      while (applied !== wanted) {
        const goal = wanted;
        if (goal) {
          const m = await module();
          if (wanted !== goal) continue;       // changed their mind while it was loading
          const s = (score ??= new m.Score()); // an audio context runs from birth: make it only when it is wanted
          s.setProgress(progress());
          await s.start();
          if (wanted !== goal) { s.stop(); continue; }
        } else score?.stop();
        applied = goal;
        paint();
      }
    } catch (err) {
      console.warn('Sound could not start.', err);
      wanted = applied = false; failed = true;
      score?.stop();
    } finally { working = false; paint(); }
  };

  buttons.forEach(b => b.addEventListener('click', () => { failed = false; wanted = !wanted; paint(); void sync(); }));
  // a hidden tab is silent; it comes back only if the sound was on
  document.addEventListener('visibilitychange', () => { if (applied && score) document.hidden ? score.stop() : void score.start(); });
  paint();
  return { setProgress(p: number) { if (applied) score?.setProgress(p); } };
}
