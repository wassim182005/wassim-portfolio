import * as THREE from 'three';
import { U } from './shaders';
import { terrainMaterial } from './land';
import { makeSky } from './sky';
import { bakeMaps, type Maps } from './textures';
import { CastShadows, type Fill } from './castshadow';
import { Surfaces, type Surface } from './scans';
import { Dressing } from './dressing';
import { makePoster, sheetCentre, SHEET } from './poster';
import { makeFlare, Pond, Pumpjacks, putUpSign, standOf, TelegraphLine, Wardrobe, wireMaterial, type Stand } from './setpieces';
import { prepare, rehearse, standIn, suit, type Breathe } from './prepare';
import { makeBlowingSand, makeDust, makeFire, type Air } from './particles';
import { afternoon, crestSmoke, type Life } from './life';
import { heightAt, pathX } from './noise';
import { ERGS, SITES, zAt, Z1 } from './layout';
import { formationMaterial } from './formations';
import { Lightmaps } from './lightmaps';
import { Crowd, floraLooks } from './flora';
import { Patchwork, Sides, view } from './patchwork';
import { LongShadows, type Things } from './rows';
import { castShadow, inMirror, LAYER } from './layers';
import type { ShadowItem, Splat } from './shapes/plants';
import type { Drawing } from './shapes/land';
import type { Job } from './shapes/jobs';
import type { Workshop } from './workshop';
import type { Quality } from './quality';
import type { State } from './keys';

/** Things in the landscape the rider walks up to: the wanted poster, the two results and, on narrow screens, the fire. */
export type StandName = 'poster' | 'second' | 'first' | 'camp';

/** A place along the ride. `size`: its tallest thing in metres, for judging from how far away it is worth drawing. */
type Site = { group: THREE.Group; at: THREE.Vector3; r: number; size: number };
/** What a place consists of when it is put up. */
type Raised = { group: THREE.Group; size: number; splats?: Splat[]; shadows?: ShadowItem[] };
/**
 * Work that can wait until the opening stands. `from`..`to`: the stretch of the story it is seen in; `must`: where the
 * picture would be wrong without it, so the stills stay up until it is done; `lead`: how long before its stretch it may
 * begin (things that cost a download wait until the visitor comes near).
 */
type Task = { name: string; from: number; to: number; must?: [number, number]; lead: number; shapes: Job[]; run: () => Promise<void>; state: 'waiting' | 'busy' | 'done' | 'failed' };

/** The opening's own scans may hold it back for so long, or they would swap in before everybody's eyes. */
const PATIENCE_MS = 1500;
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * The landscape and everything in it. It opens with what the first picture shows, the land, its plants and the sky, and
 * then puts up the places along the ride one by one, the nearest first, while the visitor is already looking.
 */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly stands: Partial<Record<StandName, Stand>> = { poster: { ...sheetCentre(), h: SHEET.h, eye: 0, arc: 1.6, round: -1.9 } };                    // between the board and the hitching rail
  readonly fire = new THREE.Vector3();
  /** Whether the print hangs on the board. The page shows its flat one until then. */
  readonly print: Promise<boolean>; private hung!: (yes: boolean) => void;
  /** Milliseconds each part took (tests/measure.mjs). */
  readonly timings: Record<string, number> = {};
  /** Where the palms of the oasis stand: the walk back from the sign keeps clear of them (tests/regression.mjs, walk). */
  readonly palms: [number, number][] = [];
  /** Called when something new stands there. */
  onChange: () => void = () => {};
  private q: Quality;
  private p = 0;
  private dead = false;
  private maps: Maps | null = null;
  readonly lightmaps: Lightmaps; readonly cast: CastShadows;
  private wear = new Wardrobe(); private long = new LongShadows(); private surfaces: Surfaces; private dressing: Dressing;
  private land: Patchwork[] = []; private sky = makeSky();
  private crowd: Crowd | null = null; private line: TelegraphLine | null = null; private things: Things[] = [];
  private jacks: Pumpjacks | null = null; private pond: Pond | null = null; private sand: ReturnType<typeof makeBlowingSand> | null = null;
  private life: { smoke: Life | null; day: Life | null } = { smoke: null, day: null }; private dust: Air | null = null; private flames: Air | null = null;
  private poster: ReturnType<typeof makePoster> | null = null;
  private sites: Partial<Record<string, Site>> = {};
  private retired = new Set<string>();                          // drawn stand-ins that a scan has replaced
  private sides = new Sides(); private tasks: Task[]; private called: (() => void) | null = null; private working = false;
  private eye = new THREE.Vector3(); private px = 1;

  /** `top`: whether this device may reach the richest landscape. `into`: the target the pictures are drawn in. */
  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera, private into: () => THREE.WebGLRenderTarget, q: Quality, private top: boolean, private shop: Workshop, private breathe: Breathe, private still: boolean) {
    this.q = q;
    this.scene.matrixWorldAutoUpdate = false;
    const { x, z } = SITES.camp(); this.fire.set(x, heightAt(x, z), z); U.uFirePos.value.copy(this.fire); U.tFire.value = null; { const { at: [lx, lz], up } = SITES.ranch().lamp; U.uLamp.value.set(lx, heightAt(lx, lz) + up, lz, 0); }
    this.print = new Promise(r => { this.hung = r; });
    this.lightmaps = new Lightmaps(renderer, 2048); this.cast = new CastShadows(renderer);
    this.surfaces = new Surfaces(renderer); this.dressing = new Dressing(renderer, this.fire);
    const place = (name: string, from: number, to: number, must: [number, number], shapes: Job[], put: () => Promise<Raised>): Task => ({ name, from, to, must, lead: 1, shapes, run: () => this.raise(name, put), state: 'waiting' });
    this.tasks = [
      place('outcrop', 0, 0.06, [0, 0.03], ['outcrop'], this.outcrop),
      place('town', 0, 0.3, [0, 0.03], ['town'], this.town),
      place('station', 0.05, 0.2, [0.12, 0.17], ['station'], this.station),
      place('oilfield', 0.3, 0.62, [0.39, 0.55], ['oilfield'], this.oilfield),
      place('second', 0.5, 0.66, [0.55, 0.62], ['second', 'waymark'], this.second),
      place('oasis', 0.64, 0.9, [0.7, 0.84], ['oasis', 'first'], this.oasis),
      place('ranch', 0.8, 0.96, [0.86, 0.9], ['ranch'], this.ranch),
      place('camp', 0.86, 1, [0.93, 1], ['camp'], this.camp),
      { name: 'ink', from: 0.1, to: 0.18, lead: 0.09, shapes: [], run: this.ink, state: 'waiting' },
    ];
    if (q.scans) this.scanTasks();
  }

  /* ---------------- the opening ---------------- */

  /** Everything the picture at `p` needs. The light must already stand where it belongs (world.ts update). */
  async open(p: number) {
    const { renderer: r, q, shop, breathe } = this, t0 = performance.now(); this.p = p;
    const clock = async <T>(name: string, work: Promise<T>): Promise<T> => { const x = await work; this.timings[name] = Math.round(performance.now() - t0); return x; };
    const ground = shop.want('ground', 100), rocks = shop.want('rocks', 99), dunes = shop.want('dunes', 98), flora = shop.want('flora', 97), line = shop.want('telegraph', 96);
    for (const t of this.tasks) for (const s of t.shapes) shop.want(s, 50 - this.distance(t, p) * 40);
    await breathe(); this.cast.resize(q.cast); await breathe();

    // programs, maps, downloads and shapes all at once: none of them waits for another
    const sand = terrainMaterial(), erg = ERGS.map(e => terrainMaterial(e)), stone = formationMaterial(), looks = floraLooks(), wire = wireMaterial(), smoke = this.life.smoke = crestSmoke(), dust = this.dust = makeDust();
    await breathe();
    const maps = clock('maps', bakeMaps(r, 512, q.lite ? 512 : 1024, breathe)).then(m => { this.maps = m; });
    const early = this.tasks.filter(t => t.name === 'grounds' || t.name === 'stones');
    if (q.scans) { for (const s of GROUNDS) this.surfaces.fetch(s, q.scans === 1).catch(() => {}); this.dressing.fetchStones(); }
    const programs = clock('programs', this.ready([
      ...this.lightmaps.things, standIn(sand, 'patch'), standIn(stone, 'patch'), ...erg.map(m => standIn(m, 'patch', 'position aBaseN')), this.sky,
      ...Object.values(looks).flatMap(two => [...new Set(two)].map(m => standIn(m, 'many'))), standIn(this.wear.lit), standIn(this.wear.many, 'many'), standIn(wire, 'patch', 'position'),
      ...this.cast.things, this.long.mesh, dust.group, smoke.group, ...(q.scans ? [this.surfaces.quad] : []),
    ], false));

    const [g, k, ds] = await clock('land', Promise.all([ground, rocks, dunes])); await programs; await breathe();
    const lay = (d: Drawing, mat: THREE.Material, order: number) => { const w = new Patchwork(d.geo, d.pieces, mat, d.full); w.renderOrder = order; w.geometry.setDrawRange(0, d.full); this.scene.add(w); return w; };
    // nearest things first, the ground after what stands on it, the sky last: what is covered need not be coloured in
    this.land = [lay(g, sand, -3), castShadow(lay(k, stone, -2)), ...ds.map((d, i) => lay(d, erg[i], -2.5))];
    this.lightmaps.capture(this.land); await breathe();
    const f = await clock('plants', flora);
    const crowd = this.crowd = new Crowd(f, looks, this.top); crowd.density = q.flora; await breathe();
    this.line = new TelegraphLine(await line, this.wear, wire); const tele = await line; await breathe();
    this.long.density = q.flora; this.long.add(f.tall); this.long.add(tele.shadows); await breathe();
    this.lightmaps.bakeAO(crowd.splats()); this.lightmaps.mark(tele.splats);
    this.lightmaps.follow(U.uKeyDir.value, true);
    this.scene.add(this.sky, crowd.group, this.line.group, this.long.mesh, dust.group, smoke.group);
    this.scene.updateMatrixWorld(true); this.settle();
    view.set(this.camera, r.domElement.height, q.error); this.fill('main', this.camera); this.long.fill(this.camera);
    await maps;
    await clock('first', rehearse(r, [this.scene], this.camera, this.into(), breathe));
    for (const t of this.tasks) if (t.must && p >= t.must[0] && p <= t.must[1]) await this.carryOut(t);
    this.timings.scenery = Math.round(performance.now() - t0);
    // the scans take the place of drawn surfaces: better now than before everybody's eyes, but not at any price
    if (early.length) await Promise.race([(async () => { for (const t of early) await this.carryOut(t); })(), wait(PATIENCE_MS)]);
    this.timings.open = Math.round(performance.now() - t0);
  }

  /** Build the programs for these things and, once they are more than stand-ins, send their shapes and pictures to the graphics card. */
  private async ready(things: THREE.Object3D[], real = true) {
    suit(things, this.q.lite, this.q.samples > 0);
    await prepare(this.renderer, things, this.camera, this.into(), this.breathe);
    if (real) await rehearse(this.renderer, things, this.camera, this.into(), this.breathe);
  }

  /* ---------------- the places along the ride ---------------- */

  private async raise(name: string, put: () => Promise<Raised>) {
    const { group, size, splats = [], shadows = [] } = await put();
    this.hideRetired(group, name); group.updateMatrixWorld(true);
    await this.ready([group]);
    const ball = new THREE.Sphere().makeEmpty(), one = new THREE.Sphere();                          // from the balls round the shapes: the vertices themselves are on the graphics card by now
    group.traverse(o => { const m = o as THREE.InstancedMesh; if (!m.isMesh) return; if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere(); const k = m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere; if (k && k.radius >= 0) ball.union(one.copy(k).applyMatrix4(m.matrixWorld)); });
    this.sites[name] = { group, at: ball.center, r: ball.radius, size };
    this.scene.add(group);
    if (splats.length) this.lightmaps.mark(splats);
    if (shadows.length) this.long.add(shadows);
    this.settle(); this.cast.stale(); this.pond?.now(); this.onChange();
  }

  private outcrop = async (): Promise<Raised> => { const o = await this.shop.want('outcrop'); return { group: this.wear.put(o.parts), size: 1.2, ...o }; };

  private town = async (): Promise<Raised> => { const t = await this.shop.want('town'); return { group: this.wear.put(t.parts), size: 26, ...t }; };
  private ranch = async (): Promise<Raised> => { const r = await this.shop.want('ranch'); return { group: this.wear.put(r.parts), size: 3.8, ...r }; };

  private station = async (): Promise<Raised> => {
    const s = await this.shop.want('station'), group = this.wear.put(s.parts); this.poster = makePoster(this.renderer); group.add(this.poster.group);
    return { group, size: 3.4, ...s };
  };

  private oilfield = async (): Promise<Raised> => {
    const o = await this.shop.want('oilfield'), group = this.wear.put(o.parts), jacks = new Pumpjacks(o, this.wear), flare = makeFlare(o.flare);
    group.add(jacks.group, flare);
    // sand blows past the machines and over the road beside them
    const places: { x: number; z: number; tall?: number }[] = [];
    o.jacks.forEach((s, i) => { for (let k = 0; k < 9; k++) places.push({ x: s.x - 11 + 8 * Math.sin(i * 5 + k * 2.4), z: s.z - 4 + 9 * Math.cos(i * 3 + k * 1.9), tall: 1.9 }); });
    for (let k = 0; k < 44; k++) { const z = zAt(0.4) - (zAt(0.4) - zAt(0.6)) * ((k + 0.5) / 44); places.push({ x: pathX(z) - 12 + 46 * Math.sin(k * 12.9898), z }); }
    const sand = makeBlowingSand(places, { x: pathX(zAt(0.45)) + 128, z: zAt(0.593) }, heightAt, U.uWind.value), day = afternoon();
    await this.ready([sand.group, day.group]);
    this.scene.add(sand.group, day.group); this.jacks = jacks; this.sand = sand; this.life.day = day;
    o.tracks.forEach((t, i) => { if (i < U.uTracks.value.length) U.uTracks.value[i].set(...t); });
    return { group, size: 24, ...o };
  };

  private second = async (): Promise<Raised> => {
    const [s, w] = await Promise.all([this.shop.want('second'), this.shop.want('waymark')]), group = this.wear.put(w.parts); this.stands.second = standOf(s); group.add(putUpSign(s, this.wear));
    return { group, size: s.h, splats: [...s.splats, ...w.splats], shadows: [...s.shadows, ...w.shadows] };
  };

  private oasis = async (): Promise<Raised> => {
    const [o, s] = await Promise.all([this.shop.want('oasis'), this.shop.want('first')]), group = this.wear.put(o.parts), sign = putUpSign(s, this.wear); this.stands.first = standOf(s);
    for (const p of o.shadows ?? []) if (p.arm) this.palms.push([p.x, p.z]);
    // back to the road between the palms of the near bank (shapes/props.ts), or round the last of them
    const { x, z } = SITES.oasis(); this.stands.first.out = { past: z + 17, by: [[x + 26.5, z + 9.5], [x + 30, z + 19.8]] };
    inMirror(group); inMirror(sign);
    // the far bank is seen upside down in the water: which plants those are depends on the picture's own camera
    const pond = this.pond = new Pond(this.q.reflect, this.q.samples, () => { if (this.q.tier === 'high') this.crowd?.fill('mirror', this.camera, pond.level); });
    group.add(sign, pond.mesh);
    return { group, size: 15, ...o };
  };

  private camp = async (): Promise<Raised> => {
    const c = await this.shop.want('camp'), group = this.wear.put(c.parts), fire = this.flames = makeFire(this.fire), { x, z } = SITES.camp(); group.add(fire.group);
    await this.lightmaps.bakeFire(c.casters, this.fire, this.camera, this.breathe);
    const out = new THREE.Vector3(pathX(Z1) - x, 0, Z1 - z).normalize(), seat = this.fire.clone().addScaledVector(out, 11);
    this.stands.camp = { at: this.fire.clone().setY(this.fire.y + 0.7), normal: out, up: new THREE.Vector3(0, 1, 0), h: 3, eye: Math.max(0.9, heightAt(seat.x, seat.z) - this.fire.y + 0.8), arc: 0 };
    return { group, size: 3, ...c };
  };

  /** The letterpress print for the sheet on the board. */
  private ink = async () => {
    while (!this.poster) { if (this.dead || this.tasks.find(t => t.name === 'station')?.state === 'failed') throw new Error('no board to hang it on'); await wait(60); }
    await this.poster.print(this.q.tier !== 'high'); this.hung(true); this.onChange();
  };

  /* ---------------- scans ---------------- */

  private scanTasks() {
    const small = () => this.q.scans === 1, task = (name: string, from: number, to: number, lead: number, run: () => Promise<void>): Task => ({ name, from, to, lead, shapes: [], run, state: 'waiting' });
    const lay = async (s: Surface) => { await this.surfaces.fetch(s, small()); await this.breathe(); await this.surfaces.lay(s, small()); this.onChange(); };
    const things = (where: 'station' | 'camp') => async () => { if (this.q.scans < 2) return; const g = await this.dressing.belongings(where); g.updateMatrixWorld(true); await this.ready([g]); this.scene.add(g); this.retire('prop', where); };
    this.tasks = this.tasks.filter(t => !['grounds', 'timber', 'stones', 'left lying', 'at the camp'].includes(t.name));
    this.tasks.push(
      task('grounds', 0, 1, 1, async () => { for (const s of GROUNDS) await lay(s); }),
      task('timber', 0.08, 1, 0.06, () => lay('wood')),
      task('stones', 0, 1, 1, this.stones),
      task('left lying', 0.1, 0.18, 0.09, things('station')),
      task('at the camp', 0.92, 1, 0.2, things('camp')),
    );
  }

  /** Scanned boulders, and their shapes for the stones scattered along the ride. */
  private stones = async () => {
    if (this.things.length) return;
    const all = await this.dressing.stones(); await this.breathe();
    await this.ready(all.flatMap(t => t.group.children)); if (!this.crowd) return;
    await this.dressing.scatter(this.crowd); await this.ready(this.crowd.group.children.filter(o => o.userData.scan));
    this.things = all; for (const t of all) this.scene.add(t.group);
    this.retire('rock');
  };

  /** A scan has come: take away what was drawn in its place. `where`: only there. */
  private retire(what: 'rock' | 'prop', where = '') {
    this.retired.add(what + where);
    for (const [name, s] of Object.entries(this.sites)) if (s) this.hideRetired(s.group, name);
    this.settle(); this.cast.stale(); this.pond?.now(); this.onChange();
  }
  private hideRetired(group: THREE.Object3D, name: string) { group.traverse(o => { const s = o.userData.standIn as string | undefined; if (s && (this.retired.has(s) || this.retired.has(s + name))) o.visible = false; }); }

  /* ---------------- one thing after another ---------------- */

  /** How far the visitor is from a stretch of the story; what lies behind counts for more. */
  private distance(t: { from: number; to: number }, p: number) { return p < t.from ? t.from - p : p > t.to ? (p - t.to) * 1.6 + 0.05 : 0; }

  private async carryOut(t: Task) {
    if (t.state !== 'waiting') { while (t.state === 'busy') await wait(20); return; }
    t.state = 'busy'; const from = performance.now();
    try { await t.run(); t.state = 'done'; }
    catch (err) {
      if (this.dead) throw err;
      t.state = 'failed'; if (t.name === 'ink') this.hung(false);
      console.warn(`The landscape goes without its ${t.name}.`, err);
    }
    this.timings[t.name] = Math.round(performance.now() - from);
  }

  /** Put up the rest, the nearest first. Runs until the landscape is taken down. */
  async work() {
    if (this.working) return; this.working = true;
    while (!this.dead) {
      const next = this.tasks.filter(t => t.state === 'waiting' && t.from - this.p <= t.lead).sort((a, b) => this.distance(a, this.p) - this.distance(b, this.p) || +!!b.must - +!!a.must)[0];
      if (next) {
        try { await this.carryOut(next); } catch { break; }
        if (!this.tasks.some(t => t.shapes.length && t.state === 'waiting')) this.shop.close();      // nothing left to make: the workers may go
        this.onChange();
      }
      else await new Promise<void>(r => { this.called = r; });
    }
    this.working = false;
  }

  /** The story has moved to `p`. False while the picture there would lack something it cannot do without. */
  near(p: number): boolean {
    if (Math.abs(p - this.p) > 0.004) { this.p = p; const near = (n: Job, was: number) => { const t = this.tasks.find(k => k.shapes.includes(n)); return t ? 50 - this.distance(t, p) * 40 : was; }; this.shop.reorder(near); const c = this.called; this.called = null; c?.(); }
    return !this.tasks.some(t => t.must && t.state !== 'done' && t.state !== 'failed' && p >= t.must[0] && p <= t.must[1]);
  }
  /** Work under way, or due where the visitor is. */
  get busy() { return this.tasks.some(t => t.state === 'busy' || (t.state === 'waiting' && t.from - this.p <= t.lead)); }
  /** 'off' without scans, 'busy' while something is still missing here, then 'ready', or 'partial' when a part never came. */
  get complete(): 'off' | 'busy' | 'ready' | 'partial' { return this.busy ? 'busy' : this.tasks.some(t => t.state === 'failed') ? 'partial' : this.q.scans ? 'ready' : 'off'; }

  /* ---------------- picture by picture ---------------- */

  private fill: (list: 'main' | 'near' | 'far', cam: THREE.Camera) => void = (list, cam) => { this.crowd?.fill(list, cam); this.line?.fill(list, cam); for (const t of this.things) t.fill(list, cam); };

  /** Everything that moves by itself, and what is worth drawing from here. `moved`: the camera has, since the last picture. */
  update(time: number, dt: number, s: State, moved: boolean) {
    const cam = this.camera, { still } = this; view.set(cam, this.renderer.domElement.height, this.q.error); this.sides.from(cam); this.eye.copy(cam.position);
    for (const k of Object.values(this.sites)) if (k) {
      const d = Math.max(0, k.at.distanceTo(this.eye) - k.r);
      k.group.visible = d < view.reach(k.size / 1.5) && (d < 170 || this.sides.sees(k.at.x, k.at.y, k.at.z, k.r));      // close by it may throw a shadow into the picture
    }
    if (this.jacks && !still && this.sites.oilfield?.group.visible) this.jacks.pose(time);
    if (this.sand) { this.sand.veil.value = Math.min(1, s.heat * 1.25) * (0.65 + 0.35 * s.wind); this.sand.group.visible = this.sand.veil.value > 0.003; }      // midday only, stronger as the wind gets up
    this.life.smoke?.update(time, cam, s, still); this.life.day?.update(time, cam, s, still);
    if (this.dust) { const u = this.dust.points[0].uniforms; u.uCam.value.copy(cam.position); u.uDrift.value = still ? 0 : 1; }
    // plants come and go one by one when the landscape changes, not all at once
    if (this.crowd && this.crowd.density !== this.q.flora) {
      const step = dt * 0.35, to = this.q.flora, now = this.crowd.density; this.crowd.density = this.long.density = Math.abs(to - now) <= step ? to : now + Math.sign(to - now) * step;
      if (this.crowd.density === to) this.lightmaps.bakeAO(this.crowd.splats());
    }
    this.pond?.tick(moved);
  }

  /** Shadows first, then the lists of what the picture shows. */
  draw() {
    this.lightmaps.follow(U.uKeyDir.value);
    this.cast.update(this.scene, this.camera, U.uKeyDir.value, this.fill as Fill, (x, z, r) => !this.still && !!this.jacks?.near(x, z, r));
    this.fill('main', this.camera); this.long.fill(this.camera);
  }

  /** The size of a pixel for sparks and motes. */
  pixel(px = this.px) { this.px = px; for (const a of [this.dust, this.flames]) a?.points.forEach(m => { m.uniforms.uPx.value = px; }); }

  /** What follows from the quality and nothing else: safe to repeat whenever something new stands there. */
  private settle() {
    const q = this.q, some = q.lite ? 0.42 : 1;
    this.dust?.share(some); this.flames?.share(some); this.sand?.share(q.life); this.life.smoke?.share(q.life); this.life.day?.share(q.life); this.pixel();
    // the whole land in the water only where that is no burden; elsewhere what makes the picture: sky, palms, ksar and sign
    inMirror(this.sky); for (const w of this.land) w.layers[q.tier === 'high' ? 'enable' : 'disable'](LAYER.mirror);
  }

  /* ---------------- going up or down ---------------- */

  /** Another quality, in place. New programs are built first, beside the old ones, so nothing stands still meanwhile. */
  async change(q: Quality) {
    const was = this.q;
    if (q.lite !== was.lite || q.samples > 0 !== was.samples > 0) await this.restyle(q);
    if (this.dead) return;
    this.q = q; this.cast.resize(q.cast); this.pond?.resize(q.reflect, q.samples); this.settle(); this.cast.stale();
    if (q.scans > was.scans) this.scanTasks();
    const c = this.called; this.called = null; c?.(); this.onChange();
  }

  /** The same materials with other switches: twins of them go through the compiler, then the originals find their programs ready. */
  private async restyle(q: Quality) {
    const twins = new Map<THREE.ShaderMaterial, THREE.ShaderMaterial>(), ghosts: THREE.Object3D[] = [];
    this.scene.traverse(o => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (!m?.isShaderMaterial) return;
      let t = twins.get(m);
      if (!t) { const own = m.uniforms; m.uniforms = {}; t = m.clone(); m.uniforms = own; t.uniforms = own; twins.set(m, t); }
      ghosts.push(Object.create(o, { material: { value: t }, children: { value: [] } }) as THREE.Object3D);
    });
    suit(ghosts, q.lite, q.samples > 0);
    await prepare(this.renderer, ghosts, this.camera, this.into(), this.breathe);
    if (this.dead) return;
    for (const [m, t] of twins) if (JSON.stringify(m.defines) !== JSON.stringify(t.defines) || m.alphaToCoverage !== t.alphaToCoverage) { m.defines = t.defines; m.alphaToCoverage = t.alphaToCoverage; m.needsUpdate = true; }
    window.setTimeout(() => twins.forEach(t => t.dispose()), 2000);                                   // once the originals hold on to the programs
  }

  dispose() {
    this.dead = true; this.hung(false); this.called?.(); this.shop.close();
    const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>();
    this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) geos.add(m.geometry); if (m.material) mats.add(m.material as THREE.Material); (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose(); });
    geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
    this.crowd?.dispose(); this.things.forEach(t => t.dispose()); this.wear.dispose(); this.poster?.dispose(); this.life.smoke?.dispose(); this.life.day?.dispose();
    this.pond?.dispose(); this.dressing.dispose(); this.surfaces.dispose(); this.lightmaps.dispose(); this.cast.dispose(); this.maps?.dispose();
  }
}

/** What the opening is made of; the timber can wait until something is built of it. */
const GROUNDS: Surface[] = ['gravel', 'cliff', 'ripple', 'scree'];
