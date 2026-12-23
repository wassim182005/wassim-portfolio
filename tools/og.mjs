// The picture that goes with a shared link (1200 x 630): the wanted poster on its board, in morning light, and the name.
// Usage: npm run build && npm run preview, then: npm run og-image     → public/og.jpg
import { chromium } from 'playwright';
import sharp from 'sharp';

const base = process.argv[2] || 'http://localhost:4173/', out = process.argv[3] || 'public/og.jpg';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })).newPage();
await page.goto(`${base}?cinema&p=0.15&stand=poster&at=0.79,0.51,0.95&tier=high&post=-grain`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 60000 });
await page.evaluate(async () => {
  await Promise.all(['400 120px "League Gothic Variable"', '400 30px "Newsreader Variable"', '640 30px "Newsreader Variable"'].map(f => document.fonts.load(f)));
  const card = document.createElement('div');
  card.innerHTML = `
    <div style="position:fixed;inset:0;z-index:999;color:#f2e9d8;font-family:'Newsreader Variable',Georgia,serif;
      background:linear-gradient(90deg,rgba(24,12,6,.8),rgba(24,12,6,.7) 30%,rgba(24,12,6,.34) 45%,rgba(24,12,6,0) 55%)">
      <div style="position:absolute;left:58px;top:50%;translate:0 -50%;width:560px">
        <h1 style="margin:0;font:400 130px/.86 'League Gothic Variable',Impact,sans-serif;text-transform:uppercase;letter-spacing:.004em">Belguenbour<br><span style="color:#ecc98f">Mohamed<br>Wassim</span></h1>
        <p style="margin:24px 0 0;font-size:33px;line-height:1.28;font-weight:640">AI engineering student, Algiers</p>
        <p style="margin:6px 0 0;font-size:29px;line-height:1.36">1st at HAICK 2026, 2nd at EXAI 2026.<br>Co-deployed a 122B model on four H200s.</p>
      </div>
    </div>`;
  document.body.appendChild(card);
});
await page.waitForTimeout(5000);          // the camera settles in front of the board
await sharp(await page.screenshot({ type: 'png' })).resize(1200, 630, { kernel: 'lanczos3' }).jpeg({ quality: 84, mozjpeg: true }).toFile(out);
console.log('wrote', out, (await sharp(out).metadata()).size ?? '');
await browser.close();
