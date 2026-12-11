import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export interface TemenosMaterials {
  marble: THREE.MeshPhysicalMaterial;
  statueMarble: THREE.MeshPhysicalMaterial;
  bronze: THREE.MeshPhysicalMaterial;
  stone: THREE.MeshStandardMaterial;
  basalt: THREE.MeshStandardMaterial;
  silk: THREE.MeshPhysicalMaterial;
  waterNormals: THREE.DataTexture;
}

function configureTex(tex: THREE.Texture, repeatX: number, repeatY: number, isColor: boolean, maxAniso: number): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/** Generate a seamless tileable 256x256 wave normal map for Three.js Water */
export function createWaterNormalTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      h += Math.sin(u * tau * 3 + v * tau * 2) * 0.36;
      h += Math.cos(u * tau * 5 - v * tau * 4) * 0.24;
      h += Math.sin(u * tau * 9 + v * tau * 7) * 0.14;
      h += Math.cos(u * tau * 13 - v * tau * 11) * 0.08;
      h += Math.sin(u * tau * 19 + v * tau * 15) * 0.05;
      heights[y * size + x] = h;
    }
  }

  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1.0);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Build a procedural HDR studio/Aegean fallback environment map via PMREMGenerator */
export function buildProceduralAegeanEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1220);

  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(7, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(11.0, 7.2, 3.8) })
  );
  sun.position.set(24, 12, -20);
  sun.lookAt(0, 0, 0);
  envScene.add(sun);

  const skyFill = new THREE.Mesh(
    new THREE.PlaneGeometry(45, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.78, 1.25), side: THREE.DoubleSide })
  );
  skyFill.position.set(-20, 18, 14);
  skyFill.lookAt(0, 0, 0);
  envScene.add(skyFill);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.38, 0.30, 0.22) })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -12;
  envScene.add(ground);

  const rt = pmrem.fromScene(envScene, 0.04, 0.1, 100);
  pmrem.dispose();
  return rt.texture;
}

/** Load verified CC0 Poly Haven 1k Aegean Sunset HDRI into PMREM cubemap (with procedural fallback) */
export function loadAegeanEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  scene.environment = buildProceduralAegeanEnv(renderer);
  scene.environmentIntensity = 0.78;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  new RGBELoader().load(
    './assets/env/aegean_sunset_1k.hdr',
    (hdrTex) => {
      const envRT = pmrem.fromEquirectangular(hdrTex);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.72;
      hdrTex.dispose();
      pmrem.dispose();
    },
    undefined,
    () => {
      pmrem.dispose();
    }
  );
}

/** Create museum-grade PBR materials backed by CC0 Poly Haven marble & temple stone maps */
export function createTemenosMaterials(renderer: THREE.WebGLRenderer): TemenosMaterials {
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const mDiff = configureTex(loader.load('./assets/tex/marble_diff.jpg'), 2, 2, true, maxAniso);
  const mNor = configureTex(loader.load('./assets/tex/marble_nor.jpg'), 2, 2, false, maxAniso);
  const mArm = configureTex(loader.load('./assets/tex/marble_arm.jpg'), 2, 2, false, maxAniso);
  mArm.channel = 0;

  const sDiff = configureTex(loader.load('./assets/tex/stone_diff.jpg'), 3, 3, true, maxAniso);
  const sNor = configureTex(loader.load('./assets/tex/stone_nor.jpg'), 3, 3, false, maxAniso);
  const sArm = configureTex(loader.load('./assets/tex/stone_arm.jpg'), 3, 3, false, maxAniso);
  sArm.channel = 0;

  const marble = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#eae1d2'),
    map: mDiff,
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: mArm,
    roughness: 0.72,
    aoMap: mArm,
    aoMapIntensity: 1.1,
    metalness: 0.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.85
  });

  const statueMarble = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f0e7d8'),
    map: mDiff,
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: mArm,
    roughness: 0.52,
    metalness: 0.0,
    clearcoat: 0.22,
    clearcoatRoughness: 0.36,
    sheen: 0.18,
    sheenColor: new THREE.Color('#f2d6b3'),
    sheenRoughness: 0.8,
    envMapIntensity: 0.92
  });
  statueMarble.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       vec3 sssView = normalize(vViewPosition);
       float wrapSSS = pow(clamp(dot(sssView, -geometryNormal) * 0.5 + 0.5, 0.0, 1.0), 2.4);
       reflectedLight.directDiffuse += vec3(0.92, 0.62, 0.40) * 0.18 * wrapSSS;`
    );
  };

  const bronze = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9a7342'),
    normalMap: mNor,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap: mArm,
    roughness: 0.42,
    metalness: 0.90,
    clearcoat: 0.15,
    clearcoatRoughness: 0.38,
    envMapIntensity: 1.35
  });

  const stone = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfc0a8'),
    map: sDiff,
    normalMap: sNor,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: sArm,
    roughness: 0.92,
    aoMap: sArm,
    aoMapIntensity: 1.35,
    metalness: 0.0,
    envMapIntensity: 0.72
  });

  const basalt = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3a40'),
    map: sDiff,
    normalMap: sNor,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: sArm,
    roughness: 0.96,
    metalness: 0.04,
    envMapIntensity: 0.55
  });

  const silk = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9c2c1c'),
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.85,
    sheenColor: new THREE.Color('#f0a868'),
    sheenRoughness: 0.55,
    side: THREE.DoubleSide
  });

  const waterNormals = createWaterNormalTexture(256);

  return { marble, statueMarble, bronze, stone, basalt, silk, waterNormals };
}

/** Build a sculpted Aegean rocky promontory island / volcanic cliff massif */
export function buildCliffIsland(
  topRadius: number,
  bottomRadius: number,
  height: number,
  seed: number,
  material: THREE.Material
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 48, 16, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const hNorm = (y + height * 0.5) / height;
    const sideMask = Math.min(1.0, (1.0 - hNorm) * 4.5);
    const strata = Math.sin(y * 1.4 + seed) * 0.45;
    const crag =
      Math.sin(ang * 5.0 + seed) * 1.4 +
      Math.cos(ang * 9.0 - seed * 1.7 + y * 0.35) * 0.85 +
      Math.sin(ang * 15.0 + y * 0.8) * 0.35;
    const radialScale = 1.0 + ((crag + strata) / Math.max(4.0, topRadius)) * sideMask;
    pos.setX(i, x * radialScale);
    pos.setZ(i, z * radialScale);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/** Build a true multi-part Classical Doric Entablature + Triangular Pediment */
export function buildPedimentedPortico(
  width: number,
  depth: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  bronzeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const arch = new THREE.Mesh(new THREE.BoxGeometry(width, 0.72, depth), marbleMat);
  arch.position.y = 0.36;
  arch.castShadow = true;
  arch.receiveShadow = true;
  g.add(arch);

  const taenia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.10, depth + 0.16), bronzeMat);
  taenia.position.y = 0.77;
  g.add(taenia);

  const frieze = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.78, depth - 0.12), stoneMat);
  frieze.position.y = 1.21;
  frieze.castShadow = true;
  frieze.receiveShadow = true;
  g.add(frieze);

  const trigCount = Math.max(5, Math.round(width / 1.45));
  const trigGeo = new THREE.BoxGeometry(0.32, 0.76, depth + 0.08);
  for (let i = 0; i < trigCount; i++) {
    const x = -width * 0.46 + (i / (trigCount - 1)) * width * 0.92;
    const t = new THREE.Mesh(trigGeo, marbleMat);
    t.position.set(x, 1.21, 0);
    t.castShadow = true;
    g.add(t);
  }

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.65, 0.28, depth + 0.65), marbleMat);
  cornice.position.y = 1.74;
  cornice.castShadow = true;
  cornice.receiveShadow = true;
  g.add(cornice);

  const pedH = width * 0.165;
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.51, 0);
  shape.lineTo(width * 0.51, 0);
  shape.lineTo(0, pedH);
  shape.closePath();

  const pedGeo = new THREE.ExtrudeGeometry(shape, {
    depth: depth * 0.82,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2
  });
  pedGeo.translate(0, 0, -depth * 0.41);
  const ped = new THREE.Mesh(pedGeo, marbleMat);
  ped.position.y = 1.88;
  ped.castShadow = true;
  ped.receiveShadow = true;
  g.add(ped);

  const acro = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 1), bronzeMat);
  acro.position.set(0, 1.95 + pedH + 0.28, 0);
  acro.scale.set(0.7, 1.4, 0.7);
  g.add(acro);

  return g;
}

/** Build a circular multi-part Tholos Entablature (architrave + triglyph drum + projecting cornice) */
export function buildCircularEntablature(
  radius: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  bronzeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, radius + 0.78, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius - 0.62, 0, Math.PI * 2, true);
  ringShape.holes.push(hole);

  const archRing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(ringShape, { depth: 0.72, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 }),
    marbleMat
  );
  archRing.rotation.x = -Math.PI / 2;
  archRing.castShadow = true;
  archRing.receiveShadow = true;
  g.add(archRing);

  const corniceShape = new THREE.Shape();
  corniceShape.absarc(0, 0, radius + 1.15, 0, Math.PI * 2, false);
  const cHole = new THREE.Path();
  cHole.absarc(0, 0, radius - 0.75, 0, Math.PI * 2, true);
  corniceShape.holes.push(cHole);
  const corniceRing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(corniceShape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }),
    stoneMat
  );
  corniceRing.rotation.x = -Math.PI / 2;
  corniceRing.position.y = 1.25;
  corniceRing.castShadow = true;
  corniceRing.receiveShadow = true;
  g.add(corniceRing);

  const trigGeo = new THREE.BoxGeometry(0.42, 0.56, 0.35);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const t = new THREE.Mesh(trigGeo, i % 2 === 0 ? marbleMat : bronzeMat);
    t.position.set(Math.sin(a) * (radius + 0.68), 0.98, Math.cos(a) * (radius + 0.68));
    t.rotation.y = a;
    t.castShadow = true;
    g.add(t);
  }
  return g;
}

/** Build a classical stepped stone statue pedestal with chamfered cap */
export function buildStatuePedestal(
  width: number,
  height: number,
  marbleMat: THREE.Material,
  stoneMat: THREE.Material,
  bronzeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const baseStep = new THREE.Mesh(new THREE.BoxGeometry(width * 1.32, 0.32, width * 1.32), stoneMat);
  baseStep.position.y = 0.16;
  baseStep.castShadow = true;
  baseStep.receiveShadow = true;
  g.add(baseStep);

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(width, height - 0.56, width), marbleMat);
  shaft.position.y = 0.32 + (height - 0.56) * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(width * 1.12, 0.08, width * 1.12), bronzeMat);
  trim.position.y = height - 0.22;
  g.add(trim);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(width * 1.18, 0.20, width * 1.18), marbleMat);
  cap.position.y = height - 0.10;
  cap.castShadow = true;
  cap.receiveShadow = true;
  g.add(cap);

  return g;
}
