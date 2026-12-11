import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { REALMS, RealmDefinition } from '../data/realms';
import { RustKernel } from './wasmBridge';
import { GreekAudioEngine } from './GreekAudio';
import {
  BRONZE_FRAG, BRONZE_VERT, DIORAMA_FRAG, DIORAMA_VERT,
  FILMIC_POST_SHADER, PARTICLE_FRAG, PARTICLE_VERT,
  RELIC_FRAG, RELIC_VERT, SKY_FRAG, SKY_VERT
} from './shaders';

export interface TelemetrySnapshot {
  rustMs: number;
  fps: number;
  siderealRad: number;
  anomalyRad: number;
  sarosRad: number;
}

function withCurv(geo: THREE.BufferGeometry, val: number): THREE.BufferGeometry {
  const arr = new Float32Array(geo.attributes.position.count);
  arr.fill(val);
  geo.setAttribute('aCurvature', new THREE.BufferAttribute(arr, 1));
  return geo;
}

function makeFallbackTexture(realm: RealmDefinition, isDepth: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 288;
  const ctx = c.getContext('2d')!;
  if (isDepth) {
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, '#222222'); g.addColorStop(1, '#d8d8d8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  } else {
    const g = ctx.createRadialGradient(256, 130, 12, 256, 144, 300);
    g.addColorStop(0, realm.accentHex);
    g.addColorStop(0.45, `rgb(${Math.round(realm.secondary[0]*200)},${Math.round(realm.secondary[1]*200)},${Math.round(realm.secondary[2]*200)})`);
    g.addColorStop(1, `rgb(${Math.round(realm.skyTop[0]*180)},${Math.round(realm.skyTop[1]*180)},${Math.round(realm.skyTop[2]*180)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  if (!isDepth) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  private odysseyGroup = new THREE.Group();
  private pantheonGroup = new THREE.Group();

  private U = {
    uTime: { value: 0 },
    uAwaken: { value: 0 },
    uPrimary: { value: new THREE.Color(...REALMS[0].primary) },
    uSecondary: { value: new THREE.Color(...REALMS[0].secondary) },
    uSkyTop: { value: new THREE.Color(...REALMS[0].skyTop) },
    uSkyMid: { value: new THREE.Color(...REALMS[0].skyMid) },
    uSkyLow: { value: new THREE.Color(...REALMS[0].skyLow) }
  };

  private vistaTextures: THREE.Texture[] = [];
  private depthTextures: THREE.Texture[] = [];
  private dioramaUniforms!: {
    uMapA: { value: THREE.Texture }; uMapB: { value: THREE.Texture };
    uDepthA: { value: THREE.Texture }; uDepthB: { value: THREE.Texture };
    uMix: { value: number }; uTime: { value: number }; uAwaken: { value: number };
    uModeA: { value: number }; uModeB: { value: number };
    uMouse: { value: THREE.Vector2 }; uPrimary: { value: THREE.Color }; uSecondary: { value: THREE.Color };
  };
  private transFrom = 0;
  private transTo = 0;
  private transProgress = 1.0;

  private portalClickTargets: THREE.Mesh[] = [];
  private portalRings: THREE.Mesh[] = [];
  private wingPair: THREE.Mesh[] = [];
  private orrery = new THREE.Group();
  private gearMeshes: THREE.Mesh[] = [];
  private armRings: THREE.Mesh[] = [];
  private coreOrb!: THREE.Mesh;
  private coreHalo!: THREE.Mesh;
  private shards: { mesh: THREE.Mesh; rad: number; ang: number; y: number; speed: number; phase: number }[] = [];

  private pPosArr!: Float32Array;
  private pGeo!: THREE.BufferGeometry;
  private pUniforms!: { uPixelRatio: { value: number }; uAwaken: { value: number }; uTime: { value: number }; uColorA: { value: THREE.Color }; uColorB: { value: THREE.Color }; };

  public activeRealm = 0;
  public pantheonMode = false;
  public autoTour = false;
  private tourTimer = 0;
  private awakenHeld = false;
  private awakenVal = 0;
  private mouseX = 0; private mouseY = 0;
  private smoothMX = 0; private smoothMY = 0;
  private orbitYaw = 0.35; private orbitPitch = 0.28; private orbitDist = 19.5;
  private dragging = false; private dragMoved = false; private lastX = 0; private lastY = 0;
  private camPos = new THREE.Vector3(0, 0.2, 8.6);
  private camTarget = new THREE.Vector3(0, 0, 0);
  private raycaster = new THREE.Raycaster();
  private tmpCol = new THREE.Color();

  private onRealmChanged: (idx: number) => void;
  private onModeChanged: (pantheon: boolean) => void;
  private onTelemetry: (snap: TelemetrySnapshot) => void;

  private lastFrameTime = performance.now();
  private frameCounter = 0; private fpsAccum = 0; private rustMsAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    rust: RustKernel,
    audio: GreekAudioEngine,
    callbacks: { onRealmChanged: (idx: number) => void; onModeChanged: (pantheon: boolean) => void; onTelemetry: (snap: TelemetrySnapshot) => void; }
  ) {
    this.rust = rust; this.audio = audio;
    this.onRealmChanged = callbacks.onRealmChanged;
    this.onModeChanged = callbacks.onModeChanged;
    this.onTelemetry = callbacks.onTelemetry;

    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 240);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.65, 0.72);
    this.composer.addPass(this.bloomPass);
    this.filmicPass = new ShaderPass(FILMIC_POST_SHADER);
    this.composer.addPass(this.filmicPass);

    this.buildWorld();
    this.bindPointerAndResize(canvas);
    this.animate(performance.now());
  }

  private loadTex(loader: THREE.TextureLoader, url: string, realm: RealmDefinition, isDepth: boolean, onLoaded?: (t: THREE.Texture) => void): THREE.Texture {
    const fallback = makeFallbackTexture(realm, isDepth);
    loader.load(
      url,
      (t) => {
        if (!isDepth) t.colorSpace = THREE.SRGBColorSpace;
        t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
        if (onLoaded) onLoaded(t);
      },
      undefined,
      () => { /* gracefully keep luminous procedural fallback */ }
    );
    return fallback;
  }

  private buildWorld(): void {
    const loader = new THREE.TextureLoader();

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(120, 32, 24),
      new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.U, side: THREE.BackSide, depthWrite: false })
    );
    this.scene.add(sky);

    const goldMat = new THREE.ShaderMaterial({ vertexShader: BRONZE_VERT, fragmentShader: BRONZE_FRAG, uniforms: { ...this.U, uGild: { value: 0.94 } } });
    const marbleMat = new THREE.ShaderMaterial({ vertexShader: BRONZE_VERT, fragmentShader: BRONZE_FRAG, uniforms: { ...this.U, uGild: { value: 0.14 } } });
    const colGeo = this.rust.buildGeometry(0);
    const wingGeo = this.rust.buildGeometry(5);

    this.vistaTextures = REALMS.map((r, i) =>
      this.loadTex(loader, r.vistaUri, r, false, (t) => {
        this.vistaTextures[i] = t;
        if (this.transFrom === i) this.dioramaUniforms.uMapA.value = t;
        if (this.transTo === i) this.dioramaUniforms.uMapB.value = t;
      })
    );
    this.depthTextures = REALMS.map((r, i) =>
      this.loadTex(loader, r.depthUri, r, true, (t) => {
        this.depthTextures[i] = t;
        if (this.transFrom === i) this.dioramaUniforms.uDepthA.value = t;
        if (this.transTo === i) this.dioramaUniforms.uDepthB.value = t;
      })
    );

    this.dioramaUniforms = {
      uMapA: { value: this.vistaTextures[0] }, uMapB: { value: this.vistaTextures[0] },
      uDepthA: { value: this.depthTextures[0] }, uDepthB: { value: this.depthTextures[0] },
      uMix: { value: 1.0 }, uTime: this.U.uTime, uAwaken: this.U.uAwaken,
      uModeA: { value: 0.0 }, uModeB: { value: 0.0 },
      uMouse: { value: new THREE.Vector2(0, 0) }, uPrimary: this.U.uPrimary, uSecondary: this.U.uSecondary
    };

    const dioGeo = new THREE.PlaneGeometry(17.8, 10.0, 128, 72);
    const posAttr = dioGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i) / 8.9;
      posAttr.setZ(i, -(x * x) * 1.1);
    }
    dioGeo.computeVertexNormals();
    const dioMesh = new THREE.Mesh(dioGeo, new THREE.ShaderMaterial({ vertexShader: DIORAMA_VERT, fragmentShader: DIORAMA_FRAG, uniforms: this.dioramaUniforms }));
    dioMesh.position.set(0, 0, -1.8);
    this.odysseyGroup.add(dioMesh);

    [-7.9, 7.9].forEach((x) => {
      const col = new THREE.Mesh(colGeo, marbleMat);
      col.position.set(x, -4.6, 2.2); col.scale.set(1.25, 1.85, 1.25);
      this.odysseyGroup.add(col);
    });
    this.scene.add(this.odysseyGroup);

    const reflector = new Reflector(new THREE.CircleGeometry(22, 64), {
      clipBias: 0.003,
      textureWidth: Math.floor(window.innerWidth * 0.65),
      textureHeight: Math.floor(window.innerHeight * 0.65),
      color: 0x262436
    });
    reflector.rotation.x = -Math.PI / 2;
    this.pantheonGroup.add(reflector);

    [4.4, 9.6, 13.8].forEach((rad) => {
      const rMesh = new THREE.Mesh(withCurv(new THREE.TorusGeometry(rad, 0.032, 10, 96), 0.92), goldMat);
      rMesh.rotation.x = Math.PI / 2; rMesh.position.y = 0.025;
      this.pantheonGroup.add(rMesh);
    });

    const portalRadius = 11.4;
    const curvedRelicGeo = new THREE.PlaneGeometry(5.0, 6.7, 28, 36);
    const rp = curvedRelicGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const nx = rp.getX(i) / 2.5;
      rp.setZ(i, (1.0 - nx * nx) * -0.5);
    }
    curvedRelicGeo.computeVertexNormals();

    REALMS.forEach((realm, i) => {
      const theta = (i / 5) * Math.PI * 2;
      const g = new THREE.Group();
      g.position.set(Math.sin(theta) * portalRadius, 0, Math.cos(theta) * portalRadius);
      g.rotation.y = theta + Math.PI;

      const rMat = new THREE.ShaderMaterial({
        vertexShader: RELIC_VERT, fragmentShader: RELIC_FRAG,
        uniforms: {
          uMap: { value: makeFallbackTexture(realm, false) },
          uTime: this.U.uTime, uAwaken: this.U.uAwaken,
          uPrimary: { value: new THREE.Color(...realm.primary) },
          uSecondary: { value: new THREE.Color(...realm.secondary) }
        },
        side: THREE.DoubleSide
      });
      this.loadTex(loader, realm.relicUri, realm, false, (t) => { rMat.uniforms.uMap.value = t; });

      const rMesh = new THREE.Mesh(curvedRelicGeo, rMat);
      rMesh.position.y = 3.95; rMesh.userData.realmIndex = i;
      g.add(rMesh);
      this.portalClickTargets.push(rMesh);

      [-3.1, 3.1].forEach((cx) => {
        const c = new THREE.Mesh(colGeo, marbleMat);
        c.position.set(cx, 0, -0.15); c.scale.set(0.84, 1.32, 0.84); g.add(c);
      });
      const crown = new THREE.Mesh(withCurv(new THREE.BoxGeometry(7.1, 0.28, 0.72), 0.85), goldMat);
      crown.position.set(0, 7.6, -0.1); g.add(crown);
      const orb = new THREE.Mesh(withCurv(new THREE.TorusGeometry(3.55, 0.036, 12, 72), 0.95), goldMat);
      orb.position.set(0, 3.95, -0.35); g.add(orb);
      this.portalRings.push(orb);

      if (i === 3) {
        const wR = new THREE.Mesh(wingGeo, marbleMat), wL = new THREE.Mesh(wingGeo, marbleMat);
        wL.scale.x = -1; wR.position.set(2.3, 3.2, -0.55); wL.position.set(-2.3, 3.2, -0.55);
        g.add(wR, wL); this.wingPair = [wR, wL];
      }
      this.pantheonGroup.add(g);
    });

    this.orrery.position.set(0, 3.3, 0);
    const gearOffsets: [number, number, number][] = [[0,0,0],[1.45,0.42,0.25],[0,0,-0.35],[-1.08,0.72,0.32],[0.65,-0.92,0.28],[-0.82,-0.82,-0.25]];
    this.gearMeshes = [7, 8, 9, 10, 11, 12].map((id, idx) => {
      const m = new THREE.Mesh(this.rust.buildGeometry(id), goldMat);
      m.position.set(...gearOffsets[idx]); m.rotation.x = Math.PI / 2;
      this.orrery.add(m); return m;
    });
    this.armRings = [2.35, 2.75, 3.15, 3.55].map((rad, k) => {
      const r = new THREE.Mesh(withCurv(new THREE.TorusGeometry(rad, 0.036, 14, 96), 0.94), goldMat);
      r.rotation.x = k * 0.55; this.orrery.add(r); return r;
    });
    this.coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), new THREE.MeshBasicMaterial({ color: 0xf6b951 }));
    this.coreHalo = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 20), new THREE.MeshBasicMaterial({ color: 0xf6b951, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.orrery.add(this.coreOrb, this.coreHalo);
    this.pantheonGroup.add(this.orrery);
    this.pantheonGroup.visible = false;
    this.scene.add(this.pantheonGroup);

    const shardGeo = withCurv(new THREE.OctahedronGeometry(0.095, 0), 0.95);
    for (let i = 0; i < 120; i++) {
      const mesh = new THREE.Mesh(shardGeo, goldMat);
      const rad = 2.6 + Math.random() * 11.2, ang = Math.random() * Math.PI * 2, y = -2.2 + Math.random() * 9.5;
      mesh.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      mesh.scale.set(0.6 + Math.random() * 0.8, 1.4 + Math.random() * 1.4, 0.35);
      this.scene.add(mesh);
      this.shards.push({ mesh, rad, ang, y, speed: (0.06 + Math.random() * 0.14) * (i % 2 === 0 ? 1 : -1), phase: Math.random() * Math.PI * 2 });
    }

    const pCount = this.rust.exports.particle_count();
    this.pPosArr = new Float32Array(pCount * 3);
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPosArr, 3));
    this.pGeo.setAttribute('aAttr', new THREE.BufferAttribute(this.rust.getParticleAttributes(), 2));
    this.pUniforms = {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uAwaken: this.U.uAwaken, uTime: this.U.uTime,
      uColorA: { value: new THREE.Color(...REALMS[0].partA) }, uColorB: { value: new THREE.Color(...REALMS[0].partB) }
    };
    const pts = new THREE.Points(this.pGeo, new THREE.ShaderMaterial({ vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, uniforms: this.pUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  public selectRealm(idx: number, chime = true): void {
    const next = ((idx % REALMS.length) + REALMS.length) % REALMS.length;
    if (next !== this.activeRealm) {
      this.transFrom = this.activeRealm; this.transTo = next; this.transProgress = 0.0;
      this.dioramaUniforms.uMapA.value = this.vistaTextures[this.transFrom];
      this.dioramaUniforms.uMapB.value = this.vistaTextures[this.transTo];
      this.dioramaUniforms.uDepthA.value = this.depthTextures[this.transFrom];
      this.dioramaUniforms.uDepthB.value = this.depthTextures[this.transTo];
      this.dioramaUniforms.uModeA.value = REALMS[this.transFrom].motionMode;
      this.dioramaUniforms.uModeB.value = REALMS[this.transTo].motionMode;
      this.dioramaUniforms.uMix.value = 0.0;
    }
    this.activeRealm = next;
    this.onRealmChanged(next);
    if (chime) this.audio.playChordBurst(next);
  }

  public setPantheonMode(on: boolean): void {
    this.pantheonMode = on;
    this.odysseyGroup.visible = !on;
    this.pantheonGroup.visible = on;
    this.onModeChanged(on);
  }

  public setAwaken(on: boolean): void {
    this.awakenHeld = on;
    if (on) this.audio.playChordBurst(this.activeRealm);
  }

  private bindPointerAndResize(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.dragMoved = false; this.lastX = e.clientX; this.lastY = e.clientY; });
    window.addEventListener('pointermove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
      if (this.dragging) {
        const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 4) this.dragMoved = true;
        if (this.pantheonMode) { this.orbitYaw -= dx * 0.0065; this.orbitPitch = Math.max(0.08, Math.min(1.12, this.orbitPitch + dy * 0.0045)); }
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    canvas.addEventListener('click', (e) => {
      if (this.dragMoved || !this.pantheonMode) return;
      this.raycaster.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), this.camera);
      const hits = this.raycaster.intersectObjects(this.portalClickTargets);
      if (hits.length > 0) { this.setPantheonMode(false); this.selectRealm(hits[0].object.userData.realmIndex as number, true); }
    });
    let wheelLock = 0;
    window.addEventListener('wheel', (e) => {
      if (this.pantheonMode) { this.orbitDist = Math.max(10.5, Math.min(28.0, this.orbitDist + e.deltaY * 0.012)); return; }
      const now = performance.now();
      if (now - wheelLock < 460) return;
      if (Math.abs(e.deltaY) > 18) { wheelLock = now; this.selectRealm(this.activeRealm + (e.deltaY > 0 ? 1 : -1), true); }
    }, { passive: true });
    window.addEventListener('resize', () => {
      const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h);
      this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h); this.pUniforms.uPixelRatio.value = dpr;
    });
  }

  private animate = (now: number): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.autoTour) {
      this.tourTimer += dt;
      if (this.tourTimer > 6.8) { this.tourTimer = 0; this.selectRealm(this.activeRealm + 1, true); }
      if (this.pantheonMode) this.orbitYaw += dt * 0.22;
    }

    const dampFast = 1.0 - Math.exp(-5.0 * dt), dampSlow = 1.0 - Math.exp(-2.8 * dt);
    this.smoothMX += (this.mouseX - this.smoothMX) * dampFast;
    this.smoothMY += (this.mouseY - this.smoothMY) * dampFast;
    this.awakenVal += ((this.awakenHeld ? 1.0 : 0.0) - this.awakenVal) * (1.0 - Math.exp(-(this.awakenHeld ? 4.4 : 2.2) * dt));

    if (this.transProgress < 1.0) {
      this.transProgress = Math.min(1.0, this.transProgress + dt * 1.05);
      this.dioramaUniforms.uMix.value = this.transProgress * this.transProgress * (3.0 - 2.0 * this.transProgress);
    }

    const r0 = performance.now();
    this.rust.exports.step(dt, this.activeRealm, this.smoothMX, this.smoothMY, 0, 0, 0.3, 12, this.awakenHeld ? 1 : 0, 1.35, 0.7, 0);
    const rMs = performance.now() - r0;

    const gears = this.rust.getGearAngles();
    this.pPosArr.set(this.rust.getParticlePositions());
    this.pGeo.attributes.position.needsUpdate = true;

    const t = now * 0.001;
    this.U.uTime.value = t; this.U.uAwaken.value = this.awakenVal;
    this.dioramaUniforms.uMouse.value.set(this.smoothMX, this.smoothMY);
    this.filmicPass.uniforms.uTime.value = t; this.filmicPass.uniforms.uAwaken.value = this.awakenVal;
    this.bloomPass.strength = 0.42 + this.awakenVal * 0.56;

    const R = REALMS[this.activeRealm];
    this.U.uPrimary.value.lerp(this.tmpCol.setRGB(...R.primary), dampSlow);
    this.U.uSecondary.value.lerp(this.tmpCol.setRGB(...R.secondary), dampSlow);
    this.U.uSkyTop.value.lerp(this.tmpCol.setRGB(...R.skyTop), dampSlow);
    this.U.uSkyMid.value.lerp(this.tmpCol.setRGB(...R.skyMid), dampSlow);
    this.U.uSkyLow.value.lerp(this.tmpCol.setRGB(...R.skyLow), dampSlow);
    this.pUniforms.uColorA.value.lerp(this.tmpCol.setRGB(...R.partA), dampSlow);
    this.pUniforms.uColorB.value.lerp(this.tmpCol.setRGB(...R.partB), dampSlow);

    this.orrery.rotation.y = t * 0.16;
    for (let g = 0; g < this.gearMeshes.length; g++) this.gearMeshes[g].rotation.y = gears[g];
    this.armRings[0].rotation.x = gears[6]; this.armRings[0].rotation.y = gears[7];
    this.armRings[1].rotation.z = -gears[6] * 1.25; this.armRings[2].rotation.y = gears[7] * 0.9; this.armRings[3].rotation.x = -gears[7] * 0.65;
    const pulseS = 1.0 + 0.14 * Math.sin(t * 2.8) + this.awakenVal * 0.5;
    this.coreOrb.scale.setScalar(pulseS); this.coreHalo.scale.setScalar(pulseS * 1.15);
    (this.coreOrb.material as THREE.MeshBasicMaterial).color.copy(this.U.uPrimary.value);
    (this.coreHalo.material as THREE.MeshBasicMaterial).color.copy(this.U.uSecondary.value);

    for (let i = 0; i < this.portalRings.length; i++) this.portalRings[i].rotation.z = t * (0.2 + i * 0.04) * (i % 2 === 0 ? 1 : -1);
    if (this.wingPair.length === 2) {
      const flap = Math.sin(t * 1.6 + this.awakenVal * 3.0) * (0.1 + this.awakenVal * 0.14);
      this.wingPair[0].rotation.y = -0.35 + flap; this.wingPair[1].rotation.y = 0.35 - flap;
    }
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i], a = s.ang + t * s.speed * (1.0 + this.awakenVal * 2.2);
      s.mesh.position.set(Math.cos(a) * s.rad, s.y + Math.sin(t * 1.3 + s.phase) * 0.35, Math.sin(a) * s.rad);
      s.mesh.rotation.x = t * 0.8 + s.phase; s.mesh.rotation.y = t * 1.1;
    }

    let desiredPos: THREE.Vector3, desiredTarget: THREE.Vector3;
    if (this.pantheonMode) {
      desiredTarget = new THREE.Vector3(0, 3.4, 0);
      desiredPos = new THREE.Vector3(
        this.orbitDist * Math.cos(this.orbitPitch) * Math.sin(this.orbitYaw),
        3.2 + this.orbitDist * Math.sin(this.orbitPitch),
        this.orbitDist * Math.cos(this.orbitPitch) * Math.cos(this.orbitYaw)
      );
    } else {
      desiredPos = new THREE.Vector3(this.smoothMX * 1.35, this.smoothMY * 0.65 + Math.sin(t * 0.55) * 0.08, 8.6 - this.awakenVal * 1.15);
      desiredTarget = new THREE.Vector3(this.smoothMX * 0.25, this.smoothMY * 0.14, -1.8);
    }
    this.camPos.lerp(desiredPos, 1.0 - Math.exp(-3.8 * dt));
    this.camTarget.lerp(desiredTarget, 1.0 - Math.exp(-4.5 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    this.audio.update(this.activeRealm, this.awakenVal, this.rust.exports.gear_tooth_ticks());

    this.frameCounter++; this.fpsAccum += dt; this.rustMsAccum += rMs;
    if (this.fpsAccum >= 0.4) {
      this.onTelemetry({ rustMs: this.rustMsAccum / this.frameCounter, fps: Math.round(this.frameCounter / this.fpsAccum), siderealRad: gears[2] % 6.283, anomalyRad: gears[3] % 6.283, sarosRad: gears[5] % 6.283 });
      this.frameCounter = 0; this.fpsAccum = 0; this.rustMsAccum = 0;
    }
    this.composer.render();
  };
}
