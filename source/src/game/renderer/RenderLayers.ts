import * as THREE from 'three';

/** Secondary render layer used only by the water-reflection depth/mask pass. */
export const WATER_RENDER_LAYER = 1;

/** Keep a water mesh visible to the normal layer-0 camera while tagging it for reflection rendering. */
export function markWaterSurface(mesh: THREE.Mesh): void {
  mesh.layers.enable(WATER_RENDER_LAYER);
  mesh.userData.fableWaterSurface = true;
}

/** A water mesh deliberately tagged by the chunk renderer, not just any transparent object. */
export function isWaterSurface(object: THREE.Object3D): object is THREE.Mesh {
  const mesh = object as THREE.Mesh;
  return mesh.isMesh === true
    && mesh.userData.fableWaterSurface === true
    && mesh.layers.isEnabled(WATER_RENDER_LAYER);
}
