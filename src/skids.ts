import * as T from "three";
import type { Race } from "./race";

// Ring of short tyre imprints stored in road coordinates.
export function skids(scene: T.Scene) {
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x080c13,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
    480,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
  let index = 0,
    previous: T.Vector3[] | undefined,
    area = false;
  const stamp = new T.Object3D();
  return (r: Race, active: boolean) => {
    if (!active || area !== r.parking) {
      index = mesh.count = 0;
      previous = undefined;
      area = r.parking;
    }
    mesh.position.z = r.parking ? 0 : r.distance;
    if (
      !active ||
      r.magnitude < 2 ||
      (!r.handbrake && Math.abs(r.slip) < 0.19)
    ) {
      previous = undefined;
      return;
    }
    const c = Math.cos(r.yaw),
      s = Math.sin(r.yaw);
    const pair = [-0.79, 0.79].map(
      (side) =>
        new T.Vector3(
          r.x + side * c - 1.48 * s,
          0.012,
          -r.distance + side * s + 1.48 * c,
        ),
    );
    if (previous) {
      for (let i = 0; i < 2; i++) {
        const from = previous[i],
          to = pair[i];
        stamp.position.lerpVectors(from, to, 0.5);
        stamp.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        stamp.scale.set(0.227, 1, from.distanceTo(to) + 0.043);
        stamp.updateMatrix();
        mesh.setMatrixAt(index, stamp.matrix);
        index = (index + 1) % 480;
        mesh.count = Math.min(480, mesh.count + 1);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    previous = pair;
  };
}
