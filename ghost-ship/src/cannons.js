import * as THREE from 'three';
import { Batcher } from './batch.js';
import { hullAt } from './hull.js';
import { PORT_X, PORT_Y } from './mats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildCannons(parent, M) {
  const barrelProfile = [
    [0.0, -1.45], [0.14, -1.45], [0.19, -1.38], [0.17, -1.3], [0.27, -1.2], [0.33, -0.9], [0.31, -0.2], [0.27, 0.4], [0.24, 0.8], [0.22, 1.1], [0.21, 1.22], [0.28, 1.26], [0.3, 1.34], [0.23, 1.38], [0.0, 1.38],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const barrelGeo = new THREE.LatheGeometry(barrelProfile, 14);
  barrelGeo.rotateX(Math.PI / 2); // axis along +z (muzzle toward +z)
  const cannons = [];
  const muzzles = [];
  for (const side of [-1, 1]) {
    PORT_X.forEach((px, i) => {
      const [xr, w] = hullAt(px, PORT_Y);
      const group = new THREE.Group();
      group.position.set(xr, PORT_Y - 0.08, 0);
      // build in local space: muzzle along +z (starboard); flip for port
      const b = new Batcher();
      b.add(barrelGeo, M.iron, 0, 0, 0);
      // reinforcing rings
      for (const z of [-0.5, 0.6]) b.add(new THREE.TorusGeometry(0.3 - z * 0.05, 0.03, 5, 12), M.iron, 0, 0, z);
      b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 5), M.iron, 0, 0, -0.2, 0, 0, Math.PI / 2); // trunnions
      b.flush(group, { cast: true, receive: true });
      const b2 = new Batcher();
      for (const s of [-1, 1]) b2.add(new THREE.BoxGeometry(0.16, 0.5, 1.9), M.wood, s * 0.42, -0.32, -0.2);
      b2.add(new THREE.BoxGeometry(0.9, 0.12, 0.3), M.wood, 0, -0.5, -0.95);
      for (const [x, z] of [[-1, 0.4], [1, 0.4], [-1, -0.95], [1, -0.95]]) b2.add(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10), M.wood, x * 0.55, -0.62, z, 0, 0, Math.PI / 2);
      b2.add(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 5), M.iron, 0, -0.62, 0, 0, 0, Math.PI / 2);
      b2.flush(group);
      group.rotation.y = side > 0 ? 0 : Math.PI;
      const zIn = side * (w - 2.25); // retracted resting position along z
      group.position.z = side * (w - 1.1);
      group.userData = { side, rest: group.position.z, dir: side, recoil: 0, t0: -10, fireAt: -1, w, portIdx: i };
      parent.add(group);
      cannons.push(group);
      // muzzle tip in ship space (resting)
      muzzles.push({ cannon: group, side, x: xr, y: PORT_Y - 0.08, zTip: side * (w + 0.28), dir: V(0, 0, side) });
    });
  }
  return { cannons, muzzles };
}
