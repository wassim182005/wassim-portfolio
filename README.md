# Belguenbour Mohamed Wassim: a frontier picture in six chapters

**See it live: https://wassim-belguenbour.vercel.app/**

[![Belguenbour Mohamed Wassim, AI engineering student, Algiers, beside a wanted poster on a plank wall in the desert](public/og.jpg)](https://wassim-belguenbour.vercel.app/)

A cinematic, Western-inspired portfolio. The visitor rides through one day in the Algerian Sahara, from first light to a campfire at night, while the story of an AI engineering student is told along the road: a wanted poster on a noticeboard, a lit "1st" standing in an oasis at sunset, a "2nd" in the sand, a telegram form by the fire.

Two pages: the ride (`index.html`) and a one-page printable résumé (`ledger.html`). Both are static, both read fully without JavaScript, and neither uses a paid service.

## Run it

```bash
npm ci             # exactly the versions in package-lock.json
npm run dev        # http://localhost:5173
npm run build      # type check and production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

Node 22.19 or newer. Vercel builds with its newest long-term version, 26 at present; 24 and 25 give the same files, byte for byte.

## Publish it

The site runs on Vercel's free plan. Every push to `main` of this repository is built and published by itself:

```bash
npm test                      # build it, then every check
git add <the changed files>
git commit -m "What changed"
git push
```

A push to any other branch gets a preview at an address of its own, for a look before it goes to `main`. `vercel.json` holds the build settings and the headers. If a published version turns out bad, *Instant Rollback* in the Vercel project brings back the one before.

### The address

Search engines and link previews only follow full addresses, so the build has to know where the site will live. On Vercel that is `SITE_URL`, set for production, or else the project's own production address. A preview gets none, so it never passes for the published site. Anywhere else, give it when building; without it a shared link shows no picture:

```bash
SITE_URL=https://example.com/ npm run build          # macOS, Linux, Git Bash
$env:SITE_URL='https://example.com/'; npm run build  # PowerShell
```

This fills in the canonical links, the sharing picture, the structured data, `sitemap.xml` and `robots.txt` (`src/content/site.ts`).

`dist/` also works on any other host, even in a subfolder: every path is relative.

### What stays out of the repository

- **The original CV.** `public/cv/` holds a public copy without a phone number. A new version has to be exported without one as well: `npm run test:unit` refuses a CV or a page with a phone number in it.
- **The photograph** the poster's portrait was engraved from.
- **The originals of the scans.** `node tools/polyhaven.mjs` downloads them again.
- **Results** of tests and measurements.

## Change the content

Every claim lives in `src/content/facts.ts`, and each one traces to a source listed at the top of that file: the CV, GitHub, the official leaderboards, the organisers' posts, the challenge statements, or something Wassim confirmed. The page, the résumé and the tests all read from it.

Rules the text follows:

- Team results belong to team BlackWater. Wassim's own part is stated separately, as confirmed.
- Overall rankings are never mixed with rankings in a single challenge.
- Anything simulated says so in the figure itself. The Rescue Run demonstration, for example, is a teaching model, not the competition solution.

| To change | Edit | Then run |
|---|---|---|
| Facts, scores, links | `src/content/facts.ts` | `npm test` |
| Wording and structure | `src/content/render.ts`, `engine.ts`, `artifacts.ts` | `npm test` |
| The résumé | `src/content/ledger.ts` | `npm run test:resume` (it must stay on one page) |
| The wanted poster | the text in `tools/poster.mjs` | the command at the top of that file, then `npm run build` |
| The landscape | `src/scene/` | `npm run build`, then `npm run stills` and `npm run og-image` while `npm run preview` is running, then `npm run build` again |
| The poster's paper, nails or folds | `src/scene/poster.ts` | the same way: `npm run print` for its close-up, then the stills |

The stills, the poster's close-up and the sharing picture are photographs of the running site. Take them again after the landscape changes, or they will show the old one.

## How it is built

TypeScript, Vite and three.js, with Lenis for smooth scrolling. No framework: the content is turned into HTML when the site is built.

| Part | Where |
|---|---|
| Page, navigation, contact form, card table | `src/main.ts`, `src/ui/`, `src/styles/` |
| Reading the layout, in one place; laying the long page out piece by piece | `src/ui/page.ts` |
| Whether and when the landscape starts, and the visitor's choice (Automatic, Full cinematic, Lightweight) | `src/ui/landscape.ts`, `picture.ts` |
| Rescue Run demonstration | `src/ui/rescue.ts` (display), `rescue-sim.ts` (the simulation) |
| Close look at the poster and the drawings | `src/ui/viewer.ts` |
| Sound: wind, guitar, crickets, fire, all synthesised; off until asked for | `src/ui/sound.ts` |
| Light through the day | `src/scene/keys.ts`: twelve shots from dawn to night, tied to the chapters |
| Where everything stands: road, rocks, dunes, places | `src/scene/layout.ts`, `noise.ts` |
| Shapes of rocks, plants, buildings, props and signs, computed in a worker | `src/scene/shapes/` |
| What is built when: the opening first, each place shortly before the visitor gets there | `src/scene/stage.ts`, `workshop.ts`, `prepare.ts` |
| Drawing only what a camera sees, each piece as simple as its distance allows | `src/scene/patchwork.ts`, `flora.ts`, `rows.ts` |
| Shadows | `src/scene/castshadow.ts` (near), `lightmaps.ts` (terrain, occlusion, firelight) |
| Quality levels, pixel budget, adjusting while it runs | `src/scene/quality.ts`, `governor.ts` |
| Camera image: bloom, colour, protection behind text | `src/scene/post.ts`, `src/ui/legibility.ts` |

**The poster and the two results are objects in the landscape.** The page marks where each belongs with `data-stand`, and the camera turns to put it there, on any screen size.

**Text stays readable over a moving picture.** The page tells the camera where its text is, and the camera darkens the landscape just there, as a graduated filter would. `npm run test:contrast` measures the result.

**The page is light, the landscape is optional.** The page alone is about 370 kB. The landscape is fetched when the story begins, never for someone who only wants the résumé or the short version, and never against reduced motion, Save-Data or a very slow connection. Everybody can choose it, or do without it, in the picture menu of the band.

**Every device gets what it can carry.** A small drawing is timed before anything is loaded; the name of the graphics card decides nothing. Three levels (`src/scene/quality.ts`) set the shadows, plants and scanned surfaces, and each has a pixel budget that nothing may exceed: the lightest draws at most 800,000 pixels on any screen. A governor keeps measuring, adjusts the resolution, and changes the level in place, without starting again. When even the smallest picture comes too slowly, the stills take over. With the landscape complete, a desktop has loaded about 4.5 MB (4.6 MB by the end of the ride), a recent phone about 2.4 MB, a weak one about 0.9 MB.

**The first ride should be as even as the second.** A browser builds a small program for every new kind of drawing, a tilted sheet with a gradient for example, and until it is ready everything that moves stands still. So `src/ui/samples.ts` has a small copy of each kind drawn right after the page is laid out, invisibly and while nothing moves. A new kind of sheet, with a tilt, a grain or a soft shadow of its own, belongs in its list.

**It rests when nobody is there.** What moves on the page moves only in view. After two and a half seconds without a sign of the visitor the landscape draws half as many pictures, after five it stands still and costs nothing until somebody comes back (`src/ui/rest.ts`, `src/scene/world.ts`).

**It works without the landscape.** Eight stills of the ride cross-fade with the hour, and the two results are photographs of the signs themselves. Without JavaScript, the page is a plain, complete document. With reduced motion switched on, nothing moves by itself.

### Looking at one thing

The landscape can be inspected through the address, for example `?cinema&p=0.74&stand=first`:

| Parameter | Meaning |
|---|---|
| `cinema` | hide the interface |
| `p=0…1` | hold the story at one moment, from dawn to night |
| `tier=low`, `mid`, `high` | choose the quality level; `none` shows the stills |
| `stand=poster`, `second`, `first`, `camp` | bring one thing into frame (`at=x,y,h` places it) |
| `cam=x,y,z,yaw,pitch` | free camera |
| `debug=shadow`, `ao`, `albedo`, `normal`, `spec` | show one layer of the ground |
| `post=-sharpen` | leave out one step of the camera image, to compare: `sharpen`, `bloom`, `shafts`, `grain`, `vignette`, `grade`, `nd` (the protection behind text) |

## Tests

```bash
npm test                  # everything, about five minutes
npm run test:quick        # without the contrast ride, about three minutes
npm run test:lighthouse   # separate: it needs the machine to itself
```

They run against the production build, in the installed Chrome. `npm test` starts and stops its own server; a single suite from the table needs `npm run preview` running beside it (except `test:unit`).

**Never point them at the published address.** They open the site hundreds of times within minutes. To Vercel that looks like an attack, and for a while it puts a security check in front of the site.

The behaviour tests also run in Firefox and in WebKit, the engine of Safari: set `ENGINE=firefox` or `ENGINE=webkit` before `npm run test:regression`, after `npx playwright install firefox webkit`. A few checks are smaller there: WebKit's test build has no sound, no mail program, no AVIF pictures (its landscape goes without the scans) and a Tab key that passes over links, and pictures per second and draw calls are judged in Chrome alone.

| Suite | What it checks |
|---|---|
| `test:unit` | the simulation, terrain, rock formations, daylight, quality levels, facts, typography, published address |
| `test:regression` | navigation on four screen sizes, history and focus, names for screen readers, cards, close look, contact, sound, failed downloads, late typefaces, slow devices, a phone's own bars and its notch, pixel, triangle and draw-call budgets, no JavaScript, lost graphics, reduced motion, rest when nobody is there |
| `test:a11y` | axe (WCAG 2.2 A and AA), then keyboard, focus, touch targets, 200 % text, 320 px, high-contrast mode |
| `test:resume` | one page on A4 and on US Letter, nothing cut off, legible type |
| `test:contrast` | real contrast of every text against what is behind it, along the whole ride, live and over the stills, on six screens |

`tests/measure.mjs` measures weight, start, frame times, idle load and memory, for one build or two side by side. `capture.mjs` takes a complete
set of pictures; `look.mjs`, `stand.mjs`, `at.mjs` and `scout.mjs` single moments. Each explains itself in its first lines.

The Python tools (portrait engraving) need a virtual environment: `python -m venv .venv`, then `pip install numpy pillow opencv-python-headless`.

## Licences and credits

- **Scans:** rock, gravel, sand, timber, boulders and props from [Poly Haven](https://polyhaven.com), CC0. `tools/polyhaven.mjs` lists them, downloads the originals and packs them.
- **Fonts:** League Gothic, Newsreader, Holtwood One SC (SIL Open Font License 1.1) and Special Elite (Apache 2.0), served from the site itself.
- **Code:** three.js, Lenis and Vite (MIT).
- **Made for this site:** terrain, sky, plants, buildings, camp, signs, the poster design, all drawings and all sound. The portrait on the poster is engraved from Wassim's own photograph.
- **Events:** names and results belong to their organisers, School of AI Algiers (HAICK) and ENSIA Tech Community (EXAI). The winners' photograph is shown only through Instagram's own embed, and only when a visitor asks for it.
