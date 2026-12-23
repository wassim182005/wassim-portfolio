/** Telegram composer (mailto, nothing stored), copy-address buttons and the click-to-load Instagram post. */

/**
 * The visitor's words travel exactly as typed: same case, punctuation, line breaks and links.
 * The telegram look is presentation only. RFC 6068 asks for CRLF line breaks in mailto bodies.
 */
export function composeTelegram(to: string, name: string, message: string): { subject: string; body: string; url: string } {
  const subject = `Message from ${name.trim()}, via your portfolio`;
  const body = `${message}\n\n${name.trim()}`;
  const url = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
  return { subject, body, url };
}

/** Copy text wherever the page runs: async clipboard, then the legacy command, else report failure. */
async function copyText(text: string): Promise<boolean> {
  try { if (navigator.clipboard) { await navigator.clipboard.writeText(text); return true; } } catch { /* permission denied: try the old way */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';
  document.body.append(ta);
  const back = document.activeElement as HTMLElement | null;
  ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); back?.focus({ preventScroll: true });
  return ok;
}

/** The telegram form, put up from its <noscript>; its own copy button comes with it. */
export function putUpTelegram(from: HTMLElement) {
  const sheet = document.createElement('template'); sheet.innerHTML = from.textContent;
  const form = sheet.content.firstElementChild as HTMLFormElement;
  from.replaceWith(form); initTelegram(form); initCopy(form);
}

function initTelegram(form: HTMLFormElement) {
  form.noValidate = true;                                   // the messages below replace the browser's bubbles
  const fields = Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-required]'));
  const errorOf = (f: HTMLElement) => document.getElementById(`${f.id}-err`);
  const check = (f: HTMLInputElement | HTMLTextAreaElement) => {
    const bad = !f.value.trim();                              // spaces alone are not a message
    const err = errorOf(f);
    f.setAttribute('aria-invalid', String(bad));
    if (err) { err.textContent = bad ? f.dataset.required || 'Please fill this in.' : ''; err.hidden = !bad; }
    return !bad;
  };
  fields.forEach(f => f.addEventListener('input', () => { if (f.getAttribute('aria-invalid') === 'true') check(f); }));

  const after = form.querySelector<HTMLElement>('.telegram__after');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const bad = fields.filter(f => !check(f));
    if (bad.length) { bad[0].focus(); return; }
    const data = new FormData(form);
    const to = (form.getAttribute('action') || '').replace(/^mailto:/, '');
    const t = composeTelegram(to, String(data.get('name') || ''), String(data.get('message') || ''));
    form.dataset.composed = t.url;    // inspectable by tests; nothing leaves the browser except through the visitor's mail app
    if (after) {
      after.hidden = false;
      const btn = after.querySelector<HTMLButtonElement>('[data-copy]');
      if (btn) btn.dataset.copy = `To: ${to}\nSubject: ${t.subject}\n\n${t.body}`;
    }
    window.location.href = t.url;
  });
}

export function initCopy(root: ParentNode) {
  root.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach(btn => {
    const label = btn.textContent || 'Copy';
    let timer = 0;
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy || '';
      const status = document.getElementById(btn.getAttribute('aria-describedby') || '');
      const ok = await copyText(text);
      if (ok) {
        btn.textContent = 'Copied'; btn.classList.add('is-done');
        if (status) status.textContent = 'Copied to the clipboard.';
      } else {
        // no clipboard access: hand over the text itself, already selected
        const manual = btn.parentElement!.querySelector<HTMLTextAreaElement>('.copy__manual') ?? document.createElement('textarea');
        manual.className = 'copy__manual'; manual.readOnly = true; manual.rows = text.includes('\n') ? 4 : 1; manual.setAttribute('aria-label', btn.dataset.copyName || 'Text to copy');
        btn.after(manual); manual.value = text; manual.focus(); manual.select();
        if (status) status.textContent = 'Copying is blocked here. The text is selected: press and hold, or Ctrl+C.';
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => { btn.textContent = label; btn.classList.remove('is-done'); if (ok && status) status.textContent = ''; }, 4000);
    });
  });
}

/**
 * The official post, on request only. The permanent link next to it never goes away, so a blocker,
 * an offline phone or an Instagram outage leaves something useful rather than an empty frame.
 */
export function initInstagram() {
  document.querySelectorAll<HTMLElement>('[data-ig-src]').forEach(fig => {
    const stage = fig.querySelector<HTMLElement>('.ig__stage');
    const button = fig.querySelector<HTMLButtonElement>('.ig__load');
    const status = fig.querySelector<HTMLElement>('.ig__status');
    const src = fig.dataset.igSrc || '';
    if (!stage || !button || !status) return;
    const say = (text: string, state: string) => { status.textContent = text; fig.dataset.state = state; };

    button.addEventListener('click', async () => {
      button.disabled = true;
      say('Loading the post from Instagram…', 'loading');
      try {
        // an opaque request fails when Instagram is unreachable or blocked, which an iframe would hide
        if (!navigator.onLine) throw new Error('offline');
        await Promise.race([
          fetch(src, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' }),
          new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 9000)),
        ]);
      } catch {
        say('Instagram did not answer: it may be blocked or offline here. The post is still one tap away on Instagram.', 'failed');
        button.disabled = false; button.textContent = 'Try again';
        return;
      }
      const iframe = document.createElement('iframe');
      iframe.src = src;
      iframe.title = 'Instagram post by School of AI Algiers announcing the HAICK 26 winners';
      iframe.allow = 'encrypted-media';
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      const slow = window.setTimeout(() => say('Still loading. If the frame stays empty, open the post on Instagram.', 'slow'), 9000);
      const heard = (e: MessageEvent) => {
        if (e.origin !== 'https://www.instagram.com') return;
        try {
          const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
          if (d?.type === 'MEASURE' && d.details?.height > 100) { iframe.style.height = `${Math.ceil(d.details.height)}px`; clearTimeout(slow); say('', 'ready'); }
        } catch { /* not a message for us */ }
      };
      window.addEventListener('message', heard);
      iframe.addEventListener('load', () => { if (fig.dataset.state === 'loading') say('If the frame is empty, open the post on Instagram.', 'loaded'); clearTimeout(slow); });
      button.hidden = true;
      stage.replaceChildren(iframe);
      stage.hidden = false;
    });
  });
}
