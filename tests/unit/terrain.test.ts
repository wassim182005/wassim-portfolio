import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ground } from '../../src/scene/shapes/land';
import { unpack } from '../../src/scene/shapes/pack';
import { pathX, heightAt } from '../../src/scene/noise';
import { zAt } from '../../src/scene/layout';

for (const fine of [true, false]) {
  describe(`the ground (${fine ? 'full' : 'light'})`, () => {
    const g = ground(fine), geo = unpack(g.geo, true); geo.setDrawRange(0, g.full);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));

    it('has every vertex normal facing up', () => {
      const n = geo.attributes.normal;
      let down = 0;
      for (let i = 0; i < n.count; i++) if (n.getY(i) <= 0) down++;
      expect(down).toBe(0);
    });

    it('is hit by downward rays above the road along the whole ride', () => {
      const ray = new THREE.Raycaster();
      const misses: number[] = [];
      for (let i = 0; i <= 10; i++) {
        const z = zAt(i / 10);
        const x = pathX(z);
        ray.set(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(mesh)[0];
        if (!hit) { misses.push(z); continue; }
        expect(Math.abs(hit.point.y - heightAt(x, z))).toBeLessThan(fine ? 0.4 : 1.5);
      }
      expect(misses).toEqual([]);
    });
  });
}
