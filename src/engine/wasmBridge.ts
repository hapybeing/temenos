import * as THREE from 'three';

export interface TemenosWasmExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  init: () => number;
  step: (
    dt: number, targetS: number, mouseX: number, mouseY: number,
    freeOrbit: number, orbitYaw: number, orbitPitch: number, orbitDist: number,
    resonateHeld: number, gearSpeed: number, windStrength: number, sunOverride: number
  ) => void;
  inject_ripple: (x: number, z: number, strength: number) => void;
  mesh_pos_ptr: (id: number) => number;
  mesh_pos_len: (id: number) => number;
  mesh_norm_ptr: (id: number) => number;
  mesh_uv_ptr: (id: number) => number;
  mesh_uv_len: (id: number) => number;
  mesh_curv_ptr: (id: number) => number;
  mesh_curv_len: (id: number) => number;
  mesh_idx_ptr: (id: number) => number;
  mesh_idx_len: (id: number) => number;
  particle_count: () => number;
  particle_pos_ptr: () => number;
  particle_attr_ptr: () => number;
  gear_angles_ptr: () => number;
  gear_tooth_ticks: () => number;
  state_ptr: () => number;
  state_len: () => number;
}

export class RustKernel {
  public exports: TemenosWasmExports;
  private constructor(exports: TemenosWasmExports) {
    this.exports = exports;
    this.exports.init();
  }
  public static async load(): Promise<RustKernel> {
    const res = await fetch('./wasm/temenos_engine.wasm');
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new RustKernel(instance.exports as TemenosWasmExports);
  }
  public buildGeometry(meshId: number): THREE.BufferGeometry {
    const e = this.exports;
    const mem = e.memory.buffer;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mem, e.mesh_pos_ptr(meshId), e.mesh_pos_len(meshId)).slice(), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(mem, e.mesh_norm_ptr(meshId), e.mesh_pos_len(meshId)).slice(), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mem, e.mesh_uv_ptr(meshId), e.mesh_uv_len(meshId)).slice(), 2));
    geo.setAttribute('aCurvature', new THREE.BufferAttribute(new Float32Array(mem, e.mesh_curv_ptr(meshId), e.mesh_curv_len(meshId)).slice(), 1));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(mem, e.mesh_idx_ptr(meshId), e.mesh_idx_len(meshId)).slice(), 1));
    return geo;
  }
  public getGearAngles(): Float32Array {
    return new Float32Array(this.exports.memory.buffer, this.exports.gear_angles_ptr(), 8);
  }
  public getParticlePositions(): Float32Array {
    return new Float32Array(this.exports.memory.buffer, this.exports.particle_pos_ptr(), this.exports.particle_count() * 3);
  }
  public getParticleAttributes(): Float32Array {
    return new Float32Array(this.exports.memory.buffer, this.exports.particle_attr_ptr(), this.exports.particle_count() * 2).slice();
  }
}
