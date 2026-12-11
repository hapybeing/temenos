import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export interface TemenosMaterials {
  marble: THREE.MeshPhysicalMaterial;
  statueMarble: THREE.MeshPhysicalMaterial;
  bronze: THREE.MeshPhysicalMaterial;
  gold: THREE.MeshPhysicalMaterial;
  stone: THREE.MeshStandardMaterial;
  obsidian: THREE.MeshPhysicalMaterial;
  silk: THREE.MeshPhysicalMaterial;
}

function configureTex(
  tex: THREE.Texture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  maxAniso: number
): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/** Build a rich procedural HDR studio/Aegean fallback environment map via PMREMGenerator */
export function buildProceduralAegeanEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x090e1c);

  // Warm Mediterranean sun card (drives crisp bronze & marble specular glints)
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(8, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(12.0, 7.8, 4.2) })
  );
  sun.position.set(22, 14, -22);
  sun.lookAt(0, 0, 0);
  envScene.add(sun);

  // Cool Aegean upper sky fill
  const skyFill = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 22),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.85, 1.4), side: THREE.DoubleSide })
  );
  skyFill.position.set(-22, 18, 16);
  skyFill.lookAt(0, 0, 0);
  envScene.add(skyFill);

  // Warm limestone ground bounce
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.34, 0.25) })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -12;
  envScene.add(ground);

  const rt = pmrem.fromScene(envScene, 0.04, 0.1, 100);
  pmrem.dispose();
  return rt.texture;
}

/** Load verified CC0 Poly Haven 1k Aegean Sunset HDRI into PMREM cubemap (with instant fallback) */
export function loadAegeanEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  scene.environment = buildProceduralAegeanEnv(renderer);
  scene.environmentIntensity = 0.85;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  new RGBELoader().load(
    './assets/env/aegean_sunset_1k.hdr',
    (hdrTex) => {
      const envRT = pmrem.fromEquirectangular(hdrTex);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.80;
      hdrTex.dispose();
      pmrem.dispose();
    },
    undefined,
    () => {
      pmrem.dispose();
    }
  );
}

/** Create museum-grade PBR materials backed by CC0 Poly Haven marble & stone maps (100% r170-clean) */
export function createTemenosMaterials(renderer: THREE.WebGLRenderer): TemenosMaterials {
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const mDiff = configureTex(loader.load('./assets/tex/marble_diff.jpg'), 2, 2, true, maxAniso);
  const mNor = configureTex(loader.load('./assets/tex/marble_nor.jpg'), 2, 2, false, maxAniso);
  const mArm = configureTex(loader.load('./assets/tex/marble_arm.jpg'), 2, 2, false, maxAniso);

  const sDiff = configureTex(loader.load('./assets/tex/stone_diff.jpg'), 3, 3, true, maxAniso);
  const sNor = configureTex(loader.load('./assets/tex/stone_nor.jpg'), 3, 3, false, maxAniso);
  const sArm = configureTex(loader.load('./assets/tex/stone_arm.jpg'), 3, 3, false, maxAniso);

  // Architectural Pentelic Marble (Fluted Doric Columns, Entablature, Pedestals)
  const marble = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#efe7d8'),
    map: mDiff,
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: mArm,
    roughness: 0.62,
    metalness: 0.0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.38,
    sheen: 0.14,
    sheenColor: new THREE.Color('#ffe2b8'),
    sheenRoughness: 0.75,
    envMapIntensity: 0.95
  });

  // Luminous Parian Statue Marble (Apollo, Aphrodite, Persephone, Marble Wings)
  // Native Three.js r170 MeshPhysicalMaterial (zero fragile onBeforeCompile shader hacks!)
  const statueMarble = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f7efe2'),
    map: mDiff,
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: mArm,
    roughness: 0.44,
    metalness: 0.0,
    clearcoat: 0.28,
    clearcoatRoughness: 0.28,
    sheen: 0.32,
    sheenColor: new THREE.Color('#ffd4a0'),
    sheenRoughness: 0.62,
    envMapIntensity: 1.05
  });

  // Patinated Corinthian Bronze (Poseidon, Heracles, Antikythera Gears, Tripods)
  const bronze = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#b6864c'),
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughnessMap: mArm,
    roughness: 0.36,
    metalness: 0.92,
    clearcoat: 0.18,
    clearcoatRoughness: 0.32,
    envMapIntensity: 1.45
  });

  // Hammered Ancient Electrum Gold (Astrolabe Rings, Moldings, Celestial Meridian)
  const gold = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f2c063'),
    roughness: 0.24,
    metalness: 0.96,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.65
  });

  // Weathered Temple Limestone Ashlar (Stepped Crepidoma & Outer Ring)
  const stone = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfc1aa'),
    map: sDiff,
    normalMap: sNor,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: sArm,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.78
  });

  // Polished Volcanic Obsidian (Inner Ceremonial Mirror Floor & Reef Base)
  const obsidian = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#131620'),
    normalMap: sNor,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.18,
    metalness: 0.15,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.3
  });

  // Live Rust Verlet Woven Terracotta-Crimson Sanctuary Silk
  const silk = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#a82e1c'),
    roughness: 0.68,
    metalness: 0.0,
    sheen: 0.9,
    sheenColor: new THREE.Color('#ffba78'),
    sheenRoughness: 0.5,
    side: THREE.DoubleSide
  });

  return { marble, statueMarble, bronze, gold, stone, obsidian, silk };
}

/**
 * Build a mathematically exact 3-step Circular Classical Crepidoma + Recessed Obsidian Basin.
 * Top walking deck sits at EXACT y = 0.00 so every column, tripod, and pedestal seats flush!
 */
export function buildSanctuaryPlatform(
  radius: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  obsidianMat: THREE.Material,
  goldMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // Deep volcanic reef foundation descending below the sea (y = -4.2 .. -0.96)
  const reefGeo = new THREE.CylinderGeometry(radius + 2.4, radius + 5.8, 3.3, 64, 6);
  const pos = reefGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const hNorm = (y + 1.65) / 3.3;
    const mask = Math.min(1, (1 - hNorm) * 2.5);
    const crag = Math.sin(a * 7.0) * 0.9 + Math.cos(a * 13.0 + y) * 0.5;
    const s = 1 + (crag / (radius + 3)) * mask;
    pos.setX(i, x * s);
    pos.setZ(i, z * s);
  }
  reefGeo.computeVertexNormals();
  const reef = new THREE.Mesh(reefGeo, obsidianMat);
  reef.position.y = -2.61;
  reef.receiveShadow = true;
  g.add(reef);

  // 3 Classical Stepped Marble Rings (crepidoma)
  const stepSpecs = [
    { r: radius + 1.6, h: 0.34, y: -0.82, mat: stoneMat },
    { r: radius + 0.8, h: 0.34, y: -0.48, mat: stoneMat },
    { r: radius,       h: 0.32, y: -0.16, mat: marbleMat }
  ];
  for (const s of stepSpecs) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r + 0.08, s.h, 72), s.mat);
    mesh.position.y = s.y;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    g.add(mesh);
  }

  // Polished Obsidian Ceremonial Inner Floor inlaid flush at y = 0.015
  const innerDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius - 2.2, radius - 2.2, 0.05, 64), obsidianMat);
  innerDisc.position.y = 0.005;
  innerDisc.receiveShadow = true;
  g.add(innerDisc);

  // Inlaid Golden Compass & Zodiac Rings flush on the sanctuary floor
  [radius - 2.18, radius * 0.56, 3.65].forEach((r) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 8, 96), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.032;
    g.add(ring);
  });

  // 16 Radial Brass Meridian Lines inlaid into the obsidian floor
  const lineGeo = new THREE.BoxGeometry(0.04, 0.015, radius - 5.9);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const mid = (3.65 + (radius - 2.2)) * 0.5;
    const bar = new THREE.Mesh(lineGeo, goldMat);
    bar.position.set(Math.sin(a) * mid, 0.032, Math.cos(a) * mid);
    bar.rotation.y = a;
    g.add(bar);
  }

  return g;
}

/** Build a solid multi-part Circular Classical Entablature Crown (Architrave + Triglyphs + Cornice) */
export function buildCircularEntablature(
  radius: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  bronzeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, radius + 0.72, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius - 0.58, 0, Math.PI * 2, true);
  ringShape.holes.push(hole);

  const archRing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(ringShape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2
    }),
    marbleMat
  );
  archRing.rotation.x = -Math.PI / 2;
  archRing.castShadow = true;
  archRing.receiveShadow = true;
  g.add(archRing);

  const corniceShape = new THREE.Shape();
  corniceShape.absarc(0, 0, radius + 1.08, 0, Math.PI * 2, false);
  const cHole = new THREE.Path();
  cHole.absarc(0, 0, radius - 0.72, 0, Math.PI * 2, true);
  corniceShape.holes.push(cHole);

  const corniceRing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(corniceShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2
    }),
    stoneMat
  );
  corniceRing.rotation.x = -Math.PI / 2;
  corniceRing.position.y = 1.18;
  corniceRing.castShadow = true;
  corniceRing.receiveShadow = true;
  g.add(corniceRing);

  // 32 carved triglyph blocks around the frieze
  const trigGeo = new THREE.BoxGeometry(0.38, 0.54, 0.32);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const t = new THREE.Mesh(trigGeo, i % 2 === 0 ? marbleMat : bronzeMat);
    t.position.set(Math.sin(a) * (radius + 0.64), 0.94, Math.cos(a) * (radius + 0.64));
    t.rotation.y = a;
    t.castShadow = true;
    g.add(t);
  }

  return g;
}

/** Build a classical stepped circular statue plinth with golden collar */
export function buildStatuePedestal(
  radius: number,
  height: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  goldMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.24, radius * 1.32, 0.30, 48), stoneMat);
  baseStep.position.y = 0.15;
  baseStep.castShadow = true;
  baseStep.receiveShadow = true;
  g.add(baseStep);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 1.04, height - 0.52, 48), marbleMat);
  drum.position.y = 0.30 + (height - 0.52) * 0.5;
  drum.castShadow = true;
  drum.receiveShadow = true;
  g.add(drum);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.02, 0.055, 10, 48), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = height - 0.22;
  g.add(collar);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.05, 0.22, 48), marbleMat);
  cap.position.y = height - 0.11;
  cap.castShadow = true;
  cap.receiveShadow = true;
  g.add(cap);

  return g;
}
