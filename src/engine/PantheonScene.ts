import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { REALMS } from '../data/realms';
import { RustKernel } from './wasmBridge';
import { GreekAudioEngine } from './GreekAudio';
import {
  buildCircularEntablature,
  buildSanctuaryPlatform,
  buildStatuePedestal,
  createTemenosMaterials,
  loadAegeanEnvironment,
  TemenosMaterials
} from './materials';
import {
  AEGEAN_SEA_FRAG,
  AEGEAN_SEA_VERT,
  ECLIPSE_CORONA_FRAG,
  ECLIPSE_CORONA_VERT,
  FILMIC_POST_SHADER,
  FLAME_FRAG,
  FLAME_VERT,
  GOD_RAY_FRAG,
  GOD_RAY_VERT,
  PARTICLE_FRAG,
  PARTICLE_VERT,
  SKY_FRAG,
  SKY_VERT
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

const ACT_T = [0.06, 0.28, 0.50, 0.72, 0.94];

interface ActMood {
  skyTop: number;
  skyMid: number;
  skyLow: number;
  waterDeep: number;
  waterShallow: number;
  sunCol: number;
  keyCol: number;
  keyInt: number;
  hemiSky: number;
  hemiGnd: number;
  fogDens: number;
  sunElev: number;
  storm: number;
  caustic: number;
  magma: number;
  stars: number;
  eclipse: number;
  camDist: number;
  camY: number;
  camYaw: number;
  lookY: number;
}

const MOODS: ActMood[] = [
  // ACT I — HELIOS: Golden Aegean Dawn
  {
    skyTop: 0x0c1328, skyMid: 0x3b2330, skyLow: 0x8a4826,
    waterDeep: 0x061422, waterShallow: 0x163848,
    sunCol: 0xffc978, keyCol: 0xffcb82, keyInt: 3.4,
    hemiSky: 0x8caed8, hemiGnd: 0x4e3620, fogDens: 0.0046,
    sunElev: 16, storm: 0.12, caustic: 0.0, magma: 0.0, stars: 0.12, eclipse: 0.0,
    camDist: 23.5, camY: 5.2, camYaw: 0.0, lookY: 4.8
  },
  // ACT II — POSEIDON: Storm & Bioluminescent Aegean Deep
  {
    skyTop: 0x030c18, skyMid: 0x082a38, skyLow: 0x124c58,
    waterDeep: 0x031420, waterShallow: 0x0a4a56,
    sunCol: 0x7ef2ec, keyCol: 0x8ce8e4, keyInt: 3.1,
    hemiSky: 0x3da8b8, hemiGnd: 0x0d2830, fogDens: 0.0056,
    sunElev: 12, storm: 0.92, caustic: 1.0, magma: 0.0, stars: 0.28, eclipse: 0.2,
    camDist: 21.0, camY: 3.6, camYaw: 0.55, lookY: 4.6
  },
  // ACT III — HEPHAESTUS: Volcanic Forge & Antikythera Clockwork
  {
    skyTop: 0x09040a, skyMid: 0x2c0e0c, skyLow: 0x5c1e0c,
    waterDeep: 0x0b0506, waterShallow: 0x260c08,
    sunCol: 0xff8438, keyCol: 0xff9244, keyInt: 3.5,
    hemiSky: 0x6c3224, hemiGnd: 0x421406, fogDens: 0.0058,
    sunElev: 9, storm: 0.45, caustic: 0.0, magma: 1.0, stars: 0.35, eclipse: 0.45,
    camDist: 22.5, camY: 6.4, camYaw: 1.25, lookY: 5.4
  },
  // ACT IV — NIKE / OLYMPUS: Gravity Release & Stratospheric Ascension
  {
    skyTop: 0x180e34, skyMid: 0x4e264c, skyLow: 0x8c445c,
    waterDeep: 0x120a24, waterShallow: 0x2c1638,
    sunCol: 0xffc8e8, keyCol: 0xffd4c4, keyInt: 3.4,
    hemiSky: 0xd8a2e0, hemiGnd: 0x4a2a48, fogDens: 0.0044,
    sunElev: 18, storm: 0.18, caustic: 0.0, magma: 0.0, stars: 0.55, eclipse: 0.65,
    camDist: 25.0, camY: 4.2, camYaw: 2.05, lookY: 6.4
  },
  // ACT V — PERSEPHONE / ELYSIUM: Total Solar Eclipse over Obsidian Sea
  {
    skyTop: 0x030410, skyMid: 0x100c2c, skyLow: 0x241646,
    waterDeep: 0x03040e, waterShallow: 0x100c28,
    sunCol: 0xc2b4ff, keyCol: 0xc8d2ff, keyInt: 2.8,
    hemiSky: 0x5862b0, hemiGnd: 0x18142a, fogDens: 0.0042,
    sunElev: 14, storm: 0.06, caustic: 0.15, magma: 0.0, stars: 1.0, eclipse: 1.0,
    camDist: 23.0, camY: 4.8, camYaw: 0.0, lookY: 5.6
  }
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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
  private mats!: TemenosMaterials;

  // Living Sky, Single-Pass Physical Sea, Total Solar Eclipse & 3-Point + Cursor Lighting
  private skyMat!: THREE.ShaderMaterial;
  private seaMat!: THREE.ShaderMaterial;
  private eclipseMesh!: THREE.Mesh;
  private eclipseMat!: THREE.ShaderMaterial;
  private sunDir = new THREE.Vector3(0, 0.25, -1);

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.PointLight;
  private cursorLight!: THREE.PointLight;
  private fog!: THREE.FogExp2;
  private brazierLights: { light: THREE.PointLight; baseInt: number; phase: number }[] = [];
  private godRayMats: THREE.ShaderMaterial[] = [];

  // Shared reactive uniforms
  private U = {
    uTime: { value: 0 },
    uAwaken: { value: 0 }
  };

  // Living Transforming Sanctuary Elements
  private columnMeshes: { mesh: THREE.Mesh; angle: number }[] = [];
  private entablatureGroup!: THREE.Group;
  private roofPetals: { pivot: THREE.Group; angle: number }[] = [];
  private meridianDome!: THREE.Group;

  // 5 Real Museum Sculptures (each smoothly rises & commands the sanctuary in its Act)
  private statueSlots: THREE.Group[] = [];

  // Act-Specific Colossal Living Relics
  private antikytheraGroup = new THREE.Group();
  private gearMeshes: THREE.Mesh[] = [];
  private wingGroup = new THREE.Group();
  private wingPair: THREE.Mesh[] = [];

  // Rust Verlet Silk Banners
  private clothGeo!: THREE.BufferGeometry;
  private clothPosArr!: Float32Array;
  private clothNormArr!: Float32Array;
  private clothMesh!: THREE.Mesh;

  // Rust Curl-Noise Particles
  private pPosArr!: Float32Array;
  private pGeo!: THREE.BufferGeometry;
  private particlePoints!: THREE.Points;
  private pUniforms!: {
    uPixelRatio: { value: number };
    uAwaken: { value: number };
    uTime: { value: number };
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
  };

  // Lenis-Grade Smooth Scroll & Interactive Orbit State
  public activeRealm = 0;
  public autoFly = false; // User is in full smooth-scroll control by default!
  public hasEntered = false;
  private targetProgress = 0.04;
  private progress = 0.04;
  private prevProgress = 0.04;
  private touchVelocity = 0;
  private awakenHeld = false;
  private awakenVal = 0;
  private shockAge = 10.0;

  private mouseX = 0;
  private mouseY = 0;
  private smoothMX = 0;
  private smoothMY = 0;

  private dragging = false;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;
  private orbitYawOffset = 0;
  private orbitPitchOffset = 0;
  private targetOrbitYaw = 0;
  private targetOrbitPitch = 0;

  private tmpColA = new THREE.Color();
  private tmpColB = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.7);
  private hitPt = new THREE.Vector3();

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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(MOODS[0].skyLow, MOODS[0].fogDens);
    this.scene.fog = this.fog;

    // 40° Cinema Prime Lens FOV for monumental scale
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.25, 700);

    // HDR HalfFloat 4x MSAA EffectComposer -> Disciplined HDR-only Bloom -> Filmic Grade -> AgX OutputPass
    const rt = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
      type: THREE.HalfFloatType,
      samples: 4
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.30, 0.58, 1.08);
    this.composer.addPass(this.bloomPass);

    this.filmicPass = new ShaderPass(FILMIC_POST_SHADER);
    this.composer.addPass(this.filmicPass);
    this.composer.addPass(new OutputPass());

    loadAegeanEnvironment(this.renderer, this.scene);
    this.mats = createTemenosMaterials(this.renderer);

    this.buildAtmosphereAndSea();
    this.buildLivingSanctuary();
    this.bindInputAndResize(canvas);

    // Deep-link support (?realm=0..4)
    const qRealm = new URLSearchParams(window.location.search).get('realm');
    if (qRealm !== null) {
      const idx = Math.max(0, Math.min(4, parseInt(qRealm, 10) || 0));
      this.progress = ACT_T[idx];
      this.targetProgress = ACT_T[idx];
      this.prevProgress = ACT_T[idx];
      this.hasEntered = true;
    }

    this.animate(performance.now());
  }

  private buildAtmosphereAndSea(): void {
    // 1. Seamless Cosmic Sky Dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uSkyTop: { value: new THREE.Color(MOODS[0].skyTop) },
        uSkyMid: { value: new THREE.Color(MOODS[0].skyMid) },
        uSkyLow: { value: new THREE.Color(MOODS[0].skyLow) },
        uSunDir: { value: this.sunDir.clone() },
        uSunColor: { value: new THREE.Color(MOODS[0].sunCol) },
        uPrimary: { value: new THREE.Color(...REALMS[0].primary) },
        uSecondary: { value: new THREE.Color(...REALMS[0].secondary) },
        uTime: this.U.uTime,
        uAwaken: this.U.uAwaken,
        uStars: { value: MOODS[0].stars }
      },
      side: THREE.BackSide,
      depthWrite: false
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 32), this.skyMat);
    this.scene.add(skyDome);

    // 2. Colossal Total Solar Eclipse / Sun Disc suspended on the horizon behind the temple
    this.eclipseMat = new THREE.ShaderMaterial({
      vertexShader: ECLIPSE_CORONA_VERT,
      fragmentShader: ECLIPSE_CORONA_FRAG,
      uniforms: {
        uTime: this.U.uTime,
        uAwaken: this.U.uAwaken,
        uEclipse: { value: 0.0 },
        uColorA: { value: new THREE.Color(0xffe29a) },
        uColorB: { value: new THREE.Color(0xff7222) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    this.eclipseMesh = new THREE.Mesh(new THREE.PlaneGeometry(78, 78), this.eclipseMat);
    this.eclipseMesh.position.set(0, 26, -155);
    this.scene.add(this.eclipseMesh);

    // 3. Single-Pass 60 FPS Physical Obsidian-Aegean Mirror Sea (Zero horizon seam!)
    this.seaMat = new THREE.ShaderMaterial({
      vertexShader: AEGEAN_SEA_VERT,
      fragmentShader: AEGEAN_SEA_FRAG,
      uniforms: {
        uTime: this.U.uTime,
        uAwaken: this.U.uAwaken,
        uStorm: { value: MOODS[0].storm },
        uWavePulse: { value: 0 },
        uShockOrigin: { value: new THREE.Vector2(0, 0) },
        uShockTime: { value: 10.0 },
        uCausticMix: { value: 0 },
        uMagmaMix: { value: 0 },
        uWaterDeep: { value: new THREE.Color(MOODS[0].waterDeep) },
        uWaterShallow: { value: new THREE.Color(MOODS[0].waterShallow) },
        uSkyHorizon: { value: new THREE.Color(MOODS[0].skyLow) },
        uSunColor: { value: new THREE.Color(MOODS[0].sunCol) },
        uSunDir: { value: this.sunDir.clone() },
        uAccent: { value: new THREE.Color(REALMS[0].accentHex) },
        uFogColor: { value: new THREE.Color(MOODS[0].skyLow) },
        uFogDensity: { value: MOODS[0].fogDens }
      }
    });
    const seaGeo = new THREE.PlaneGeometry(760, 760, 128, 128);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, this.seaMat);
    seaMesh.position.y = -0.78;
    this.scene.add(seaMesh);

    // 4. Museum Chiaroscuro 3-Point Lighting + Interactive Cursor-Tracked Divine Light
    this.keyLight = new THREE.DirectionalLight(MOODS[0].keyCol, MOODS[0].keyInt);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    const d = 22;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGnd, 0.58);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.PointLight(0xffb868, 36, 36, 1.5);
    this.rimLight.position.set(0, 8.5, -5.5);
    this.scene.add(this.rimLight);

    // Interactive cursor-tracked divine torch light carving live highlights across marble & bronze!
    this.cursorLight = new THREE.PointLight(0xffd28a, 28, 28, 1.5);
    this.cursorLight.position.set(0, 5.5, 8.0);
    this.scene.add(this.cursorLight);
  }

  private buildLivingSanctuary(): void {
    const colGeo = this.rust.buildGeometry(0);
    const roofPetalGeo = this.rust.buildGeometry(2);
    const tripodGeo = this.rust.buildGeometry(3);
    const amphoraGeo = this.rust.buildGeometry(4);
    const wingGeo = this.rust.buildGeometry(5);

    const colRadius = 10.4;
    const colScale = 1.28;
    const colHeight = 5.48 * colScale; // Exact height of build_doric_column()

    // 1. Mathematically Flush 3-Step Pentelic Marble & Obsidian Sanctuary Platform (top = EXACT y = 0.00)
    const platform = buildSanctuaryPlatform(12.2, this.mats.marble, this.mats.stone, this.mats.obsidian, this.mats.gold);
    this.scene.add(platform);

    // 2. 16 Uniformly-Scaled Rust Fluted Doric Columns (sitting flush at y = 0.00!)
    //    They dynamically widen and levitate in Act IV (Gravity Release)
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + Math.PI / 16;
      const col = new THREE.Mesh(colGeo, this.mats.marble);
      col.position.set(Math.sin(angle) * colRadius, 0.0, Math.cos(angle) * colRadius);
      col.scale.setScalar(colScale);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);
      this.columnMeshes.push({ mesh: col, angle });
    }

    // 3. Solid Multi-Part Circular Classical Entablature Crown seated flush at colHeight
    this.entablatureGroup = buildCircularEntablature(colRadius, this.mats.marble, this.mats.stone, this.mats.bronze);
    this.entablatureGroup.position.y = colHeight;
    this.scene.add(this.entablatureGroup);

    // 4. 20 Articulated Rust Conical Roof Petals that physically BLOOM OPEN toward heaven!
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(angle) * (colRadius + 0.15), colHeight + 1.48, Math.sin(angle) * (colRadius + 0.15));
      pivot.rotation.y = -angle;
      const petal = new THREE.Mesh(roofPetalGeo, this.mats.stone);
      petal.scale.setScalar(1.38);
      petal.castShadow = true;
      petal.receiveShadow = true;
      pivot.add(petal);
      this.scene.add(pivot);
      this.roofPetals.push({ pivot, angle });
    }

    // 5. Hipparchan Golden Meridian Dome Crown (emerges above the sanctuary in Act V)
    this.meridianDome = new THREE.Group();
    this.meridianDome.position.set(0, colHeight + 1.5, 0);
    for (let k = 0; k < 4; k++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(colRadius - 0.1, 0.075, 10, 72, Math.PI), this.mats.gold);
      arch.rotation.y = (k / 4) * Math.PI;
      this.meridianDome.add(arch);
    }
    const equator = new THREE.Mesh(new THREE.TorusGeometry(colRadius - 0.1, 0.07, 10, 72), this.mats.gold);
    equator.rotation.x = Math.PI / 2;
    this.meridianDome.add(equator);
    this.scene.add(this.meridianDome);

    // 6. Central Stepped Circular Marble Altar Plinth (y = 0.00 -> 1.50)
    const altar = buildStatuePedestal(2.35, 1.5, this.mats.marble, this.mats.stone, this.mats.gold);
    this.scene.add(altar);

    // 7. Load All 5 Real Public Domain / CC0 Museum 3D Sculptures (.glb) into smooth Act Slots
    const gltfLoader = new GLTFLoader();
    const statueSpecs = [
      { url: './assets/models/apollo.glb',     height: 5.5, mat: this.mats.statueMarble, rotY: 0.0 },
      { url: './assets/models/poseidon.glb',   height: 6.1, mat: this.mats.bronze,       rotY: 0.2 },
      { url: './assets/models/heracles.glb',   height: 5.6, mat: this.mats.bronze,       rotY: -0.15 },
      { url: './assets/models/aphrodite.glb',  height: 5.5, mat: this.mats.statueMarble, rotY: 0.08 },
      { url: './assets/models/persephone.glb', height: 5.3, mat: this.mats.statueMarble, rotY: 0.0 }
    ];

    this.statueSlots = statueSpecs.map((spec, idx) => {
      const slot = new THREE.Group();
      slot.position.set(0, 1.5, 0);
      slot.visible = idx === 0;
      this.scene.add(slot);

      gltfLoader.load(spec.url, (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.material = spec.mat;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        root.scale.setScalar(spec.height);
        root.rotation.y = spec.rotY;
        slot.add(root);
      });
      return slot;
    });

    // 8. Colossal Unfolding Rust Antikythera Clockwork (emerges around Heracles in Act III)
    this.antikytheraGroup.position.set(0, 4.6, -2.4);
    const gearOffsets: [number, number, number][] = [
      [0, 0, 0],
      [2.6, 0.8, 0.45],
      [0, 0, -0.58],
      [-2.2, 1.35, 0.62],
      [1.4, -1.65, 0.52],
      [-1.55, -1.45, -0.5]
    ];
    this.gearMeshes = [7, 8, 9, 10, 11, 12].map((id, idx) => {
      const m = new THREE.Mesh(this.rust.buildGeometry(id), idx % 2 === 0 ? this.mats.gold : this.mats.bronze);
      m.position.set(...gearOffsets[idx]);
      m.scale.setScalar(2.15);
      m.rotation.x = Math.PI / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      this.antikytheraGroup.add(m);
      return m;
    });
    this.antikytheraGroup.scale.setScalar(0.001);
    this.scene.add(this.antikytheraGroup);

    // 9. Colossal Fixed-Airfoil Rust Parian Marble Wings (unfurl behind Aphrodite in Act IV)
    const wingR = new THREE.Mesh(wingGeo, this.mats.statueMarble);
    const wingL = new THREE.Mesh(wingGeo, this.mats.statueMarble);
    wingR.scale.setScalar(2.15);
    wingL.scale.set(-2.15, 2.15, 2.15);
    wingR.position.set(1.1, 0, 0);
    wingL.position.set(-1.1, 0, 0);
    wingR.castShadow = true;
    wingL.castShadow = true;
    this.wingPair = [wingR, wingL];
    this.wingGroup.add(wingR, wingL);
    this.wingGroup.position.set(0, 3.8, -1.0);
    this.wingGroup.scale.setScalar(0.001);
    this.scene.add(this.wingGroup);

    // 10. 4 Bronze Delphic Tripod Braziers + Flickering HDR Flames seated flush at y = 0.00
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const g = new THREE.Group();
      g.position.set(Math.sin(a) * 6.4, 0.0, Math.cos(a) * 6.4);
      g.scale.setScalar(0.95);

      const tripod = new THREE.Mesh(tripodGeo, this.mats.bronze);
      tripod.castShadow = true;
      tripod.receiveShadow = true;
      g.add(tripod);

      const seed = i * 2.3 + 0.7;
      const flameMat = new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        uniforms: { uTime: this.U.uTime, uSeed: { value: seed }, uAwaken: this.U.uAwaken },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const fGeo = new THREE.PlaneGeometry(0.92, 1.42, 6, 12);
      const f1 = new THREE.Mesh(fGeo, flameMat);
      f1.position.y = 2.16;
      const f2 = f1.clone();
      f2.rotation.y = Math.PI * 0.5;
      g.add(f1, f2);

      if (i < 2) {
        const pt = new THREE.PointLight(0xff8c38, 18, 22, 1.6);
        pt.position.set(0, 2.5, 0);
        g.add(pt);
        this.brazierLights.push({ light: pt, baseInt: 18, phase: seed });
      }
      this.scene.add(g);
    }

    // 4 Panathenaic Bronze Amphorae grounding the inner ring
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const amp = new THREE.Mesh(amphoraGeo, this.mats.bronze);
      amp.position.set(Math.sin(a) * 7.8, 0.0, Math.cos(a) * 7.8);
      amp.scale.setScalar(1.1);
      amp.castShadow = true;
      this.scene.add(amp);
    }

    // 11. Live Rust Verlet Woven Crimson Silk Banners suspended from the colonnade
    const clothPosLen = this.rust.exports.cloth_pos_len();
    this.clothPosArr = new Float32Array(clothPosLen);
    this.clothNormArr = new Float32Array(clothPosLen);
    this.clothGeo = new THREE.BufferGeometry();
    this.clothGeo.setAttribute('position', new THREE.BufferAttribute(this.clothPosArr, 3));
    this.clothGeo.setAttribute('normal', new THREE.BufferAttribute(this.clothNormArr, 3));
    this.clothGeo.setAttribute('uv', new THREE.BufferAttribute(this.rust.getClothUvs(), 2));
    this.clothGeo.setIndex(new THREE.BufferAttribute(this.rust.getClothIndices(), 1));
    this.clothMesh = new THREE.Mesh(this.clothGeo, this.mats.silk);
    this.clothMesh.scale.set(1.52, 1.32, 1.52);
    this.clothMesh.position.y = 0.05;
    this.clothMesh.castShadow = true;
    this.scene.add(this.clothMesh);

    // 12. 3 Subtle Volumetric God Ray Shafts slanting through the oculus
    const rayGeo = new THREE.CylinderGeometry(1.4, 5.4, 34, 24, 1, true);
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.ShaderMaterial({
        vertexShader: GOD_RAY_VERT,
        fragmentShader: GOD_RAY_FRAG,
        uniforms: {
          uTime: this.U.uTime,
          uAwaken: this.U.uAwaken,
          uColor: { value: new THREE.Color('#f6b951') }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      this.godRayMats.push(rMat);
      const shaft = new THREE.Mesh(rayGeo, rMat);
      shaft.position.set((i - 1) * 4.5, 13.5, -1.5);
      shaft.rotation.z = -0.22;
      shaft.rotation.x = 0.08;
      this.scene.add(shaft);
    }

    // 13. 3,200 Rust Curl-Noise Luminous Atmospheric Dust & Starlight Particles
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
    this.particlePoints.position.set(0, 4.5, 0);
    this.scene.add(this.particlePoints);
  }

  public triggerShockwave(originX = 0, originZ = 0): void {
    this.seaMat.uniforms.uShockOrigin.value.set(originX, originZ);
    this.shockAge = 0.0;
    this.audio.playChordBurst(this.activeRealm);
  }

  public flyToRealm(idx: number, chime = true): void {
    const next = ((idx % REALMS.length) + REALMS.length) % REALMS.length;
    this.targetProgress = ACT_T[next];
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0;
    if (chime) this.triggerShockwave(0, 0);
  }

  public selectRealm(idx: number, chime = true): void {
    this.flyToRealm(idx, chime);
  }

  public setAwaken(on: boolean): void {
    this.awakenHeld = on;
    if (on) this.triggerShockwave(0, 0);
  }

  private bindInputAndResize(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
      if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.hypot(dx, dy) > 3) this.dragMoved = true;
        this.targetOrbitYaw -= dx * 0.0048;
        this.targetOrbitPitch = Math.max(-0.22, Math.min(0.48, this.targetOrbitPitch + dy * 0.0034));
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.dragging && !this.dragMoved && this.hasEntered) {
        // Click anywhere on canvas -> emit real 3D ocean shockwave at clicked world point!
        const ndc = new THREE.Vector2(
          (e.clientX / window.innerWidth) * 2 - 1,
          -(e.clientY / window.innerHeight) * 2 + 1
        );
        this.raycaster.setFromCamera(ndc, this.camera);
        if (this.raycaster.ray.intersectPlane(this.seaPlane, this.hitPt)) {
          this.triggerShockwave(
            THREE.MathUtils.clamp(this.hitPt.x, -40, 40),
            THREE.MathUtils.clamp(this.hitPt.z, -40, 40)
          );
        } else {
          this.triggerShockwave(0, 0);
        }
      }
      this.dragging = false;
    });

    // Lenis-grade normalized smooth virtual scroll (handles trackpads, mice, Firefox line mode cleanly)
    window.addEventListener(
      'wheel',
      (e) => {
        // Allow scrolling inside the Codex drawer if open
        if ((e.target as HTMLElement)?.closest('.codex-drawer')) return;
        e.preventDefault();
        this.autoFly = false;

        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 34; // Line mode (Firefox / discrete wheel)
        else if (e.deltaMode === 2) dy *= window.innerHeight * 0.85; // Page mode

        // Clamp sudden trackpad bursts for silky cinema pacing
        const clamped = THREE.MathUtils.clamp(dy, -180, 180);
        this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + clamped * 0.00032, 0.0, 1.0);
        // Gently recenter manual orbit when scrolling forward/back
        this.targetOrbitYaw *= 0.96;
        this.targetOrbitPitch *= 0.96;
      },
      { passive: false }
    );

    // Smooth touch swipe with momentum inertia
    let touchY = 0;
    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          touchY = e.touches[0].clientY;
          this.touchVelocity = 0;
        }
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
          this.touchVelocity = dy * 0.00065;
          this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + this.touchVelocity, 0.0, 1.0);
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

    // Optional Auto-Drift (OFF by default so user scroll is 100% sovereign)
    if (this.hasEntered && this.autoFly && !this.dragging) {
      this.targetProgress += dt * (0.012 + this.awakenVal * 0.02);
      if (this.targetProgress >= 1.0) this.targetProgress = 0.0;
    }

    // Touch momentum decay
    if (Math.abs(this.touchVelocity) > 0.00001) {
      this.targetProgress = THREE.MathUtils.clamp(this.targetProgress + this.touchVelocity * 0.85, 0.0, 1.0);
      this.touchVelocity *= Math.exp(-6.0 * dt);
    }

    // Single-stage Lenis-grade exponential scroll smoothing (zero double-damped lag!)
    const scrollDamp = 1.0 - Math.exp(-6.2 * dt);
    this.prevProgress = this.progress;
    this.progress += (this.targetProgress - this.progress) * scrollDamp;
    const scrollSpeed = Math.abs(this.progress - this.prevProgress) / dt;

    const inputDamp = 1.0 - Math.exp(-6.5 * dt);
    this.smoothMX += (this.mouseX - this.smoothMX) * inputDamp;
    this.smoothMY += (this.mouseY - this.smoothMY) * inputDamp;
    this.orbitYawOffset += (this.targetOrbitYaw - this.orbitYawOffset) * inputDamp;
    this.orbitPitchOffset += (this.targetOrbitPitch - this.orbitPitchOffset) * inputDamp;

    this.awakenVal +=
      ((this.awakenHeld ? 1.0 : 0.0) - this.awakenVal) *
      (1.0 - Math.exp(-(this.awakenHeld ? 5.0 : 2.5) * dt));

    this.shockAge = Math.min(12.0, this.shockAge + dt);
    this.seaMat.uniforms.uShockTime.value = this.shockAge;

    // Continuous 5-Act Interpolation (0.0 -> 4.0)
    const actFloat = Math.max(0, Math.min(4, this.progress * 4.0));
    const idxA = Math.floor(actFloat);
    const idxB = Math.min(4, idxA + 1);
    const frac = smoothstep(0, 1, actFloat - idxA);
    const nearest = Math.round(actFloat);

    if (nearest !== this.activeRealm) {
      this.activeRealm = nearest;
      this.onRealmChanged(nearest);
      if (this.hasEntered) this.audio.playChordBurst(nearest);
    }

    const distToAct = Math.abs(actFloat - nearest);
    const realmProximity = Math.max(0, Math.min(1, 1.0 - distToAct * 1.4));

    // Step Rust/WASM Kernel (Antikythera kinematics + 3,200 curl-noise particles + 4 Verlet silk banners)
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
      1.2 + scrollSpeed * 12.0 + this.awakenVal * 4.0,
      0.8,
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

    // =========================================================================
    // CONTINUOUS 5-ACT ATMOSPHERE, OCEAN & ECLIPSE METAMORPHOSIS
    // =========================================================================
    const mA = MOODS[idxA];
    const mB = MOODS[idxB];
    const mixN = (a: number, b: number) => a + (b - a) * frac;

    const sunElev = mixN(mA.sunElev, mB.sunElev);
    const phi = THREE.MathUtils.degToRad(90 - sunElev);
    this.sunDir.setFromSphericalCoords(1, phi, Math.PI); // Directly behind the temple axis (-Z)

    const lerpHex = (target: THREE.Color, hexA: number, hexB: number) => {
      this.tmpColA.setHex(hexA);
      this.tmpColB.setHex(hexB);
      target.copy(this.tmpColA).lerp(this.tmpColB, frac);
    };

    lerpHex(this.skyMat.uniforms.uSkyTop.value, mA.skyTop, mB.skyTop);
    lerpHex(this.skyMat.uniforms.uSkyMid.value, mA.skyMid, mB.skyMid);
    lerpHex(this.skyMat.uniforms.uSkyLow.value, mA.skyLow, mB.skyLow);
    lerpHex(this.skyMat.uniforms.uSunColor.value, mA.sunCol, mB.sunCol);
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uStars.value = mixN(mA.stars, mB.stars);

    lerpHex(this.seaMat.uniforms.uWaterDeep.value, mA.waterDeep, mB.waterDeep);
    lerpHex(this.seaMat.uniforms.uWaterShallow.value, mA.waterShallow, mB.waterShallow);
    this.seaMat.uniforms.uSkyHorizon.value.copy(this.skyMat.uniforms.uSkyLow.value);
    this.seaMat.uniforms.uSunColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    this.seaMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.seaMat.uniforms.uStorm.value = mixN(mA.storm, mB.storm);
    this.seaMat.uniforms.uCausticMix.value = mixN(mA.caustic, mB.caustic);
    this.seaMat.uniforms.uMagmaMix.value = mixN(mA.magma, mB.magma);
    this.seaMat.uniforms.uFogColor.value.copy(this.skyMat.uniforms.uSkyLow.value);
    this.seaMat.uniforms.uFogDensity.value = mixN(mA.fogDens, mB.fogDens);

    this.fog.color.copy(this.skyMat.uniforms.uSkyLow.value);
    this.fog.density = mixN(mA.fogDens, mB.fogDens);

    // Total Solar Eclipse & Corona
    this.eclipseMat.uniforms.uEclipse.value = mixN(mA.eclipse, mB.eclipse);
    this.eclipseMat.uniforms.uColorA.value.copy(this.skyMat.uniforms.uSunColor.value);
    this.tmpColA.setRGB(...REALMS[idxA].primary);
    this.tmpColB.setRGB(...REALMS[idxB].primary);
    this.eclipseMat.uniforms.uColorB.value.copy(this.tmpColA).lerp(this.tmpColB, frac);
    this.seaMat.uniforms.uAccent.value.copy(this.eclipseMat.uniforms.uColorB.value);
    this.skyMat.uniforms.uPrimary.value.copy(this.eclipseMat.uniforms.uColorB.value);
    this.tmpColA.setRGB(...REALMS[idxA].secondary);
    this.tmpColB.setRGB(...REALMS[idxB].secondary);
    this.skyMat.uniforms.uSecondary.value.copy(this.tmpColA).lerp(this.tmpColB, frac);

    for (const gm of this.godRayMats) {
      gm.uniforms.uColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    }

    // 3-Point Chiaroscuro Lights + Interactive Cursor-Tracked Divine Torch Light
    lerpHex(this.keyLight.color, mA.keyCol, mB.keyCol);
    this.keyLight.intensity = mixN(mA.keyInt, mB.keyInt) + this.awakenVal * 1.1;
    // Key light rakes dramatically from front-right-high so statues always show rich carved relief!
    this.keyLight.position.set(18, 24, 22);
    this.keyLight.target.position.set(0, 4.5, 0);

    lerpHex(this.hemiLight.color, mA.hemiSky, mB.hemiSky);
    lerpHex(this.hemiLight.groundColor, mA.hemiGnd, mB.hemiGnd);

    this.rimLight.color.copy(this.skyMat.uniforms.uSunColor.value);
    this.rimLight.intensity = 34 + this.awakenVal * 28;

    this.cursorLight.color.copy(this.eclipseMat.uniforms.uColorB.value);
    this.cursorLight.intensity = 24 + this.awakenVal * 26;
    this.cursorLight.position.set(this.smoothMX * 9.5, 4.8 + this.smoothMY * 4.2, 7.5);

    for (const b of this.brazierLights) {
      const flick = 0.86 + 0.14 * Math.sin(t * 7.2 + b.phase) * Math.cos(t * 11.4 + b.phase);
      b.light.intensity = b.baseInt * flick * (1.0 + this.awakenVal * 0.8);
    }

    // =========================================================================
    // LIVING ARCHITECTURAL CHOREOGRAPHY (Columns, Roof Petals, Statues, Relics)
    // =========================================================================
    // Act IV Gravity Release (peaks cleanly around actFloat = 3.0)
    const levitation = Math.exp(-Math.pow((actFloat - 3.0) * 1.15, 2));
    // Act II-III Colonnade Widening
    const widen = smoothstep(0.5, 1.5, actFloat) * 1.25 - smoothstep(3.3, 4.0, actFloat) * 0.8;
    const baseColR = 10.4 + widen;

    for (let i = 0; i < this.columnMeshes.length; i++) {
      const c = this.columnMeshes[i];
      const r = baseColR + levitation * 1.8;
      const lift = levitation * (1.2 + Math.sin(t * 1.1 + c.angle * 3.0) * 0.45 + (i % 2) * 0.9);
      c.mesh.position.set(Math.sin(c.angle) * r, lift, Math.cos(c.angle) * r);
    }

    // Entablature & Roof Petals bloom open toward heaven starting in Act II -> Act V!
    const roofOpen = smoothstep(0.6, 2.2, actFloat) * 0.78 + this.awakenVal * 0.18;
    this.entablatureGroup.position.y = 5.48 * 1.28 + levitation * 2.4;
    this.entablatureGroup.scale.setScalar((baseColR + levitation * 1.8) / 10.4);

    for (let i = 0; i < this.roofPetals.length; i++) {
      const rp = this.roofPetals[i];
      const r = baseColR + levitation * 1.8 + 0.15;
      rp.pivot.position.set(Math.cos(rp.angle) * r, 5.48 * 1.28 + 1.48 + levitation * 2.4, Math.sin(rp.angle) * r);
      rp.pivot.rotation.z = -roofOpen * 0.85;
    }

    // Hipparchan Meridian Dome smoothly crowns the sanctuary in Act V
    const domeVis = smoothstep(3.15, 3.85, actFloat);
    this.meridianDome.visible = domeVis > 0.01;
    this.meridianDome.scale.setScalar(Math.max(0.001, domeVis));
    this.meridianDome.rotation.y = t * 0.05 + this.progress * 1.5;

    // Crimson Verlet Silk Banners visible most prominently in Acts I & IV
    this.clothMesh.visible = actFloat < 1.35 || (actFloat > 2.5 && actFloat < 3.6);

    // 5 Real Museum Sculptures smoothly emerge & descend at center altar
    for (let i = 0; i < this.statueSlots.length; i++) {
      const d = Math.abs(actFloat - i);
      const presence = smoothstep(0.72, 0.18, d);
      const slot = this.statueSlots[i];
      slot.visible = presence > 0.005;
      if (slot.visible) {
        const sc = 0.72 + 0.28 * presence;
        slot.scale.setScalar(sc);
        slot.position.y = 1.5 - (1.0 - presence) * 3.8;
        slot.rotation.y = Math.sin(t * 0.25 + i) * 0.06;
      }
    }

    // Colossal Rust Antikythera Clockwork unfolds behind Heracles in Act III (actFloat ~ 2.0)
    const forgeMix = smoothstep(0.75, 0.15, Math.abs(actFloat - 2.0));
    this.antikytheraGroup.visible = forgeMix > 0.005;
    if (this.antikytheraGroup.visible) {
      this.antikytheraGroup.scale.setScalar(0.001 + forgeMix * 1.05);
      this.antikytheraGroup.position.y = 4.6 + Math.sin(t * 0.7) * 0.12;
      for (let g = 0; g < this.gearMeshes.length; g++) {
        this.gearMeshes[g].rotation.y = gears[g];
      }
    }

    // Colossal 3D-Airfoil Rust Marble Wings unfurl behind Aphrodite in Act IV (actFloat ~ 3.0)
    const wingMix = smoothstep(0.75, 0.15, Math.abs(actFloat - 3.0));
    this.wingGroup.visible = wingMix > 0.005;
    if (this.wingGroup.visible) {
      this.wingGroup.scale.setScalar(0.001 + wingMix);
      const flap = Math.sin(t * 1.25 + this.awakenVal * 2.5) * (0.10 + this.awakenVal * 0.14);
      this.wingPair[0].rotation.y = -0.25 + flap;
      this.wingPair[1].rotation.y = 0.25 - flap;
    }

    // =========================================================================
    // SINGLE-STAGE SILKY CINEMA CAMERA CHOREOGRAPHY (ZERO DOUBLE-DAMPING!)
    // =========================================================================
    const baseDist = mixN(mA.camDist, mB.camDist) - this.awakenVal * 2.2;
    const baseCamY = mixN(mA.camY, mB.camY);
    const baseLookY = mixN(mA.lookY, mB.lookY);
    // Gentle continuous heroic orbital sweep across the 5 acts + full user 360° orbit
    const choreoYaw = mixN(mA.camYaw, mB.camYaw);
    const yaw = choreoYaw + this.orbitYawOffset + this.smoothMX * 0.14 + Math.sin(t * 0.18) * 0.03;
    const pitch = THREE.MathUtils.clamp(this.orbitPitchOffset - this.smoothMY * 0.07, -0.22, 0.48);

    const horizR = baseDist * Math.cos(pitch);
    this.camera.position.set(
      Math.sin(yaw) * horizR,
      Math.max(1.4, baseCamY + baseDist * Math.sin(pitch) + Math.sin(t * 0.55) * 0.10),
      Math.cos(yaw) * horizR
    );
    this.camera.lookAt(0, baseLookY, 0);

    // Keep Eclipse disc always facing camera along the temple's rear axis
    this.eclipseMesh.position.set(
      -Math.sin(yaw) * 150,
      20 + sunElev * 1.15,
      -Math.cos(yaw) * 150
    );
    this.eclipseMesh.lookAt(this.camera.position);

    // Subtle cinema prime lens breathing (40° -> 47° on Awaken)
    const desiredFov = 40 + this.awakenVal * 7 + Math.min(3.5, scrollSpeed * 18);
    if (Math.abs(this.camera.fov - desiredFov) > 0.04) {
      this.camera.fov += (desiredFov - this.camera.fov) * inputDamp;
      this.camera.updateProjectionMatrix();
    }

    // Update particle palette & disciplined HDR bloom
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
    this.filmicPass.uniforms.uSpeed.value = scrollSpeed;
    this.bloomPass.strength = 0.28 + this.awakenVal * 0.42;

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
