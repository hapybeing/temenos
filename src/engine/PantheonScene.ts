import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { REALMS } from '../data/realms';
import { RustKernel } from './wasmBridge';
import { GreekAudioEngine } from './GreekAudio';
import {
  buildCircularEntablature,
  buildCliffIsland,
  buildPedimentedPortico,
  buildStatuePedestal,
  createTemenosMaterials,
  loadAegeanEnvironment,
  TemenosMaterials
} from './materials';
import {
  CLOUD_FRAG,
  CLOUD_VERT,
  FILMIC_POST_SHADER,
  FLAME_FRAG,
  FLAME_VERT,
  GOD_RAY_FRAG,
  GOD_RAY_VERT,
  MAGMA_RIFT_FRAG,
  MAGMA_RIFT_VERT,
  PARTICLE_FRAG,
  PARTICLE_VERT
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
const SANCTUARY_CENTERS = [
  new THREE.Vector3(0, 4.2, 0),
  new THREE.Vector3(0, 0.8, -62),
  new THREE.Vector3(0, 2.4, -124),
  new THREE.Vector3(0, 13.5, -186),
  new THREE.Vector3(0, 9.5, -248)
];

const MOODS = [
  { sunElev: 11.0, sunAzim: 158, fog: 0x3a2622, fogDens: 0.0072, key: 0xffc684, keyInt: 3.6, hemiSky: 0x89a8d8, hemiGnd: 0x4b3522 },
  { sunElev: 7.0,  sunAzim: 172, fog: 0x122634, fogDens: 0.0085, key: 0x9ce2e8, keyInt: 3.1, hemiSky: 0x4da0b8, hemiGnd: 0x10222a },
  { sunElev: 2.5,  sunAzim: 195, fog: 0x261210, fogDens: 0.0095, key: 0xff8a48, keyInt: 3.4, hemiSky: 0x5c3630, hemiGnd: 0x3a1408 },
  { sunElev: 13.0, sunAzim: 145, fog: 0x3b2640, fogDens: 0.0068, key: 0xffd2b8, keyInt: 3.7, hemiSky: 0xd0a2d8, hemiGnd: 0x54384a },
  { sunElev: 0.8,  sunAzim: 210, fog: 0x0d1022, fogDens: 0.0078, key: 0xb4c4ff, keyInt: 2.6, hemiSky: 0x4e5ea0, hemiGnd: 0x1a182c }
];

export class PantheonScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private filmicPass: ShaderPass;
  private rust: RustKernel;
  private audio: GreekAudioEngine;
  private mats!: TemenosMaterials;

  private sky!: Sky;
  private water!: Water;
  private sunDir = new THREE.Vector3();
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private statueRimLight!: THREE.PointLight;
  private fog!: THREE.FogExp2;
  private brazierLights: { light: THREE.PointLight; baseInt: number; phase: number }[] = [];

  private U = {
    uTime: { value: 0 },
    uAwaken: { value: 0 }
  };

  private flightCurve!: THREE.CatmullRomCurve3;
  private lookCurve!: THREE.CatmullRomCurve3;
  private particlePoints!: THREE.Points;

  private antikytheraGroup = new THREE.Group();
  private gearMeshes: THREE.Mesh[] = [];
  private wingPair: THREE.Mesh[] = [];
  private cloudSprites: { mesh: THREE.Mesh; baseX: number; speed: number; phase: number }[] = [];
  private flameMeshes: THREE.Mesh[] = [];
  private elysiumMeridian!: THREE.Group;

  private clothGeo!: THREE.BufferGeometry;
  private clothPosArr!: Float32Array;
  private clothNormArr!: Float32Array;

  private pPosArr!: Float32Array;
  private pGeo!: THREE.BufferGeometry;
  private pUniforms!: {
    uPixelRatio: { value: number };
    uAwaken: { value: number };
    uTime: { value: number };
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
  };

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

  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private orbitYawOffset = 0;
  private orbitPitchOffset = 0;
  private targetOrbitYaw = 0;
  private targetOrbitPitch = 0;

  private camPos = new THREE.Vector3(0, 7.2, 22);
  private camTarget = new THREE.Vector3(0, 6.8, 0);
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

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(MOODS[0].fog, MOODS[0].fogDens);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.25, 950);

    const rt = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
      type: THREE.HalfFloatType,
      samples: 4
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.26, 0.62, 1.12);
    this.composer.addPass(this.bloomPass);

    this.filmicPass = new ShaderPass(FILMIC_POST_SHADER);
    this.composer.addPass(this.filmicPass);
    this.composer.addPass(new OutputPass());

    loadAegeanEnvironment(this.renderer, this.scene);
    this.mats = createTemenosMaterials(this.renderer);

    this.buildCurves();
    this.buildAtmosphereAndLights();
    this.buildWorld();
    this.bindPointerAndResize(canvas);

    const params = new URLSearchParams(window.location.search);
    const qRealm = params.get('realm');
    if (qRealm !== null) {
      const idx = Math.max(0, Math.min(4, parseInt(qRealm, 10) || 0));
      this.progress = SANCTUARY_T[idx];
      this.targetProgress = SANCTUARY_T[idx];
      this.prevProgress = SANCTUARY_T[idx];
      this.autoFly = false;
      this.hasEntered = true;
    }

    this.animate(performance.now());
  }

  private buildCurves(): void {
    this.flightCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.0, 26),
      new THREE.Vector3(4.2, 6.4, 14.5),
      new THREE.Vector3(-12.0, 5.2, -16),
      new THREE.Vector3(8.5, 3.2, -44),
      new THREE.Vector3(3.6, 3.0, -50),
      new THREE.Vector3(-11.5, 4.8, -86),
      new THREE.Vector3(4.5, 5.4, -109),
      new THREE.Vector3(-10.5, 9.5, -148),
      new THREE.Vector3(2.8, 16.0, -172),
      new THREE.Vector3(-9.5, 13.8, -212),
      new THREE.Vector3(1.8, 12.2, -234)
    ]);

    this.lookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.6, 0),
      new THREE.Vector3(0, 7.8, 0),
      new THREE.Vector3(0, 4.0, -45),
      new THREE.Vector3(0, 4.2, -62),
      new THREE.Vector3(0, 4.8, -62),
      new THREE.Vector3(0, 4.8, -116),
      new THREE.Vector3(0, 6.2, -124),
      new THREE.Vector3(0, 14.5, -180),
      new THREE.Vector3(0, 17.2, -186),
      new THREE.Vector3(0, 12.2, -242),
      new THREE.Vector3(0, 12.6, -248)
    ]);
  }

  private buildAtmosphereAndLights(): void {
    this.sky = new Sky();
    this.sky.scale.setScalar(900);
    const skyU = this.sky.material.uniforms;
    skyU['turbidity'].value = 8.5;
    skyU['rayleigh'].value = 2.6;
    skyU['mieCoefficient'].value = 0.005;
    skyU['mieDirectionalG'].value = 0.84;
    this.scene.add(this.sky);

    this.water = new Water(new THREE.PlaneGeometry(900, 900), {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: this.mats.waterNormals,
      sunDirection: new THREE.Vector3(0.4, 0.25, -0.8),
      sunColor: 0xffcc88,
      waterColor: 0x062030,
      distortionScale: 2.6,
      fog: true
    });
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(0, 0.0, -120);
    this.scene.add(this.water);

    this.keyLight = new THREE.DirectionalLight(MOODS[0].key, MOODS[0].keyInt);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 110;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.035;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGnd, 0.48);
    this.scene.add(this.hemiLight);

    this.statueRimLight = new THREE.PointLight(0xffb868, 28, 30, 1.6);
    this.scene.add(this.statueRimLight);
  }

  private buildWorld(): void {
    const colGeo = this.rust.buildGeometry(0);
    const stylobateGeo = this.rust.buildGeometry(1);
    const tripodGeo = this.rust.buildGeometry(3);
    const amphoraGeo = this.rust.buildGeometry(4);
    const wingGeo = this.rust.buildGeometry(5);

    const gltfLoader = new GLTFLoader();

    const placeMuseumStatue = (
      url: string,
      parent: THREE.Object3D,
      pos: THREE.Vector3,
      heightMeters: number,
      rotY: number,
      material: THREE.Material
    ): void => {
      gltfLoader.load(url, (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.material = material;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        root.position.copy(pos);
        root.scale.setScalar(heightMeters);
        root.rotation.y = rotY;
        parent.add(root);
      });
    };

    const addBrazier = (parent: THREE.Object3D, pos: THREE.Vector3, scale = 1.0, addLight = false): void => {
      const g = new THREE.Group();
      g.position.copy(pos);
      g.scale.setScalar(scale);

      const tripod = new THREE.Mesh(tripodGeo, this.mats.bronze);
      tripod.castShadow = true;
      tripod.receiveShadow = true;
      g.add(tripod);

      const seed = pos.x * 1.7 + pos.z * 0.9;
      const flameMat = new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        uniforms: { uTime: this.U.uTime, uSeed: { value: seed }, uAwaken: this.U.uAwaken },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const fGeo = new THREE.PlaneGeometry(0.95, 1.45, 6, 12);
      const f1 = new THREE.Mesh(fGeo, flameMat);
      f1.position.y = 2.18;
      const f2 = f1.clone();
      f2.rotation.y = Math.PI * 0.5;
      g.add(f1, f2);
      this.flameMeshes.push(f1, f2);

      if (addLight) {
        const pt = new THREE.PointLight(0xff8a36, 16, 22, 1.7);
        pt.position.set(0, 2.5, 0);
        g.add(pt);
        this.brazierLights.push({ light: pt, baseInt: 16, phase: seed });
      }
      parent.add(g);
    };

    const addSunShafts = (center: THREE.Vector3, colorHex: string, count = 2): void => {
      const rayGeo = new THREE.CylinderGeometry(1.2, 4.2, 32, 20, 1, true);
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
        const m = new THREE.Mesh(rayGeo, rayMat);
        m.position.set(center.x + (i - 0.5) * 6.5, center.y + 14.5, center.z - 2.0);
        m.rotation.z = -0.22;
        m.rotation.x = 0.1;
        this.scene.add(m);
      }
    };

    // SANCTUARY I — APOLLO & THE THOLOS OF DELPHI
    const s1 = new THREE.Group();
    const cliff1 = buildCliffIsland(15.5, 24.0, 7.2, 1.1, this.mats.basalt);
    cliff1.position.y = 0.6;
    s1.add(cliff1);

    const stylobate1 = new THREE.Mesh(stylobateGeo, this.mats.stone);
    stylobate1.position.y = 4.2;
    stylobate1.scale.set(1.55, 1.25, 1.55);
    stylobate1.castShadow = true;
    stylobate1.receiveShadow = true;
    s1.add(stylobate1);

    const colScale1 = 1.28;
    const colBaseY1 = 4.95;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      if (Math.cos(a) > 0.86) continue;
      const col = new THREE.Mesh(colGeo, this.mats.marble);
      col.position.set(Math.sin(a) * 10.2, colBaseY1, Math.cos(a) * 10.2);
      col.scale.setScalar(colScale1);
      col.castShadow = true;
      col.receiveShadow = true;
      s1.add(col);
    }

    const entab1 = buildCircularEntablature(10.2, this.mats.marble, this.mats.stone, this.mats.bronze);
    entab1.position.y = colBaseY1 + 5.48 * colScale1;
    s1.add(entab1);

    const clothPosLen = this.rust.exports.cloth_pos_len();
    this.clothPosArr = new Float32Array(clothPosLen);
    this.clothNormArr = new Float32Array(clothPosLen);
    this.clothGeo = new THREE.BufferGeometry();
    this.clothGeo.setAttribute('position', new THREE.BufferAttribute(this.clothPosArr, 3));
    this.clothGeo.setAttribute('normal', new THREE.BufferAttribute(this.clothNormArr, 3));
    this.clothGeo.setAttribute('uv', new THREE.BufferAttribute(this.rust.getClothUvs(), 2));
    this.clothGeo.setIndex(new THREE.BufferAttribute(this.rust.getClothIndices(), 1));
    const clothMesh = new THREE.Mesh(this.clothGeo, this.mats.silk);
    clothMesh.scale.set(1.52, 1.38, 1.52);
    clothMesh.position.y = 4.5;
    clothMesh.castShadow = true;
    s1.add(clothMesh);

    const ped1 = buildStatuePedestal(2.6, 1.6, this.mats.marble, this.mats.stone, this.mats.bronze);
    ped1.position.set(0, 4.95, -0.5);
    s1.add(ped1);
    placeMuseumStatue('./assets/models/apollo.glb', s1, new THREE.Vector3(0, 6.55, -0.5), 5.3, 0.0, this.mats.statueMarble);

    addBrazier(s1, new THREE.Vector3(-4.2, 4.95, 4.6), 0.92, true);
    addBrazier(s1, new THREE.Vector3(4.2, 4.95, 4.6), 0.92, true);
    [-6.2, 6.2].forEach((x) => {
      const amp = new THREE.Mesh(amphoraGeo, this.mats.bronze);
      amp.position.set(x, 4.95, 2.2);
      amp.scale.setScalar(1.15);
      amp.castShadow = true;
      s1.add(amp);
    });
    this.scene.add(s1);
    addSunShafts(new THREE.Vector3(0, 4.5, 0), '#f6b951', 2);

    // SANCTUARY II — POSEIDON & THE SUNKEN TEMPLE OF SOUNION
    const s2 = new THREE.Group();
    s2.position.set(0, 0, -62);

    const terrace2 = new THREE.Mesh(new THREE.BoxGeometry(22, 1.4, 18), this.mats.stone);
    terrace2.position.set(0, -0.42, -2);
    terrace2.receiveShadow = true;
    s2.add(terrace2);

    [-16, 16].forEach((rx, k) => {
      const rock = buildCliffIsland(4.5, 9.5, 5.2, 3.2 + k * 2.1, this.mats.basalt);
      rock.position.set(rx, -0.6, k === 0 ? 4 : -6);
      s2.add(rock);
    });

    const colScale2 = 1.32;
    for (let i = 0; i < 6; i++) {
      const x = -8.2 + i * 3.28;
      const col = new THREE.Mesh(colGeo, this.mats.marble);
      col.position.set(x, 0.25, -7.2);
      col.scale.setScalar(colScale2);
      col.castShadow = true;
      col.receiveShadow = true;
      s2.add(col);
    }
    const portico2 = buildPedimentedPortico(19.2, 2.6, this.mats.marble, this.mats.stone, this.mats.bronze);
    portico2.position.set(0, 0.25 + 5.48 * colScale2, -7.2);
    s2.add(portico2);

    [
      { x: -7.5, z: 5.5, ry: 0.6 },
      { x: 8.2, z: 3.8, ry: -0.9 }
    ].forEach((d) => {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 2.6, 20), this.mats.stone);
      drum.position.set(d.x, 0.35, d.z);
      drum.rotation.set(Math.PI * 0.46, d.ry, 0.15);
      drum.castShadow = true;
      drum.receiveShadow = true;
      s2.add(drum);
    });

    const ped2 = buildStatuePedestal(3.0, 1.5, this.mats.stone, this.mats.basalt, this.mats.bronze);
    ped2.position.set(0, 0.25, 0.5);
    s2.add(ped2);
    placeMuseumStatue('./assets/models/poseidon.glb', s2, new THREE.Vector3(0, 1.75, 0.5), 6.0, 0.18, this.mats.bronze);

    addBrazier(s2, new THREE.Vector3(-5.2, 0.28, 3.8), 0.95, true);
    addBrazier(s2, new THREE.Vector3(5.2, 0.28, 3.8), 0.95, false);
    this.scene.add(s2);
    addSunShafts(new THREE.Vector3(0, 1.0, -62), '#68e8e0', 2);

    // SANCTUARY III — HEPHAESTUS & THE ANTIKYTHERA CALDERA FORGE
    const s3 = new THREE.Group();
    s3.position.set(0, 0, -124);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      if (Math.cos(a) > 0.7) continue;
      const crag = buildCliffIsland(5.5, 11.0, 11.5 + (i % 2) * 3.5, 7.0 + i * 1.9, this.mats.basalt);
      crag.position.set(Math.sin(a) * 18.5, 3.2, Math.cos(a) * 18.5);
      s3.add(crag);
    }

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(15.5, 2.2, 17.0), this.mats.basalt);
    bridge.position.set(0, 1.3, 0);
    bridge.receiveShadow = true;
    bridge.castShadow = true;
    s3.add(bridge);

    const magma = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34, 36, 36),
      new THREE.ShaderMaterial({
        vertexShader: MAGMA_RIFT_VERT,
        fragmentShader: MAGMA_RIFT_FRAG,
        uniforms: this.U,
        transparent: true,
        depthWrite: false
      })
    );
    magma.rotation.x = -Math.PI / 2;
    magma.position.set(0, 0.35, 0);
    s3.add(magma);

    const magmaLight = new THREE.PointLight(0xff5a18, 42, 36, 1.5);
    magmaLight.position.set(0, 3.5, 0);
    s3.add(magmaLight);
    this.brazierLights.push({ light: magmaLight, baseInt: 42, phase: 2.3 });

    const cradleBase = buildStatuePedestal(4.2, 1.8, this.mats.basalt, this.mats.stone, this.mats.bronze);
    cradleBase.position.set(-2.2, 2.4, -2.5);
    s3.add(cradleBase);

    [-2.4, 2.4].forEach((ox) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.2, 0.55), this.mats.bronze);
      pier.position.set(-2.2 + ox, 6.2, -2.5);
      pier.castShadow = true;
      s3.add(pier);
    });
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 5.4, 16), this.mats.bronze);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(-2.2, 7.2, -2.5);
    s3.add(axle);

    this.antikytheraGroup.position.set(-2.2, 7.2, -2.5);
    const gearOffsets: [number, number, number][] = [
      [0, 0, 0],
      [2.15, 0.65, 0.42],
      [0, 0, -0.52],
      [-1.75, 1.1, 0.58],
      [1.1, -1.35, 0.48],
      [-1.25, -1.2, -0.45]
    ];
    this.gearMeshes = [7, 8, 9, 10, 11, 12].map((id, idx) => {
      const m = new THREE.Mesh(this.rust.buildGeometry(id), this.mats.bronze);
      m.position.set(...gearOffsets[idx]);
      m.scale.setScalar(1.75);
      m.rotation.x = Math.PI / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      this.antikytheraGroup.add(m);
      return m;
    });
    s3.add(this.antikytheraGroup);

    const ped3 = buildStatuePedestal(2.5, 1.5, this.mats.basalt, this.mats.stone, this.mats.bronze);
    ped3.position.set(4.5, 2.4, 1.2);
    s3.add(ped3);
    placeMuseumStatue('./assets/models/heracles.glb', s3, new THREE.Vector3(4.5, 3.9, 1.2), 5.4, -0.35, this.mats.bronze);

    addBrazier(s3, new THREE.Vector3(-5.8, 2.4, 5.2), 1.0, true);
    addBrazier(s3, new THREE.Vector3(5.8, 2.4, 5.2), 1.0, false);
    this.scene.add(s3);

    // SANCTUARY IV — APHRODITE, NIKE & THE PROPYLAEA OF OLYMPUS
    const s4 = new THREE.Group();
    s4.position.set(0, 0, -186);

    const cliff4 = buildCliffIsland(13.5, 24.0, 16.5, 11.4, this.mats.stone);
    cliff4.position.y = 5.25;
    s4.add(cliff4);

    const cloudGeo = new THREE.PlaneGeometry(20, 12);
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        uniforms: {
          uTime: this.U.uTime,
          uAwaken: this.U.uAwaken,
          uColorA: { value: new THREE.Color(i % 2 === 0 ? '#ffcca4' : '#e6a8f5') },
          uColorB: { value: new THREE.Color('#3f234c') },
          uSeed: { value: i * 1.91 }
        },
        transparent: true,
        depthWrite: false
      });
      const m = new THREE.Mesh(cloudGeo, mat);
      const ang = (i / 42) * Math.PI * 2;
      const rad = 16 + (i % 4) * 9.5;
      const bx = Math.cos(ang) * rad;
      m.position.set(bx, 7.0 + (i % 5) * 1.9, Math.sin(ang) * rad);
      const sc = 0.8 + (i % 3) * 0.45;
      m.scale.set(sc, sc * 0.72, 1);
      s4.add(m);
      this.cloudSprites.push({ mesh: m, baseX: bx, speed: 0.35 + (i % 4) * 0.18, phase: i * 0.7 });
    }

    const colScale4 = 1.28;
    [-6.6, -2.2, 2.2, 6.6].forEach((x) => {
      const col = new THREE.Mesh(colGeo, this.mats.marble);
      col.position.set(x, 13.5, -6.4);
      col.scale.setScalar(colScale4);
      col.castShadow = true;
      col.receiveShadow = true;
      s4.add(col);
    });
    const portico4 = buildPedimentedPortico(15.6, 2.5, this.mats.marble, this.mats.stone, this.mats.bronze);
    portico4.position.set(0, 13.5 + 5.48 * colScale4, -6.4);
    s4.add(portico4);

    const prow = buildStatuePedestal(2.8, 1.7, this.mats.marble, this.mats.stone, this.mats.bronze);
    prow.position.set(0, 13.5, 0.4);
    s4.add(prow);
    placeMuseumStatue('./assets/models/aphrodite.glb', s4, new THREE.Vector3(0, 15.2, 0.4), 5.4, 0.08, this.mats.statueMarble);

    const wingR = new THREE.Mesh(wingGeo, this.mats.statueMarble);
    const wingL = new THREE.Mesh(wingGeo, this.mats.statueMarble);
    wingR.scale.setScalar(1.85);
    wingL.scale.set(-1.85, 1.85, 1.85);
    wingR.position.set(1.25, 17.6, -0.6);
    wingL.position.set(-1.25, 17.6, -0.6);
    wingR.castShadow = true;
    wingL.castShadow = true;
    s4.add(wingR, wingL);
    this.wingPair = [wingR, wingL];

    addBrazier(s4, new THREE.Vector3(-4.4, 13.5, 3.8), 0.9, true);
    addBrazier(s4, new THREE.Vector3(4.4, 13.5, 3.8), 0.9, false);
    this.scene.add(s4);
    addSunShafts(new THREE.Vector3(0, 14.0, -186), '#f8c8e8', 2);

    // SANCTUARY V — PERSEPHONE & THE ASTRAL AMPHITHEATER OF ELYSIUM
    const s5 = new THREE.Group();
    s5.position.set(0, 0, -248);

    const cliff5 = buildCliffIsland(14.5, 22.0, 12.5, 19.2, this.mats.basalt);
    cliff5.position.y = 3.25;
    s5.add(cliff5);

    const stylo5 = new THREE.Mesh(stylobateGeo, this.mats.basalt);
    stylo5.position.y = 9.5;
    stylo5.scale.set(1.5, 1.15, 1.5);
    stylo5.receiveShadow = true;
    s5.add(stylo5);

    const colScale5 = 1.24;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      if (Math.cos(a) > 0.78) continue;
      const col = new THREE.Mesh(colGeo, this.mats.marble);
      col.position.set(Math.sin(a) * 9.8, 10.2, Math.cos(a) * 9.8);
      col.scale.setScalar(colScale5);
      col.castShadow = true;
      col.receiveShadow = true;
      s5.add(col);
    }
    const entab5 = buildCircularEntablature(9.8, this.mats.marble, this.mats.basalt, this.mats.bronze);
    entab5.position.y = 10.2 + 5.48 * colScale5;
    s5.add(entab5);

    this.elysiumMeridian = new THREE.Group();
    this.elysiumMeridian.position.set(0, 10.2 + 5.48 * colScale5 + 1.4, 0);
    for (let k = 0; k < 4; k++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.08, 10, 64, Math.PI), this.mats.bronze);
      arch.rotation.y = (k / 4) * Math.PI;
      this.elysiumMeridian.add(arch);
    }
    s5.add(this.elysiumMeridian);

    const ped5 = buildStatuePedestal(2.5, 1.6, this.mats.marble, this.mats.basalt, this.mats.bronze);
    ped5.position.set(0, 10.2, -0.4);
    s5.add(ped5);
    placeMuseumStatue('./assets/models/persephone.glb', s5, new THREE.Vector3(0, 11.8, -0.4), 5.1, 0.0, this.mats.statueMarble);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.78;
      addBrazier(s5, new THREE.Vector3(Math.sin(a) * 6.4, 10.2, Math.cos(a) * 6.4), 0.88, i < 2);
    }
    this.scene.add(s5);

    // 3,200 RUST CURL-NOISE ATMOSPHERIC DUST MOTES & EMBER PARTICLES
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
        this.targetOrbitYaw -= dx * 0.0052;
        this.targetOrbitPitch = Math.max(-0.35, Math.min(0.55, this.targetOrbitPitch + dy * 0.0038));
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
        this.autoFly = false;
        this.targetProgress = Math.max(0.0, Math.min(0.995, this.targetProgress + e.deltaY * 0.00022));
        this.targetOrbitYaw *= 0.92;
        this.targetOrbitPitch *= 0.92;
      },
      { passive: true }
    );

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
          this.targetProgress = Math.max(0.0, Math.min(0.995, this.targetProgress + dy * 0.0008));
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

  private animate = (now: number): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    const t = now * 0.001;

    if (this.hasEntered && this.autoFly && !this.dragging) {
      this.targetProgress += dt * (0.009 + this.awakenVal * 0.018);
      if (this.targetProgress > 0.992) this.targetProgress = 0.02;
    }

    const dampFlight = 1.0 - Math.exp(-3.0 * dt);
    this.prevProgress = this.progress;
    this.progress += (this.targetProgress - this.progress) * dampFlight;
    const flightSpeed = Math.abs(this.progress - this.prevProgress) / dt;

    const dampFast = 1.0 - Math.exp(-4.8 * dt);
    this.smoothMX += (this.mouseX - this.smoothMX) * dampFast;
    this.smoothMY += (this.mouseY - this.smoothMY) * dampFast;
    this.orbitYawOffset += (this.targetOrbitYaw - this.orbitYawOffset) * dampFast;
    this.orbitPitchOffset += (this.targetOrbitPitch - this.orbitPitchOffset) * dampFast;

    this.awakenVal +=
      ((this.awakenHeld ? 1.0 : 0.0) - this.awakenVal) *
      (1.0 - Math.exp(-(this.awakenHeld ? 4.5 : 2.2) * dt));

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

    const distToNode = Math.abs(this.progress - SANCTUARY_T[nearest]);
    const realmProximity = Math.max(0, Math.min(1, 1.0 - distToNode * 7.0));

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
      1.25 + flightSpeed * 5.0,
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

    const mA = MOODS[idxA];
    const mB = MOODS[idxB];
    const sunElev = mA.sunElev + (mB.sunElev - mA.sunElev) * frac;
    const sunAzim = mA.sunAzim + (mB.sunAzim - mA.sunAzim) * frac;
    const phi = THREE.MathUtils.degToRad(90 - sunElev);
    const theta = THREE.MathUtils.degToRad(sunAzim);
    this.sunDir.setFromSphericalCoords(1, phi, theta);

    this.sky.material.uniforms['sunPosition'].value.copy(this.sunDir);
    this.water.material.uniforms['time'].value += dt * 0.55;
    this.water.material.uniforms['sunDirection'].value.copy(this.sunDir).normalize();

    this.tmpColA.setHex(mA.fog);
    this.tmpColB.setHex(mB.fog);
    this.fog.color.copy(this.tmpColA).lerp(this.tmpColB, frac);
    this.fog.density = mA.fogDens + (mB.fogDens - mA.fogDens) * frac;

    this.tmpColA.setHex(mA.key);
    this.tmpColB.setHex(mB.key);
    this.keyLight.color.copy(this.tmpColA).lerp(this.tmpColB, frac);
    this.keyLight.intensity = mA.keyInt + (mB.keyInt - mA.keyInt) * frac + this.awakenVal * 1.1;

    this.tmpColA.setHex(mA.hemiSky);
    this.tmpColB.setHex(mB.hemiSky);
    this.hemiLight.color.copy(this.tmpColA).lerp(this.tmpColB, frac);
    this.tmpColA.setHex(mA.hemiGnd);
    this.tmpColB.setHex(mB.hemiGnd);
    this.hemiLight.groundColor.copy(this.tmpColA).lerp(this.tmpColB, frac);

    const focusCenter = this.tmpVecA.copy(SANCTUARY_CENTERS[idxA]).lerp(SANCTUARY_CENTERS[idxB], frac);
    this.keyLight.target.position.copy(focusCenter);
    this.keyLight.position.copy(focusCenter).addScaledVector(this.sunDir, 44);
    this.statueRimLight.position.set(focusCenter.x - 3.5, focusCenter.y + 5.5, focusCenter.z - 4.2);

    for (let i = 0; i < this.brazierLights.length; i++) {
      const b = this.brazierLights[i];
      const flick = 0.86 + 0.14 * Math.sin(t * 7.2 + b.phase) * Math.cos(t * 11.4 + b.phase);
      b.light.intensity = b.baseInt * flick * (1.0 + this.awakenVal * 0.8);
    }

    this.U.uTime.value = t;
    this.U.uAwaken.value = this.awakenVal;
    this.tmpColA.setRGB(...REALMS[idxA].partA);
    this.tmpColB.setRGB(...REALMS[idxB].partA);
    this.pUniforms.uColorA.value.copy(this.tmpColA).lerp(this.tmpColB, frac);
    this.tmpColA.setRGB(...REALMS[idxA].partB);
    this.tmpColB.setRGB(...REALMS[idxB].partB);
    this.pUniforms.uColorB.value.copy(this.tmpColA).lerp(this.tmpColB, frac);

    this.filmicPass.uniforms.uTime.value = t;
    this.filmicPass.uniforms.uAwaken.value = this.awakenVal;
    this.filmicPass.uniforms.uSpeed.value = flightSpeed;
    this.bloomPass.strength = 0.26 + this.awakenVal * 0.42;

    const desiredFov = 38 + this.awakenVal * 10 + Math.min(4, flightSpeed * 32);
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov += (desiredFov - this.camera.fov) * dampFast;
      this.camera.updateProjectionMatrix();
    }

    for (let g = 0; g < this.gearMeshes.length; g++) {
      this.gearMeshes[g].rotation.y = gears[g];
    }
    if (this.wingPair.length === 2) {
      const flap = Math.sin(t * 1.2 + this.awakenVal * 2.8) * (0.08 + this.awakenVal * 0.14);
      this.wingPair[0].rotation.y = -0.28 + flap;
      this.wingPair[1].rotation.y = 0.28 - flap;
    }
    if (this.elysiumMeridian) {
      this.elysiumMeridian.rotation.y = t * 0.04;
    }

    this.flightCurve.getPointAt(this.progress, this.tmpVecA);
    this.lookCurve.getPointAt(this.progress, this.tmpVecB);

    const offset = this.tmpVecA.clone().sub(this.tmpVecB);
    const radius = offset.length();
    const baseYaw = Math.atan2(offset.x, offset.z);
    const basePitch = Math.asin(Math.max(-0.92, Math.min(0.92, offset.y / Math.max(0.1, radius))));
    const finalYaw = baseYaw + this.orbitYawOffset + this.smoothMX * 0.11;
    const finalPitch = Math.max(-0.35, Math.min(0.68, basePitch + this.orbitPitchOffset - this.smoothMY * 0.06));

    const desiredPos = new THREE.Vector3(
      this.tmpVecB.x + radius * Math.cos(finalPitch) * Math.sin(finalYaw),
      Math.max(1.5, this.tmpVecB.y + radius * Math.sin(finalPitch) + Math.sin(t * 0.6) * 0.08),
      this.tmpVecB.z + radius * Math.cos(finalPitch) * Math.cos(finalYaw)
    );

    this.camPos.lerp(desiredPos, 1.0 - Math.exp(-3.6 * dt));
    this.camTarget.lerp(this.tmpVecB, 1.0 - Math.exp(-2.4 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    for (let i = 0; i < this.cloudSprites.length; i++) {
      const c = this.cloudSprites[i];
      c.mesh.position.x = c.baseX + Math.sin(t * 0.14 * c.speed + c.phase) * 3.2;
      c.mesh.lookAt(this.camera.position);
    }

    this.sky.position.copy(this.camPos);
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
