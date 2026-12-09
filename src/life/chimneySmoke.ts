import * as THREE from 'three';
import type { TimeOfDay } from '../style/palette';

/** One transparent draw for all low Jiangnan tile vents; never captured as ink or ground. */
export function createChimneySmoke(scene: THREE.Scene) {
  const capacity = 108, puffs = 6;
  const geometry = new THREE.SphereGeometry(1, 10, 8);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute('smokeOpacity', alpha);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uSmokeColor: { value: new THREE.Color('#dce3dd') } },
    vertexShader: `attribute float smokeOpacity; varying float vOpacity; varying vec3 vNormal;
      void main(){vOpacity=smokeOpacity; vNormal=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform vec3 uSmokeColor; varying float vOpacity; varying vec3 vNormal;
      void main(){float soft=pow(abs(normalize(vNormal).z),0.9);gl_FragColor=vec4(uSmokeColor,vOpacity*soft);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'jiangnan-smoke-single-batch';
  mesh.userData.inkOutlineExclude = true;
  mesh.userData.groundingExclude = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; scene.add(mesh);
  let emitters: THREE.Object3D[] = [];
  let disposed = false, elapsed = 0;
  const dummy = new THREE.Object3D(), origin = new THREE.Vector3(), scale = new THREE.Vector3();
  const update = (time: number): void => {
    if (disposed) return;
    elapsed = time;
    let count = 0;
    for (let i = 0; i < emitters.length; i++) {
      const emitter = emitters[i]!;
      let visible = true;
      for (let p: THREE.Object3D | null = emitter; p; p = p.parent) if (!p.visible) visible = false;
      emitter.getWorldScale(scale);
      if (!visible || scale.y < 0.96) continue;
      emitter.getWorldPosition(origin);
      for (let j = 0; j < puffs; j++) {
        const t = (time / 10 + j / puffs + i * 0.137) % 1;
        const radius = 0.20 + t * 0.65;
        dummy.position.set(origin.x + Math.sin(t * 3.2 + i) * t * 0.5 + t * 0.65,
          origin.y + 0.12 + t * 4.8, origin.z + Math.cos(t * 3.0 + i) * t * 0.35);
        dummy.scale.set(radius, radius * 1.25, radius * 0.88); dummy.updateMatrix();
        mesh.setMatrixAt(count, dummy.matrix);
        alpha.setX(count, Math.sin(Math.PI * t) * 0.22 * (1 - t * 0.4)); count++;
      }
    }
    mesh.count = count; mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true; alpha.needsUpdate = true;
  };
  return {
    mesh,
    setEmitters(root: THREE.Object3D): void {
      emitters = [];
      root.traverse(object => { if (object.name === 'chimney-smoke-emitter' && emitters.length < capacity / puffs) emitters.push(object); });
      update(elapsed);
    },
    setTime(time: TimeOfDay): void { material.uniforms.uSmokeColor!.value.set(time === 'night' ? '#9bacbc' : time === 'dusk' ? '#e8dbcc' : '#dce3dd'); },
    update,
    getStats: () => ({ emitters: emitters.length, particles: mesh.count, visible: mesh.visible, batches: mesh.visible ? 1 : 0, disposed }),
    dispose(): void {
      if (disposed) return;
      disposed = true; emitters = []; mesh.count = 0; mesh.visible = false; mesh.removeFromParent();
      mesh.dispose(); geometry.dispose(); material.dispose();
    },
  };
}
