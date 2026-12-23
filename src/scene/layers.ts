import type * as THREE from 'three';

/** Who sees what: the picture draws layer 0; the two shadow maps and the pond's mirror have layers of their own. */
export const LAYER = { near: 1, mirror: 2, far: 3 } as const;

const solid = (o: THREE.Object3D, f: (c: THREE.Object3D) => void) => o.traverse(c => { if ((c as THREE.Mesh).isMesh && !c.userData.noCast) f(c); });
/** Let everything solid under `o` cast shadows. Painted shadows, flames, wires and water opt out with userData.noCast. */
export const castShadow = <T extends THREE.Object3D>(o: T): T => { solid(o, c => { c.layers.enable(LAYER.near); c.layers.enable(LAYER.far); }); return o; };
/** Show it in the pond too. */
export const inMirror = <T extends THREE.Object3D>(o: T): T => { o.traverse(c => c.layers.enable(LAYER.mirror)); return o; };
