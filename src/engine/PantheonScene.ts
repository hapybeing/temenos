import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { REALMS } from '../data/realms';
import { RustKernel } from './wasmBridge';
import { GreekAudioEngine } from './GreekAudio';
import {
  BRONZE_FRAG,
  BRONZE_VERT,
  CLOUD_FRAG,
  CLOUD_VERT,
  FILMIC_POST_SHADER,
  GOD_RAY_FRAG,
  GOD_RAY_VERT,
  MAGMA_RIFT_FRAG,
  MAGMA_RIFT_VERT,
  MONOLITH_FRAG,
  MONOLITH_VERT,
  PARTICLE_FRAG,
  PARTICLE_VERT,
  RIBBON_FRAG,
  RIBBON_VERT,
  SKY_FRAG,
  SKY_VERT,
  SOLAR_CORONA_FRAG,
  SOLAR_CORONA_VERT,
  WATER_CAUSTICS_FRAG,
  WATER_CAUSTICS_VERT
} from './shaders';

export interface TelemetrySnapshot {
  rustMs: number;
  fps: number;
  siderealRad: number;
  anomalyRad: number;
  sarosRad: number;
  progress: number;
  realmProximity: number;
}

const SANCTUARY_T = [0.05, 0.28, 0.51, 0.75, 0.96];

function withCurv(geo: THREE.BufferGeometry, val: number): THREE.BufferGeometry {
  const arr = new Float32Array(geo.attributes.position.count);
  arr.fill(val);
  geo.setAttribute('aCurvature', new THREE.BufferAttribute(arr, 1));
  return geo;
}

export class PantheonScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private filmicPass: ShaderPass;
  private rust: RustKernel;
  private audio: GreekAudioEngine;

  // Shared reactive uniforms continuously morphed along the 260m 3D spline
  private U = {
    uTime: { value: 0 },
    uAwaken: { value: 0 },
    uPrimary: { value: new THREE.Color(...REALMS[0].primary) },
    uSecondary: { value: new THREE.Color(...REALMS[0].secondary) },
    uSkyTop: { value: new THREE.Color(...REALMS[0].skyTop) },
    uSkyMid: { value: new THREE.Color(...REALMS[0].skyMid) },
    uSkyLow: { value: new THREE.Color(...REALMS[0].skyLow) },
    uFogColor: { value: new THREE.Color(...REALMS[0].skyMid).multiplyScalar(0.55) },
    uFogDensity: { value: 0.014 }
  };

  // Continuous 3D Flight Spline
  private flightCurve!: THREE.CatmullRomCurve3;
  private lookCurve!: THREE.CatmullRomCurve3;
  private skyDome!: THREE.Mesh;
  private particlePoints!: THREE.Points;

  // Animated World Elements
  private solarGroup = new THREE.Group();
  private solarRings: THREE.Mesh[] = [];
  private tridentRings: THREE.Mesh[] = [];
  private antikytheraGroup = new THREE.Group();
  private gearMeshes: THREE.Mesh[] = [];
  private armRings: THREE.Mesh[] = [];
  private wingPair: THREE.Mesh[] = [];
  private cloudSprites: { mesh: THREE.Mesh; baseX: number; speed: number; phase: number }[] = [];
  private styxLanterns: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  private elysiumRings: THREE.Mesh[] = [];
  private monolithMouseUniforms: { value: THREE.Vector2 }[] = [];
  private floatingShards: { mesh: THREE.Mesh; base: THREE.Vector3; speed: number; phase: number }[] = [];

  // Rust Verlet Silk Banners (live in Helios Tholos)
  private clothGeo!: THREE.BufferGeometry;
  private clothPosArr!: Float32Array;
  private clothNormArr!: Float32Array;

  // Rust Curl-Noise Particles (follow camera through the entire 260m cosmos)
  private pPosArr!: Float32Array;
  private pGeo!: THREE.BufferGeometry;
  private pUniforms!: {
    uPixelRatio: { value: number };
    uAwaken: { value: number };
    uTime: { value: number };
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
  };

  // Interactive Flight & Orbit State
  public activeRealm = 0;
  public autoFly = true;
  public hasEntered = false;
  private targetProgress = 0.04;
  private progress = 0.04;
  private prevProgress = 0.04;
  private awakenHeld = false;
  private awakenVal = 0;

  private mouseX = 0;
  private mouseY = 0;
  private smoothMX = 0;
  private smoothMY = 0;

  // Free 360° orbit offset (drag anywhere to look around freely!)
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private orbitYawOffset = 0;
  private orbitPitchOffset = 0;
  private targetOrbitYaw = 0;
  private targetOrbitPitch = 0;

  private camPos = new THREE.Vector3(0, 5.5, 22);
  private camTarget = new THREE.Vector3(0, 4.2, -10);
  private tmpColA = new THREE.Color();
  private tmpColB = new THREE.Color();
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();

  private onRealmChanged: (idx: number) => void;
  private onTelemetry: (snap: TelemetrySnapshot) => void;

  private lastFrameTime = performance.now();
  private frameCounter = 0;
  private fpsAccum = 0;
  private rustMsAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    rust: RustKernel,
    audio: GreekAudioEngine,
    callbacks: {
      onRealmChanged: (idx: number) => void;
      onModeChanged: (pantheon: boolean) => void;
      onTelemetry: (snap: TelemetrySnapshot) => void;
    }
  ) {
    this.rust = rust;
    this.audio = audio;
    this.onRealmChanged = callbacks.onRealmChanged;
    this.onTelemetry = callbacks.onTelemetry;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.2, 420);

    // Post-Processing: RenderPass -> UnrealBloomPass -> Filmic Chromatic/Speed/Grain Pass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.48, 0.68, 0.68);
    this.composer.addPass(this.bloomPass);

    this.filmicPass = new ShaderPass(FILMIC_POST_SHADER);
    this.composer.addPass(this.filmicPass);

    this.buildCurves();
    this.buildWorld();
    this.bindPointerAndResize(canvas);
    this.animate(performance.now());
  }

  private buildCurves(): void {
    // Sweeping 260-meter cinema camera flight path weaving through all 5 3D Sanctuaries
    this.flightCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 5.2, 24),       // Threshold approach to Helios Tholos
      new THREE.Vector3(3.2, 4.6, 10),     // Sweeping inside Helios Colonnade
      new THREE.Vector3(-4.5, 4.2, -16),   // Exiting Helios over mirror sea
      new THREE.Vector3(5.8, 3.6, -42),    // Diving low into Poseidon's Abyssal Trench
      new THREE.Vector3(-2.8, 3.8, -66),   // Gliding past sunken columns & trident rings
      new THREE.Vector3(4.5, 5.0, -96),    // Approaching Hephaestus's Antikythera Forge
      new THREE.Vector3(-1.2, 4.8, -120),  // Flying straight THROUGH the colossal spinning gears
      new THREE.Vector3(-6.2, 7.5, -148),  // Beginning dramatic climb into Olympus clouds
      new THREE.Vector3(3.5, 14.5, -176),  // Soaring through Nike's colossal beating marble wings
      new THREE.Vector3(-3.2, 13.8, -208), // Emerging into twilight astral Styx
      new THREE.Vector3(0.0, 12.6, -234)   // Arriving at Persephone & Elysium Celestial Pool
    ]);

    this.lookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 4.4, -2),
      new THREE.Vector3(0, 4.5, -14),
      new THREE.Vector3(0, 4.0, -40),
      new THREE.Vector3(0, 4.2, -68),
      new THREE.Vector3(0, 4.5, -92),
      new THREE.Vector3(0, 5.2, -124),
      new THREE.Vector3(0, 5.6, -146),
      new THREE.Vector3(0, 12.5, -180),
      new THREE.Vector3(0, 14.5, -202),
      new THREE.Vector3(0, 12.2, -242),
      new THREE.Vector3(0, 12.4, -264)
    ]);
  }

  private buildWorld(): void {
    const loader = new THREE.TextureLoader();

    // 1. Camera-Following Aurora & Hipparchan Star Sky Dome
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(220, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: this.U,
        side: THREE.BackSide,
        depthWrite: false
      })
    );
    this.scene.add(this.skyDome);

    const goldMat = new THREE.ShaderMaterial({
      vertexShader: BRONZE_VERT,
      fragmentShader: BRONZE_FRAG,
      uniforms: { ...this.U, uGild: { value: 0.94 } }
    });
    const marbleMat = new THREE.ShaderMaterial({
      vertexShader: BRONZE_VERT,
      fragmentShader: BRONZE_FRAG,
      uniforms: { ...this.U, uGild: { value: 0.14 } }
    });
    const darkStoneMat = new THREE.ShaderMaterial({
      vertexShader: BRONZE_VERT,
      fragmentShader: BRONZE_FRAG,
      uniforms: { ...this.U, uGild: { value: 0.32 } }
    });

    const colGeo = this.rust.buildGeometry(0);
    const wingGeo = this.rust.buildGeometry(5);

    // Helper: Build a sculpted 3D depth-displaced curved Portal Monolith
    const createMonolith = (realmIdx: number, pos: THREE.Vector3, scale = 1.0): THREE.Group => {
      const r = REALMS[realmIdx];
      const group = new THREE.Group();
      group.position.copy(pos);
      group.scale.setScalar(scale);

      const vistaTex = loader.load(r.vistaUri);
      vistaTex.colorSpace = THREE.SRGBColorSpace;
      const depthTex = loader.load(r.depthUri);

      const geo = new THREE.PlaneGeometry(13.5, 7.6, 64, 36);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const nx = pa.getX(i) / 6.75;
        pa.setZ(i, -(nx * nx) * 1.15);
      }
      geo.computeVertexNormals();

      const mouseU = { value: new THREE.Vector2(0, 0) };
      this.monolithMouseUniforms.push(mouseU);

      const mesh = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          vertexShader: MONOLITH_VERT,
          fragmentShader: MONOLITH_FRAG,
          uniforms: {
            uMap: { value: vistaTex },
            uDepth: { value: depthTex },
            uTime: this.U.uTime,
            uAwaken: this.U.uAwaken,
            uMode: { value: r.motionMode },
            uMouse: mouseU,
            uPrimary: { value: new THREE.Color(...r.primary) },
            uSecondary: { value: new THREE.Color(...r.secondary) },
            uFogColor: this.U.uFogColor,
            uFogDensity: this.U.uFogDensity
          },
          side: THREE.DoubleSide
        })
      );
      group.add(mesh);

      // Architectural bronze crown & pedestal framing the 3D monolith
      const crown = new THREE.Mesh(withCurv(new THREE.BoxGeometry(14.6, 0.34, 0.85), 0.9), goldMat);
      crown.position.set(0, 4.1, -0.4);
      const base = new THREE.Mesh(withCurv(new THREE.BoxGeometry(15.2, 0.45, 1.4), 0.7), marbleMat);
      base.position.set(0, -4.05, -0.3);
      group.add(crown, base);

      return group;
    };

    // Helper: Add volumetric Fresnel-softened God Ray light shafts
    const addGodRays = (center: THREE.Vector3, count: number, spread: number, colorHex: string, height = 34): void => {
      const rayGeo = new THREE.CylinderGeometry(1.1, 4.6, height, 24, 1, true);
      const rayMat = new THREE.ShaderMaterial({
        vertexShader: GOD_RAY_VERT,
        fragmentShader: GOD_RAY_FRAG,
        uniforms: {
          uTime: this.U.uTime,
          uAwaken: this.U.uAwaken,
          uColor: { value: new THREE.Color(colorHex) }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + 0.4;
        const m = new THREE.Mesh(rayGeo, rayMat);
        m.position.set(
          center.x + Math.cos(ang) * spread,
          center.y + height * 0.42,
          center.z + Math.sin(ang) * spread
        );
        m.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
        m.rotation.x = 0.08;
        this.scene.add(m);
      }
    };

    // =========================================================================
    // CONTINUOUS REAL-TIME REFLECTIVE SEA (Sanctuaries I–III: z = +40 to -165)
    // =========================================================================
    const mainReflector = new Reflector(new THREE.PlaneGeometry(110, 220), {
      clipBias: 0.003,
      textureWidth: Math.floor(window.innerWidth * 0.55),
      textureHeight: Math.floor(window.innerHeight * 0.55),
      color: 0x26293d
    });
    mainReflector.rotation.x = -Math.PI / 2;
    mainReflector.position.set(0, 0.0, -62);
    this.scene.add(mainReflector);

    const waterOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 220, 48, 96),
      new THREE.ShaderMaterial({
        vertexShader: WATER_CAUSTICS_VERT,
        fragmentShader: WATER_CAUSTICS_FRAG,
        uniforms: this.U,
        transparent: true,
        depthWrite: false
      })
    );
    waterOverlay.rotation.x = -Math.PI / 2;
    waterOverlay.position.set(0, 0.08, -62);
    this.scene.add(waterOverlay);

    // =========================================================================
    // ARIADNE'S GOLDEN THREAD — Twin Flowing 3D Energy Ribbons Along Spline
    // =========================================================================
    const ribbonMat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      uniforms: this.U,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    [-1, 1].forEach((side) => {
      const pts = this.flightCurve.getPoints(80).map((p, idx) => {
        const wave = Math.sin(idx * 0.45) * 1.4;
        return new THREE.Vector3(p.x + side * (5.2 + wave), Math.max(0.7, p.y - 2.6 + Math.cos(idx * 0.35) * 0.8), p.z);
      });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.065, 6, false), ribbonMat);
      this.scene.add(tube);
    });

    // =========================================================================
    // SANCTUARY I — HELIOS & THE THOLOS OF DELPHI (z ≈ 0)
    // =========================================================================
    const tholos = new THREE.Group();
    tholos.position.set(0, 0, -2);
    // Stepped circular marble stylobate
    for (let step = 0; step < 3; step++) {
      const cyl = new THREE.Mesh(
        withCurv(new THREE.CylinderGeometry(12.2 + step * 0.8, 12.6 + step * 0.8, 0.32, 48), 0.65),
        marbleMat
      );
      cyl.position.y = 0.16 + (2 - step) * 0.32;
      tholos.add(cyl);
    }
    // 12 fluted Rust Doric columns ringing the Tholos
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.25;
      // Keep direct front entry gap clear for dramatic camera entry
      if (Math.cos(a) > 0.88) continue;
      const col = new THREE.Mesh(colGeo, marbleMat);
      col.position.set(Math.sin(a) * 10.6, 0.85, Math.cos(a) * 10.6);
      col.scale.set(1.12, 1.68, 1.12);
      tholos.add(col);
    }
    // Gilded entablature crown ring
    const entablature = new THREE.Mesh(withCurv(new THREE.TorusGeometry(10.6, 0.36, 14, 72), 0.92), goldMat);
    entablature.rotation.x = Math.PI / 2;
    entablature.position.y = 9.75;
    tholos.add(entablature);

    // Live Rust Verlet Woven Silk Sanctuary Banners inside Helios Tholos!
    const clothPosLen = this.rust.exports.cloth_pos_len();
    this.clothPosArr = new Float32Array(clothPosLen);
    this.clothNormArr = new Float32Array(clothPosLen);
    this.clothGeo = new THREE.BufferGeometry();
    this.clothGeo.setAttribute('position', new THREE.BufferAttribute(this.clothPosArr, 3));
    this.clothGeo.setAttribute('normal', new THREE.BufferAttribute(this.clothNormArr, 3));
    this.clothGeo.setAttribute('uv', new THREE.BufferAttribute(this.rust.getClothUvs(), 2));
    this.clothGeo.setIndex(new THREE.BufferAttribute(this.rust.getClothIndices(), 1));
    const clothMesh = new THREE.Mesh(
      this.clothGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd96b27,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82
      })
    );
    clothMesh.scale.set(1.55, 1.45, 1.55);
    clothMesh.position.y = 0.8;
    tholos.add(clothMesh);

    // Blazing 3D Volumetric Solar Corona suspended in the heart of Helios
    this.solarGroup.position.set(0, 6.2, -3.5);
    const sunSphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.75, 5),
      new THREE.ShaderMaterial({
        vertexShader: SOLAR_CORONA_VERT,
        fragmentShader: SOLAR_CORONA_FRAG,
        uniforms: { uTime: this.U.uTime, uAwaken: this.U.uAwaken }
      })
    );
    this.solarGroup.add(sunSphere);
    [2.55, 3.25, 4.05].forEach((rad, k) => {
      const r = new THREE.Mesh(withCurv(new THREE.TorusGeometry(rad, 0.045, 12, 84), 0.95), goldMat);
      r.rotation.x = k * 0.6;
      this.solarGroup.add(r);
      this.solarRings.push(r);
    });
    tholos.add(this.solarGroup);
    this.scene.add(tholos);

    this.scene.add(createMonolith(0, new THREE.Vector3(0, 5.4, -15.5), 1.05));
    addGodRays(new THREE.Vector3(0, 0, -4), 4, 7.5, '#F6B951', 36);

    // =========================================================================
    // SANCTUARY II — POSEIDON & THE ABYSSAL SANCTUARY (z ≈ -62)
    // =========================================================================
    const poseidonGroup = new THREE.Group();
    poseidonGroup.position.set(0, 0, -62);
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const col = new THREE.Mesh(colGeo, darkStoneMat);
      col.position.set(side * (9.2 + (i % 3) * 2.2), -0.6, (i - 5) * 4.6);
      col.scale.set(1.25, 1.85 + (i % 3) * 0.28, 1.25);
      // Dramatic sunken architectural tilt
      col.rotation.z = side * (0.06 + (i % 3) * 0.05);
      col.rotation.x = ((i % 2) - 0.5) * 0.08;
      poseidonGroup.add(col);
    }
    // 3 Colossal Rotating Bronze Trident Portal Rings you fly straight through!
    [-12, 0, 12].forEach((zOff, idx) => {
      const ring = new THREE.Mesh(
        withCurv(new THREE.TorusGeometry(8.4 - idx * 0.6, 0.14, 14, 84), 0.92),
        goldMat
      );
      ring.position.set(0, 5.2, zOff);
      poseidonGroup.add(ring);
      this.tridentRings.push(ring);
    });
    this.scene.add(poseidonGroup);

    this.scene.add(createMonolith(1, new THREE.Vector3(-4.2, 5.2, -77), 1.1));
    addGodRays(new THREE.Vector3(0, 0, -62), 5, 8.5, '#2EE6D6', 38);

    // =========================================================================
    // SANCTUARY III — HEPHAESTUS & THE COLOSSAL ANTIKYTHERA FORGE (z ≈ -124)
    // =========================================================================
    // Boiling volcanic magma rift glowing right beneath the gears
    const magmaPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34, 40, 40),
      new THREE.ShaderMaterial({
        vertexShader: MAGMA_RIFT_VERT,
        fragmentShader: MAGMA_RIFT_FRAG,
        uniforms: { uTime: this.U.uTime, uAwaken: this.U.uAwaken },
        transparent: true,
        depthWrite: false
      })
    );
    magmaPlane.rotation.x = -Math.PI / 2;
    magmaPlane.position.set(0, 0.16, -124);
    this.scene.add(magmaPlane);

    // Colossal 16-meter Rust-Driven Antikythera Celestial Mechanism!
    this.antikytheraGroup.position.set(0, 6.2, -124);
    const gearOffsets: [number, number, number][] = [
      [0, 0, 0],
      [4.2, 1.3, 1.4],
      [0, 0, -1.6],
      [-3.4, 2.2, 1.8],
      [2.1, -2.6, 1.2],
      [-2.5, -2.4, -1.1]
    ];
    this.gearMeshes = [7, 8, 9, 10, 11, 12].map((id, idx) => {
      const m = new THREE.Mesh(this.rust.buildGeometry(id), goldMat);
      m.position.set(...gearOffsets[idx]);
      m.scale.setScalar(3.15);
      m.rotation.x = Math.PI / 2;
      this.antikytheraGroup.add(m);
      return m;
    });
    this.armRings = [7.4, 8.6, 9.8, 11.0].map((rad, k) => {
      const r = new THREE.Mesh(withCurv(new THREE.TorusGeometry(rad, 0.11, 14, 96), 0.94), goldMat);
      r.rotation.x = k * 0.55;
      this.antikytheraGroup.add(r);
      return r;
    });
    this.scene.add(this.antikytheraGroup);

    this.scene.add(createMonolith(2, new THREE.Vector3(3.8, 6.2, -138), 1.12));
    addGodRays(new THREE.Vector3(0, 0, -124), 4, 9.0, '#FF6B2B', 38);

    // =========================================================================
    // SANCTUARY IV — NIKE & THE CLOUDS OF OLYMPUS (z ≈ -186, y ≈ +14)
    // =========================================================================
    const olympusGroup = new THREE.Group();
    olympusGroup.position.set(0, 12.5, -186);

    // 56 layered volumetric drifting rose-gold & amethyst Olympian clouds
    const cloudGeo = new THREE.PlaneGeometry(18, 11);
    for (let i = 0; i < 56; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        uniforms: {
          uTime: this.U.uTime,
          uAwaken: this.U.uAwaken,
          uColorA: { value: new THREE.Color(i % 2 === 0 ? '#FFB87A' : '#F29BFF') },
          uColorB: { value: new THREE.Color('#3B1B54') },
          uSeed: { value: i * 1.73 }
        },
        transparent: true,
        depthWrite: false
      });
      const m = new THREE.Mesh(cloudGeo, mat);
      const bx = (Math.random() - 0.5) * 68;
      const by = -7.5 + Math.random() * 14.0;
      const bz = (Math.random() - 0.5) * 58;
      m.position.set(bx, by, bz);
      const sc = 0.7 + Math.random() * 1.35;
      m.scale.set(sc, sc * 0.75, 1);
      olympusGroup.add(m);
      this.cloudSprites.push({ mesh: m, baseX: bx, speed: 0.4 + Math.random() * 0.8, phase: Math.random() * 6.28 });
    }

    // Colossal Flapping Parian Marble Wings of Nike (Rust geometry, 4.2x scale!)
    const wingR = new THREE.Mesh(wingGeo, marbleMat);
    const wingL = new THREE.Mesh(wingGeo, marbleMat);
    wingR.scale.setScalar(4.2);
    wingL.scale.set(-4.2, 4.2, 4.2);
    wingR.position.set(4.6, 0.5, -4.5);
    wingL.position.set(-4.6, 0.5, -4.5);
    olympusGroup.add(wingR, wingL);
    this.wingPair = [wingR, wingL];

    // Triumphal Olympian Arch Framing the Sky
    [-8.5, 8.5].forEach((x) => {
      const col = new THREE.Mesh(colGeo, marbleMat);
      col.position.set(x, -4.8, -5.0);
      col.scale.set(1.3, 2.0, 1.3);
      olympusGroup.add(col);
    });
    const archRing = new THREE.Mesh(withCurv(new THREE.TorusGeometry(8.5, 0.22, 14, 72, Math.PI), 0.94), goldMat);
    archRing.position.set(0, 6.2, -5.0);
    olympusGroup.add(archRing);

    this.scene.add(olympusGroup);
    this.scene.add(createMonolith(3, new THREE.Vector3(0, 15.2, -200), 1.15));
    addGodRays(new THREE.Vector3(0, 9.0, -186), 4, 8.0, '#F29BFF', 34);

    // =========================================================================
    // SANCTUARY V — PERSEPHONE & THE ELYSIAN STYX (z ≈ -248, y ≈ +11)
    // =========================================================================
    const elysiumGroup = new THREE.Group();
    elysiumGroup.position.set(0, 8.2, -248);

    // Suspended Celestial Obsidian Mirror Pool
    const styxReflector = new Reflector(new THREE.CircleGeometry(28, 64), {
      clipBias: 0.003,
      textureWidth: Math.floor(window.innerWidth * 0.5),
      textureHeight: Math.floor(window.innerHeight * 0.5),
      color: 0x1d1633
    });
    styxReflector.rotation.x = -Math.PI / 2;
    elysiumGroup.add(styxReflector);

    // 24 Floating Luminous Ruby-Gold Styx Lanterns
    const lanternGeo = new THREE.OctahedronGeometry(0.32, 1);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rad = 10.5 + (i % 3) * 4.2;
      const lantern = new THREE.Mesh(
        lanternGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff4c7c : 0xf6b951 })
      );
      const by = 1.4 + (i % 4) * 1.45;
      lantern.position.set(Math.cos(a) * rad, by, Math.sin(a) * rad);
      elysiumGroup.add(lantern);
      this.styxLanterns.push({ mesh: lantern, baseY: by, phase: i * 0.72 });
    }

    // Colossal Hipparchan Celestial Armillary Sphere
    [8.2, 9.6, 11.2].forEach((rad, k) => {
      const ring = new THREE.Mesh(withCurv(new THREE.TorusGeometry(rad, 0.075, 12, 96), 0.96), goldMat);
      ring.position.set(0, 5.2, -2.0);
      ring.rotation.x = k * 0.7;
      ring.rotation.y = k * 0.5;
      elysiumGroup.add(ring);
      this.elysiumRings.push(ring);
    });
    this.scene.add(elysiumGroup);

    this.scene.add(createMonolith(4, new THREE.Vector3(0, 13.4, -261), 1.18));
    addGodRays(new THREE.Vector3(0, 8.2, -248), 5, 9.5, '#9B7BFF', 36);

    // =========================================================================
    // FLOATING GILDED SHARDS SCATTERED ALONG THE ENTIRE 260M ODYSSEY
    // =========================================================================
    const shardGeo = withCurv(new THREE.OctahedronGeometry(0.16, 0), 0.95);
    for (let i = 0; i < 160; i++) {
      const t = Math.random();
      const pt = this.flightCurve.getPoint(t);
      const base = new THREE.Vector3(
        pt.x + (Math.random() - 0.5) * 28,
        pt.y + (Math.random() - 0.5) * 14,
        pt.z + (Math.random() - 0.5) * 16
      );
      const mesh = new THREE.Mesh(shardGeo, goldMat);
      mesh.position.copy(base);
      mesh.scale.set(0.7 + Math.random(), 1.6 + Math.random() * 1.4, 0.45);
      this.scene.add(mesh);
      this.floatingShards.push({ mesh, base, speed: 0.4 + Math.random() * 1.2, phase: Math.random() * 6.28 });
    }

    // =========================================================================
    // 3,200 RUST CURL-NOISE PARTICLES (FOLLOW CAMERA THROUGH THE ENTIRE WORLD)
    // =========================================================================
    const pCount = this.rust.exports.particle_count();
    this.pPosArr = new Float32Array(pCount * 3);
    const pAttrArr = this.rust.getParticleAttributes();
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPosArr, 3));
    this.pGeo.setAttribute('aAttr', new THREE.BufferAttribute(pAttrArr, 2));
    this.pUniforms = {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uAwaken: this.U.uAwaken,
      uTime: this.U.uTime,
      uColorA: { value: new THREE.Color(...REALMS[0].partA) },
      uColorB: { value: new THREE.Color(...REALMS[0].partB) }
    };
    this.particlePoints = new THREE.Points(
      this.pGeo,
      new THREE.ShaderMaterial({
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        uniforms: this.pUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);
  }

  public flyToRealm(idx: number, chime = true): void {
    const next = ((idx % REALMS.length) + REALMS.length) % REALMS.length;
    this.targetProgress = SANCTUARY_T[next];
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0;
    if (chime) this.audio.playChordBurst(next);
  }

  public selectRealm(idx: number, chime = true): void {
    this.flyToRealm(idx, chime);
  }

  public setAwaken(on: boolean): void {
    this.awakenHeld = on;
    if (on) this.audio.playChordBurst(this.activeRealm);
  }

  private bindPointerAndResize(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
      if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.targetOrbitYaw -= dx * 0.0055;
        this.targetOrbitPitch = Math.max(-0.48, Math.min(0.62, this.targetOrbitPitch + dy * 0.0042));
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });

    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });

    window.addEventListener(
      'wheel',
      (e) => {
        // Continuous silky 3D spline flight — zero PowerPoint snapping!
        this.autoFly = false;
        this.targetProgress = Math.max(0.0, Math.min(0.995, this.targetProgress + e.deltaY * 0.00024));
        // Gently recenter free-orbit when flying forward
        this.targetOrbitYaw *= 0.92;
        this.targetOrbitPitch *= 0.92;
      },
      { passive: true }
    );

    // Touch swipe flight support
    let touchY = 0;
    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) touchY = e.touches[0].clientY;
      },
      { passive: true }
    );
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length === 1) {
          const dy = touchY - e.touches[0].clientY;
          touchY = e.touches[0].clientY;
          this.autoFly = false;
          this.targetProgress = Math.max(0.0, Math.min(0.995, this.targetProgress + dy * 0.00085));
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.pUniforms.uPixelRatio.value = dpr;
    });
  }

  private blendRealmColor(
    target: THREE.Color,
    idxA: number,
    idxB: number,
    frac: number,
    prop: 'primary' | 'secondary' | 'skyTop' | 'skyMid' | 'skyLow' | 'partA' | 'partB'
  ): void {
    this.tmpColA.setRGB(...REALMS[idxA][prop]);
    this.tmpColB.setRGB(...REALMS[idxB][prop]);
    target.copy(this.tmpColA).lerp(this.tmpColB, frac);
  }

  private animate = (now: number): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    const t = now * 0.001;

    // Gentle Cinema Auto-Flight drift when enabled & entered
    if (this.hasEntered && this.autoFly && !this.dragging) {
      this.targetProgress += dt * (0.011 + this.awakenVal * 0.022);
      if (this.targetProgress > 0.992) this.targetProgress = 0.02;
    }

    // Silky inertia-damped flight progress
    const dampFlight = 1.0 - Math.exp(-3.2 * dt);
    this.prevProgress = this.progress;
    this.progress += (this.targetProgress - this.progress) * dampFlight;
    const flightSpeed = Math.abs(this.progress - this.prevProgress) / dt;

    const dampFast = 1.0 - Math.exp(-5.0 * dt);
    this.smoothMX += (this.mouseX - this.smoothMX) * dampFast;
    this.smoothMY += (this.mouseY - this.smoothMY) * dampFast;
    this.orbitYawOffset += (this.targetOrbitYaw - this.orbitYawOffset) * dampFast;
    this.orbitPitchOffset += (this.targetOrbitPitch - this.orbitPitchOffset) * dampFast;

    this.awakenVal +=
      ((this.awakenHeld ? 1.0 : 0.0) - this.awakenVal) *
      (1.0 - Math.exp(-(this.awakenHeld ? 4.8 : 2.2) * dt));

    // Continuous realm interpolation (0.0 -> 4.0)
    const realmFloat = Math.max(0, Math.min(4, this.progress * 4.0));
    const idxA = Math.floor(realmFloat);
    const idxB = Math.min(4, idxA + 1);
    const frac = realmFloat - idxA;
    const nearest = Math.round(realmFloat);
    if (nearest !== this.activeRealm) {
      this.activeRealm = nearest;
      this.onRealmChanged(nearest);
      if (this.hasEntered) this.audio.playChordBurst(nearest);
    }

    // Compute smooth proximity to nearest sanctuary for editorial typography fade
    const distToNode = Math.abs(this.progress - SANCTUARY_T[nearest]);
    const realmProximity = Math.max(0, Math.min(1, 1.0 - distToNode * 7.2));

    // Step Rust/WASM physics (Antikythera gears + 3,200 curl-noise particles + 4 Verlet silk banners)
    const r0 = performance.now();
    this.rust.exports.step(
      dt,
      this.activeRealm,
      this.smoothMX,
      this.smoothMY,
      0,
      0,
      0.35,
      14,
      this.awakenHeld ? 1 : 0,
      1.35 + flightSpeed * 6.0,
      0.75,
      0
    );
    const rMs = performance.now() - r0;

    const gears = this.rust.getGearAngles();
    this.pPosArr.set(this.rust.getParticlePositions());
    this.pGeo.attributes.position.needsUpdate = true;

    this.clothPosArr.set(this.rust.getClothPositions());
    this.clothNormArr.set(this.rust.getClothNormals());
    this.clothGeo.attributes.position.needsUpdate = true;
    this.clothGeo.attributes.normal.needsUpdate = true;

    // Update continuous world colors, fog, bloom & filmic post-FX
    this.U.uTime.value = t;
    this.U.uAwaken.value = this.awakenVal;
    this.blendRealmColor(this.U.uPrimary.value, idxA, idxB, frac, 'primary');
    this.blendRealmColor(this.U.uSecondary.value, idxA, idxB, frac, 'secondary');
    this.blendRealmColor(this.U.uSkyTop.value, idxA, idxB, frac, 'skyTop');
    this.blendRealmColor(this.U.uSkyMid.value, idxA, idxB, frac, 'skyMid');
    this.blendRealmColor(this.U.uSkyLow.value, idxA, idxB, frac, 'skyLow');
    this.U.uFogColor.value.copy(this.U.uSkyMid.value).multiplyScalar(0.55);
    this.blendRealmColor(this.pUniforms.uColorA.value, idxA, idxB, frac, 'partA');
    this.blendRealmColor(this.pUniforms.uColorB.value, idxA, idxB, frac, 'partB');

    for (let i = 0; i < this.monolithMouseUniforms.length; i++) {
      this.monolithMouseUniforms[i].value.set(this.smoothMX, this.smoothMY);
    }

    this.filmicPass.uniforms.uTime.value = t;
    this.filmicPass.uniforms.uAwaken.value = this.awakenVal;
    this.filmicPass.uniforms.uSpeed.value = flightSpeed;
    this.bloomPass.strength = 0.48 + this.awakenVal * 0.62;

    // Dynamic Cinema FOV Dolly-Zoom on Awaken!
    const desiredFov = 50 + this.awakenVal * 14 + Math.min(6, flightSpeed * 45);
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov += (desiredFov - this.camera.fov) * dampFast;
      this.camera.updateProjectionMatrix();
    }

    // Animate Sanctuary I Solar Corona & Rings
    this.solarGroup.position.y = 6.2 + Math.sin(t * 1.1) * 0.32;
    this.solarRings.forEach((r, k) => {
      r.rotation.y = t * (0.32 + k * 0.14) * (k % 2 === 0 ? 1 : -1);
      r.rotation.x = Math.sin(t * 0.5 + k) * 0.65;
    });

    // Animate Sanctuary II Poseidon Trident Rings
    this.tridentRings.forEach((r, k) => {
      r.rotation.z = t * (0.28 + k * 0.1) * (k % 2 === 0 ? 1 : -1);
    });

    // Animate Sanctuary III Colossal Rust Antikythera Mechanism
    this.antikytheraGroup.rotation.y = Math.sin(t * 0.25) * 0.18;
    for (let g = 0; g < this.gearMeshes.length; g++) {
      this.gearMeshes[g].rotation.y = gears[g];
    }
    this.armRings[0].rotation.x = gears[6];
    this.armRings[0].rotation.y = gears[7];
    this.armRings[1].rotation.z = -gears[6] * 1.25;
    this.armRings[2].rotation.y = gears[7] * 0.9;
    this.armRings[3].rotation.x = -gears[7] * 0.65;

    // Animate Sanctuary IV Olympian Clouds & Colossal Beating Marble Wings
    for (let i = 0; i < this.cloudSprites.length; i++) {
      const c = this.cloudSprites[i];
      c.mesh.position.x = c.baseX + Math.sin(t * 0.18 * c.speed + c.phase) * 3.8;
    }
    if (this.wingPair.length === 2) {
      const flap = Math.sin(t * 1.45 + this.awakenVal * 3.2) * (0.14 + this.awakenVal * 0.18);
      this.wingPair[0].rotation.y = -0.32 + flap;
      this.wingPair[1].rotation.y = 0.32 - flap;
    }

    // Animate Sanctuary V Elysium Styx Lanterns & Hipparchan Rings
    for (let i = 0; i < this.styxLanterns.length; i++) {
      const l = this.styxLanterns[i];
      l.mesh.position.y = l.baseY + Math.sin(t * 1.3 + l.phase) * 0.42;
      l.mesh.rotation.y = t * 0.9 + l.phase;
    }
    this.elysiumRings.forEach((r, k) => {
      r.rotation.y = t * (0.18 + k * 0.08) * (k % 2 === 0 ? 1 : -1);
      r.rotation.x = t * 0.11 + k * 0.7;
    });

    // Animate Floating Golden Shards
    for (let i = 0; i < this.floatingShards.length; i++) {
      const s = this.floatingShards[i];
      s.mesh.position.y = s.base.y + Math.sin(t * s.speed + s.phase) * 0.55;
      s.mesh.rotation.x = t * 0.7 + s.phase;
      s.mesh.rotation.y = t * 1.05;
    }

    // Compute 3D Spline Camera Position + Free-Orbit Offset + Subtle Banking
    this.flightCurve.getPointAt(this.progress, this.tmpVecA);
    this.lookCurve.getPointAt(this.progress, this.tmpVecB);

    // Apply free 360° drag-orbit around the look target
    const offset = this.tmpVecA.clone().sub(this.tmpVecB);
    const radius = offset.length();
    const baseYaw = Math.atan2(offset.x, offset.z);
    const basePitch = Math.asin(Math.max(-0.95, Math.min(0.95, offset.y / Math.max(0.1, radius))));
    const finalYaw = baseYaw + this.orbitYawOffset + this.smoothMX * 0.14;
    const finalPitch = Math.max(-0.45, Math.min(0.75, basePitch + this.orbitPitchOffset - this.smoothMY * 0.08));

    const desiredPos = new THREE.Vector3(
      this.tmpVecB.x + radius * Math.cos(finalPitch) * Math.sin(finalYaw),
      Math.max(1.2, this.tmpVecB.y + radius * Math.sin(finalPitch) + Math.sin(t * 0.7) * 0.14),
      this.tmpVecB.z + radius * Math.cos(finalPitch) * Math.cos(finalYaw)
    );

    this.camPos.lerp(desiredPos, 1.0 - Math.exp(-4.5 * dt));
    this.camTarget.lerp(this.tmpVecB, 1.0 - Math.exp(-5.0 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    // Subtle cinema flight banking
    this.camera.rotation.z += -this.smoothMX * 0.032;

    // Keep Sky Dome & 3,200 Rust Curl-Noise Particles centered smoothly around the camera!
    this.skyDome.position.copy(this.camPos);
    this.particlePoints.position.set(this.camPos.x, this.camPos.y - 4.0, this.camPos.z - 12.0);

    this.audio.update(this.activeRealm, this.awakenVal, this.rust.exports.gear_tooth_ticks());

    this.frameCounter++;
    this.fpsAccum += dt;
    this.rustMsAccum += rMs;
    if (this.fpsAccum >= 0.25) {
      this.onTelemetry({
        rustMs: this.rustMsAccum / this.frameCounter,
        fps: Math.round(this.frameCounter / this.fpsAccum),
        siderealRad: gears[2] % 6.283,
        anomalyRad: gears[3] % 6.283,
        sarosRad: gears[5] % 6.283,
        progress: this.progress,
        realmProximity
      });
      this.frameCounter = 0;
      this.fpsAccum = 0;
      this.rustMsAccum = 0;
    }

    this.composer.render();
  };
}
