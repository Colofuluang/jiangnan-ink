import * as THREE from 'three';
import { INK_PALETTE } from '../style/palette';

export interface MatteMaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

/**
 * Matte paper-and-ink material factory: avoids glossy/plastic specular shine.
 */
export function createMatteMaterial(
  options: MatteMaterialOptions,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: options.color ?? '#ffffff',
    map: options.map ?? null,
    roughness: options.roughness ?? 0.94,
    metalness: options.metalness ?? 0.0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1.0,
    side: options.side ?? THREE.FrontSide,
  });
}

/**
 * Adds restrained Huizhou-ink architectural outline edges to stone meshes.
 */
export function attachInkEdges(
  mesh: THREE.Mesh,
  thresholdAngle = 24,
  opacity = 0.34,
  color: THREE.ColorRepresentation = INK_PALETTE.huiInk,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const lineMaterial = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const line = new THREE.LineSegments(edges, lineMaterial);
  line.renderOrder = 2;
  mesh.add(line);
  return line;
}
