// Studio-grade custom GLSL shaders for TEMENOS III — Continuous 3D Mythic Odyssey:
// 1. 3D Sculpted Relief Portal Monolith (depth-displaced architectural fresco + HDR bloom)
// 2. Blazing 3D Solar Corona Plasma Sphere (Helios Sanctuary)
// 3. Living Translucent Water Caustics & Gerstner Ripples (over THREE.Reflector mirror sea)
// 4. Molten Copper-Gold Volcanic Magma Rift (Hephaestus Forge)
// 5. Volumetric Fresnel-Faded God Ray Light Shafts
// 6. Volumetric Drifting Olympian Cloud Banks (Nike & Olympus)
// 7. Ariadne's Golden Thread (Flowing 3D Spline Energy Ribbons)
// 8. Aurora Nebula & Hipparchan Constellation Sky Dome
// 9. Patinated Corinthian Bronze & Pentelic Marble (Rust aCurvature + exponential fog)
// 10. Luminous Bokeh Rust Curl-Noise Particles & Filmic Post-FX Pass

export const MONOLITH_VERT = /* glsl */ `
  uniform sampler2D uDepth;
  uniform float uTime;
  uniform float uAwaken;
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vUv = uv;
    float depth = texture2D(uDepth, uv).r;
    vDepth = depth;

    vec3 pos = position;
    // True 3D sculptural relief displacement projecting out of the monolith arch
    pos.z += (depth - 0.35) * 1.65;
    float d = length(uv - 0.5);
    pos.z += sin(d * 14.0 - uTime * 4.8) * 0.12 * uAwaken;

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const MONOLITH_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uAwaken;
  uniform float uMode;
  uniform vec2 uMouse;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  vec2 animateUv(vec2 uv, float mode) {
    float edge = smoothstep(0.0, 0.10, uv.x) * smoothstep(1.0, 0.90, uv.x)
               * smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.90, uv.y);
    if (mode < 0.5) {
      float sea = smoothstep(0.42, 0.0, uv.y);
      uv.x += sin(uv.y * 28.0 + uTime * 2.1) * 0.0026 * sea * edge;
    } else if (mode < 1.5) {
      uv.x += sin(uv.y * 18.0 + uTime * 1.8) * 0.0040 * edge;
      uv.y += cos(uv.x * 15.0 + uTime * 1.4) * 0.0030 * edge;
    } else if (mode < 2.5) {
      float heat = smoothstep(0.65, 0.0, uv.y);
      uv.x += sin(uv.y * 38.0 - uTime * 4.2) * 0.0034 * heat * edge;
    } else if (mode < 3.5) {
      uv.x += sin(uv.y * 12.0 + uTime * 1.4) * 0.0022 * edge;
    } else {
      float river = smoothstep(0.45, 0.0, uv.y);
      uv.x += sin(uv.y * 34.0 - uTime * 2.0) * 0.0042 * river * edge;
    }
    return uv;
  }

  void main() {
    vec2 parOff = uMouse * (vDepth - 0.45) * 0.018;
    vec2 uv = clamp(animateUv(vUv + parOff, uMode), 0.004, 0.996);

    vec3 col = texture2D(uMap, uv).rgb;
    float luma = dot(col, vec3(0.299, 0.587, 0.114));

    // Selective HDR highlight lift so UnrealBloom catches suns, caustics, magma & stars
    float hdr = smoothstep(0.62, 1.0, luma);
    col += col * hdr * (0.45 + uAwaken * 0.85);

    // Gilded bronze border frame that blooms cleanly
    float bx = smoothstep(0.472, 0.498, abs(vUv.x - 0.5));
    float by = smoothstep(0.468, 0.498, abs(vUv.y - 0.5));
    float border = max(bx, by);
    vec3 rimCol = mix(uPrimary, vec3(1.0, 0.93, 0.72), 0.48) * (1.45 + uAwaken * 1.0);
    col = mix(col, rimCol, border * 0.92);

    // Subtle grazing Fresnel glow
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - abs(dot(normalize(vNormal), V)), 2.8);
    col += mix(uPrimary, uSecondary, 0.5) * fres * (0.35 + uAwaken * 0.65);

    // Exponential atmospheric depth fog
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.92));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const SOLAR_CORONA_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uAwaken;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocal;

  void main() {
    vLocal = position;
    vec3 p = position;
    float pulse = sin(p.x * 3.8 + uTime * 2.4) * cos(p.y * 4.2 - uTime * 2.1) * sin(p.z * 3.6 + uTime * 1.9);
    p += normal * pulse * (0.08 + uAwaken * 0.22);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SOLAR_CORONA_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocal;

  float noise3(vec3 p) {
    return sin(p.x * 2.1 + uTime * 1.4) * cos(p.y * 2.3 - uTime * 1.1) * sin(p.z * 2.5 + uTime * 1.3);
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.1);

    float turb = noise3(vLocal * 1.6) * 0.5 + 0.5;
    float turb2 = noise3(vLocal * 3.8 + vec3(uTime * 0.5)) * 0.5 + 0.5;
    float plasma = mix(turb, turb2, 0.45);

    vec3 deepAmber = vec3(1.0, 0.34, 0.06);
    vec3 moltenGold = vec3(1.18, 0.78, 0.22);
    vec3 whiteCore = vec3(1.55, 1.42, 1.05);

    vec3 col = mix(deepAmber, moltenGold, plasma);
    col = mix(col, whiteCore, smoothstep(0.45, 0.95, plasma * 0.7 + fres * 0.6));
    col += vec3(1.3, 0.7, 0.25) * fres * (0.9 + uAwaken * 1.4);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WATER_CAUSTICS_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Gentle living swell across the obsidian-Aegean mirror sea
    float swell = sin(wp.x * 0.22 + uTime * 1.1) * cos(wp.z * 0.18 - uTime * 0.9) * 0.08;
    wp.y += swell;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WATER_CAUSTICS_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float causticPattern(vec2 p, float t) {
    vec2 i = p;
    float c = 0.0;
    float inten = 0.04;
    for (int n = 0; n < 3; n++) {
      float time = t * (1.0 - (2.5 / float(n + 1)));
      i = p + vec2(cos(time - i.x) + sin(time + i.y), sin(time - i.y) + cos(time + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + time) / inten), p.y / (cos(i.y + time) / inten)));
    }
    c /= 3.0;
    c = 1.17 - pow(c, 1.4);
    return clamp(pow(abs(c), 7.0), 0.0, 1.0);
  }

  void main() {
    vec2 p = vWorldPos.xz * 0.16;
    float c = causticPattern(p, uTime * 0.48);

    // Subtle concentric ripples around sanctuary centers
    float rRipple = sin(length(vWorldPos.xz - vec2(0.0, -62.0)) * 1.6 - uTime * 2.2) * 0.5 + 0.5;
    float caust = c * (0.55 + 0.45 * rRipple);

    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - max(V.y, 0.02), 3.0);

    vec3 baseTint = mix(vec3(0.01, 0.02, 0.04), uSecondary * 0.25, 0.45);
    vec3 col = baseTint + mix(uPrimary, uSecondary, 0.5) * caust * (0.85 + uAwaken * 0.9);
    col += uPrimary * fres * 0.35;

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

    // Semi-transparent so real THREE.Reflector mirror shines cleanly right through!
    float alpha = clamp(0.28 + caust * 0.48 + fres * 0.26 + fogFactor * 0.55, 0.24, 0.92);
    gl_FragColor = vec4(col, alpha);
  }
`;

export const MAGMA_RIFT_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.y += sin(wp.x * 0.4 + uTime * 1.5) * cos(wp.z * 0.4 - uTime * 1.2) * 0.14;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const MAGMA_RIFT_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float mask = smoothstep(1.0, 0.28, r);

    vec2 p = vWorldPos.xz * 0.32;
    float v1 = sin(p.x * 2.1 + uTime * 0.9) * cos(p.y * 2.3 - uTime * 0.7);
    float v2 = sin((p.x - p.y) * 3.1 - uTime * 1.4);
    float veins = smoothstep(0.18, 0.88, abs(v1 + v2) * 0.55);

    vec3 crust = vec3(0.06, 0.02, 0.02);
    vec3 lava = mix(vec3(1.0, 0.24, 0.04), vec3(1.55, 0.95, 0.28), veins);
    vec3 col = mix(crust, lava, veins * (0.85 + uAwaken * 0.65));

    gl_FragColor = vec4(col, mask * 0.92);
  }
`;

export const GOD_RAY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const GOD_RAY_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    // Soften silhouette edges so light shaft feels volumetric, never like a hard cone
    float edgeSoft = pow(abs(dot(normalize(vNormal), V)), 1.65);
    float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
    float dust = 0.72 + 0.28 * sin(vUv.x * 16.0 + uTime * 0.6) * cos(vUv.y * 8.0 - uTime * 0.8);

    float alpha = edgeSoft * vertFade * dust * (0.16 + uAwaken * 0.18);
    gl_FragColor = vec4(uColor * (1.25 + uAwaken * 0.85), alpha);
  }
`;

export const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const CLOUD_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    float n1 = sin(p.x * 3.4 + uSeed + uTime * 0.25) * cos(p.y * 3.1 - uSeed);
    float n2 = cos(p.x * 6.2 - p.y * 5.1 + uTime * 0.35) * 0.5;
    float billow = smoothstep(1.0, 0.12, d + (n1 + n2) * 0.16);

    vec3 col = mix(uColorB, uColorA, smoothstep(-0.6, 0.8, p.y + n1 * 0.3));
    col += vec3(1.0, 0.9, 0.78) * smoothstep(0.2, 0.9, p.y) * (0.28 + uAwaken * 0.35);

    gl_FragColor = vec4(col, billow * 0.38);
  }
`;

export const RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RIBBON_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;

  void main() {
    float flow = fract(vUv.x * 8.0 - uTime * (0.28 + uAwaken * 0.55));
    float pulse = exp(-pow((flow - 0.5) * 8.0, 2.0));
    float base = 0.22 + pulse * 1.45;
    vec3 col = mix(uSecondary, uPrimary, pulse) * (1.2 + uAwaken * 0.9);
    float endFade = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
    gl_FragColor = vec4(col * base, (0.25 + pulse * 0.7) * endFade);
  }
`;

export const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyLow;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;
  uniform float uAwaken;
  varying vec3 vDir;

  float shash(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uSkyLow, uSkyMid, smoothstep(0.28, 0.56, h));
    col = mix(col, uSkyTop, smoothstep(0.54, 0.96, h));

    // Sweeping celestial aurora ribbons
    float rib1 = sin(d.x * 5.0 + d.z * 3.0 + uTime * 0.24) * cos(d.y * 7.0 - uTime * 0.18);
    float rib2 = sin(d.z * 6.0 - d.x * 4.0 - uTime * 0.20);
    float aurora = smoothstep(0.12, 0.86, rib1 * 0.5 + 0.5) * smoothstep(-0.05, 0.65, d.y);
    col += mix(uPrimary, uSecondary, rib2 * 0.5 + 0.5) * aurora * (0.28 + uAwaken * 0.42);

    // Crisp Hipparchan starfield
    if (d.y > -0.1) {
      vec3 cell = floor(d * 185.0);
      float s = shash(cell);
      if (s > 0.990) {
        float tw = 0.6 + 0.4 * sin(uTime * 2.8 + s * 800.0);
        float br = smoothstep(0.990, 0.9995, s) * tw * smoothstep(-0.08, 0.20, d.y);
        col += mix(vec3(1.0, 0.94, 0.76), uPrimary, 0.4) * br * 2.3;
      }
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const BRONZE_VERT = /* glsl */ `
  attribute float aCurvature;
  varying vec3 vWP;
  varying vec3 vN;
  varying float vCurv;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vCurv = aCurvature;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const BRONZE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uAwaken;
  uniform float uGild;
  varying vec3 vWP;
  varying vec3 vN;
  varying float vCurv;

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vWP);
    vec3 L1 = normalize(vec3(12.0, 26.0, 14.0));
    vec3 L2 = normalize(vec3(-14.0, 8.0, -18.0));

    float mask = smoothstep(-0.42, 0.45, vCurv);
    vec3 dark = mix(vec3(0.14, 0.13, 0.18), vec3(0.24, 0.16, 0.10), uGild);
    vec3 bright = mix(vec3(0.92, 0.88, 0.82), vec3(1.12, 0.84, 0.36), uGild);
    vec3 base = mix(dark, bright, mask);

    float d1 = max(dot(N, L1), 0.0);
    float d2 = max(dot(N, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    float spec = pow(max(dot(N, H1), 0.0), mix(34.0, 112.0, uGild));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    vec3 col = base * (0.28 + d1 * 0.88 * mix(vec3(1.0, 0.94, 0.86), uPrimary, 0.42) + d2 * 0.52 * uSecondary);
    col += mix(vec3(1.0, 0.92, 0.72), uPrimary, 0.38) * spec * (0.8 + 0.9 * uGild);
    col += mix(uPrimary, uSecondary, 0.35) * fres * (0.62 + uAwaken * 1.25);

    float dist = length(cameraPosition - vWP);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const PARTICLE_VERT = /* glsl */ `
  attribute vec2 aAttr;
  uniform float uPixelRatio;
  uniform float uAwaken;
  varying float vPhase;
  varying float vAlpha;
  void main() {
    vPhase = aAttr.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mv.z);
    gl_PointSize = clamp((aAttr.x * 26.0 * (1.0 + uAwaken * 0.75) * uPixelRatio) / dist, 2.0, 28.0);
    vAlpha = smoothstep(38.0, 2.5, dist);
    gl_Position = projectionMatrix * mv;
  }
`;

export const PARTICLE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uAwaken;
  varying float vPhase;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c);
    if (r2 > 0.25) discard;
    float core = exp(-r2 * 18.0);
    float halo = pow(1.0 - r2 * 4.0, 2.0) * 0.58;
    float tw = 0.65 + 0.35 * sin(uTime * 2.8 + vPhase * 32.0);
    vec3 col = mix(uColorA, uColorB, vPhase) * 1.45 + vec3(0.45) * core;
    gl_FragColor = vec4(col, (core + halo) * tw * vAlpha * (0.68 + uAwaken * 0.32));
  }
`;

export const FILMIC_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAwaken: { value: 0 },
    uSpeed: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAwaken;
    uniform float uSpeed;
    varying vec2 vUv;

    void main() {
      vec2 dist = vUv - 0.5;
      float r2 = dot(dist, dist);
      // Dynamic optical chromatic aberration responding to flight speed & Awaken surge
      float caStrength = 0.0012 + uAwaken * 0.009 + min(0.006, uSpeed * 0.03);
      vec2 ca = dist * r2 * caStrength;

      vec3 col;
      col.r = texture2D(tDiffuse, vUv + ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - ca).b;

      // Subtle radial zoom blur during Awaken hyper-surge
      if (uAwaken > 0.02) {
        vec3 acc = col;
        for (int i = 1; i <= 3; i++) {
          float s = 1.0 - float(i) * 0.007 * uAwaken;
          acc += texture2D(tDiffuse, 0.5 + dist * s).rgb;
        }
        col = mix(col, acc * 0.25, uAwaken * 0.45);
      }

      // Cinema vignette
      col *= 1.0 - r2 * 0.38;

      // Shadow-weighted 35mm film grain
      float grain = fract(sin(dot(vUv + fract(uTime * 0.13), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += grain * 0.020 * (1.0 - luma * 0.72);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 6.5 + uSeed + p.y * 5.0) * 0.10 * uv.y;
    p.x += sway;
    p.z += cos(uTime * 5.2 + uSeed + p.y * 4.0) * 0.08 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

export const FLAME_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uSeed;
  uniform float uAwaken;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float taper = mix(0.85, 0.12, vUv.y);
    float d = abs(p.x) / max(0.05, taper);
    float n = sin(vUv.y * 12.0 - uTime * 9.0 + uSeed) * 0.18;
    float mask = smoothstep(1.0, 0.15, d + n) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
    vec3 col = mix(vec3(1.6, 0.42, 0.06), vec3(2.1, 1.45, 0.48), smoothstep(0.0, 0.7, 1.0 - d));
    col *= (1.1 + uAwaken * 0.9);
    gl_FragColor = vec4(col, mask * 0.92);
  }
`;
