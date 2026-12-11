// Custom GLSL shaders for TEMENOS V — The Living Temple of the Cosmos:
// 1. Single-Pass Physical Obsidian-Aegean Mirror Sea (wave normals, Fresnel sky/eclipse reflection, interactive shockwave ripples, Act II caustics, Act III magma)
// 2. Cosmic Atmospheric Sky Dome (continuous 5-Act sky gradient, aurora veil, Hipparchan starfield)
// 3. Total Solar Eclipse & Blazing HDR Corona Disc (Act I golden sun -> Act V Total Solar Eclipse)
// 4. Volumetric Fresnel-Faded God Ray Light Shafts
// 5. Delphic Tripod Volumetric Flames
// 6. Luminous Bokeh Rust Curl-Noise Particles
// 7. Disciplined Cinema Filmic Post-FX Pass

export const AEGEAN_SEA_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uStorm;
  uniform float uWavePulse;
  uniform vec2 uShockOrigin;
  uniform float uShockTime;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vShockRing;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);

    float dist = length(wp.xz);
    // Multi-wave living Aegean swell (calmer near center sanctuary, deeper out at sea)
    float calmMask = smoothstep(8.0, 26.0, dist);
    float amp = mix(0.06, 0.34, uStorm) * calmMask;
    float w1 = sin(wp.x * 0.16 + uTime * 1.15) * cos(wp.z * 0.13 - uTime * 0.92);
    float w2 = sin((wp.x * 0.29 - wp.z * 0.24) + uTime * 1.65) * 0.5;
    wp.y += (w1 + w2) * amp;

    // Expanding interactive 3D shockwave ripple from click / Space surge
    float dShock = length(wp.xz - uShockOrigin);
    float ringPos = uShockTime * 28.0;
    float ring = exp(-pow((dShock - ringPos) * 0.28, 2.0)) * exp(-uShockTime * 0.85);
    wp.y += sin((dShock - ringPos) * 1.8) * ring * 0.55;
    vShockRing = ring;

    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const AEGEAN_SEA_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform float uStorm;
  uniform float uCausticMix;
  uniform float uMagmaMix;
  uniform vec3 uWaterDeep;
  uniform vec3 uWaterShallow;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uAccent;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vShockRing;

  // Crisp procedural wave normal via analytical multi-frequency gradient
  vec3 computeWaveNormal(vec2 p, float t, float storm) {
    float s = mix(0.055, 0.14, storm);
    float dx = 0.0;
    float dz = 0.0;
    dx += cos(p.x * 0.38 + t * 1.2 + p.y * 0.14) * 0.38 * s;
    dz += -sin(p.y * 0.34 - t * 1.05 + p.x * 0.18) * 0.34 * s;
    dx += cos(p.x * 0.92 - p.y * 0.65 + t * 1.9) * 0.45 * s * 0.55;
    dz += -sin(p.x * 0.92 - p.y * 0.65 + t * 1.9) * 0.35 * s * 0.55;
    dx += cos(p.x * 2.1 + p.y * 1.8 - t * 2.7) * 0.25 * s;
    dz += sin(p.x * 1.9 - p.y * 2.3 + t * 2.4) * 0.25 * s;
    return normalize(vec3(-dx, 1.0, -dz));
  }

  float causticPattern(vec2 p, float t) {
    vec2 i = p;
    float c = 0.0;
    float inten = 0.045;
    for (int n = 0; n < 3; n++) {
      float time = t * (1.0 - (2.4 / float(n + 1)));
      i = p + vec2(cos(time - i.x) + sin(time + i.y), sin(time - i.y) + cos(time + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + time) / inten), p.y / (cos(i.y + time) / inten)));
    }
    c /= 3.0;
    c = 1.16 - pow(c, 1.38);
    return clamp(pow(abs(c), 6.5), 0.0, 1.0);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 N = computeWaveNormal(p, uTime, uStorm);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Physical Schlick Fresnel
    float NoV = max(dot(N, V), 0.02);
    float fresnel = 0.04 + 0.96 * pow(1.0 - NoV, 4.2);

    // Base water body color
    float distFromCenter = length(p);
    vec3 baseWater = mix(uWaterShallow, uWaterDeep, smoothstep(10.0, 75.0, distFromCenter));

    // Sky & horizon reflection
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(uSkyHorizon, uFogColor * 1.35, smoothstep(0.0, 0.45, max(R.y, 0.0)));
    vec3 col = mix(baseWater, skyRefl, fresnel * 0.88);

    // Shimmering solar / eclipse glitter path across the waves
    vec3 H = normalize(L + V);
    float specBroad = pow(max(dot(N, H), 0.0), 42.0);
    float specSharp = pow(max(dot(N, H), 0.0), 320.0);
    col += uSunColor * (specBroad * 0.45 + specSharp * 2.4) * (0.85 + uAwaken * 0.7);

    // Act II: Bioluminescent Aegean caustics pulsing around the temple
    if (uCausticMix > 0.01) {
      float c = causticPattern(p * 0.14, uTime * 0.55);
      float nearTemple = smoothstep(55.0, 8.0, distFromCenter);
      col += vec3(0.18, 0.96, 0.92) * c * nearTemple * uCausticMix * 1.35;
    }

    // Act III: Molten copper-gold volcanic magma veins glowing through the sea floor
    if (uMagmaMix > 0.01) {
      vec2 mp = p * 0.15;
      float v1 = sin(mp.x * 2.3 + uTime * 0.65) * cos(mp.y * 2.1 - uTime * 0.52);
      float v2 = sin((mp.x - mp.y) * 3.4 - uTime * 0.88);
      float veins = smoothstep(0.55, 0.96, abs(v1 + v2) * 0.65);
      float nearForge = smoothstep(70.0, 10.0, distFromCenter);
      vec3 lava = mix(vec3(1.1, 0.25, 0.04), vec3(1.8, 1.05, 0.32), veins);
      col = mix(col, col * 0.35 + lava * 1.5, veins * nearForge * uMagmaMix);
    }

    // Interactive expanding shockwave luminescence
    col += uAccent * vShockRing * (1.8 + uAwaken * 1.4);

    // Seamless exponential horizon fog blending directly into the sky dome
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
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
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;
  uniform float uAwaken;
  uniform float uStars;
  varying vec3 vDir;

  float shash(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);

    // Seamless atmospheric horizon-to-zenith gradient
    vec3 col = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.26, h));
    col = mix(col, uSkyTop, smoothstep(0.22, 0.85, h));

    // Warm Mie atmospheric glow around the Sun / Eclipse axis
    vec3 sunD = normalize(uSunDir);
    float sunDot = max(dot(d, sunD), 0.0);
    col += uSunColor * pow(sunDot, 7.0) * (0.42 + uAwaken * 0.35);
    col += uSunColor * pow(sunDot, 48.0) * (0.55 + uAwaken * 0.65);

    // Subtle sweeping celestial aurora ribbons
    float rib1 = sin(d.x * 4.5 + d.z * 3.0 + uTime * 0.22) * cos(d.y * 6.5 - uTime * 0.16);
    float rib2 = sin(d.z * 5.5 - d.x * 3.8 - uTime * 0.18);
    float aurora = smoothstep(0.18, 0.88, rib1 * 0.5 + 0.5) * smoothstep(0.04, 0.65, d.y);
    col += mix(uPrimary, uSecondary, rib2 * 0.5 + 0.5) * aurora * (0.16 + uAwaken * 0.32 + uStars * 0.22);

    // Crisp Hipparchan starfield (fades in strongly in twilight & Elysium)
    if (d.y > 0.0 && uStars > 0.02) {
      vec3 cell = floor(d * 210.0);
      float s = shash(cell);
      if (s > 0.992) {
        float tw = 0.62 + 0.38 * sin(uTime * 2.6 + s * 900.0);
        float br = smoothstep(0.992, 0.9996, s) * tw * smoothstep(0.02, 0.24, d.y);
        col += mix(vec3(1.0, 0.95, 0.82), uPrimary, 0.32) * br * 2.4 * uStars;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const ECLIPSE_CORONA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ECLIPSE_CORONA_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uAwaken;
  uniform float uEclipse; // 0.0 = blazing golden Helios sun, 1.0 = Total Solar Eclipse!
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    // Animated solar corona streamers
    float rays = 0.68
      + 0.20 * sin(ang * 7.0 + uTime * 0.8)
      + 0.14 * cos(ang * 13.0 - uTime * 1.2)
      + 0.08 * sin(ang * 23.0 + uTime * 1.9);

    float discR = 0.31;
    // Blazing rim right outside the lunar disc
    float coronaRing = exp(-abs(r - discR) * (15.0 - uAwaken * 4.0)) * rays;
    float outerHalo = pow(max(0.0, 1.0 - r), 3.2) * (0.55 + 0.45 * rays);

    // Inner core: bright solar photosphere when uEclipse=0, pitch-black moon silhouette when uEclipse=1!
    float innerMask = smoothstep(discR + 0.015, discR - 0.015, r);
    vec3 sunCore = mix(uColorA * 1.65, vec3(0.01, 0.01, 0.025), uEclipse);

    vec3 coronaCol = mix(uColorB, uColorA, smoothstep(0.65, 0.30, r)) * (1.7 + uAwaken * 1.4);
    vec3 col = coronaCol * (coronaRing * 1.45 + outerHalo * 0.65);
    col = mix(col, sunCore, innerMask);

    // Diamond-ring flare on upper-right limb during eclipse
    float flare = exp(-length(p - vec2(0.22, 0.22)) * 9.5) * uEclipse * (1.2 + uAwaken * 1.5);
    col += vec3(1.9, 1.65, 1.25) * flare;

    float alpha = clamp(innerMask * mix(1.0, 0.98, uEclipse) + coronaRing * 0.95 + outerHalo * 0.72 + flare, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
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
    float edgeSoft = pow(abs(dot(normalize(vNormal), V)), 1.85);
    float vertFade = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
    float dust = 0.74 + 0.26 * sin(vUv.x * 14.0 + uTime * 0.55) * cos(vUv.y * 7.0 - uTime * 0.75);
    float alpha = edgeSoft * vertFade * dust * (0.12 + uAwaken * 0.16);
    gl_FragColor = vec4(uColor * (1.15 + uAwaken * 0.75), alpha);
  }
`;

export const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 6.5 + uSeed + p.y * 5.0) * 0.09 * uv.y;
    p.x += sway;
    p.z += cos(uTime * 5.2 + uSeed + p.y * 4.0) * 0.07 * uv.y;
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
    float taper = mix(0.82, 0.10, vUv.y);
    float d = abs(p.x) / max(0.05, taper);
    float n = sin(vUv.y * 12.0 - uTime * 9.0 + uSeed) * 0.16;
    float mask = smoothstep(1.0, 0.14, d + n) * smoothstep(0.0, 0.20, vUv.y) * smoothstep(1.0, 0.24, vUv.y);
    vec3 col = mix(vec3(1.5, 0.40, 0.05), vec3(2.0, 1.42, 0.46), smoothstep(0.0, 0.7, 1.0 - d));
    col *= (1.05 + uAwaken * 0.85);
    gl_FragColor = vec4(col, mask * 0.90);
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
    gl_PointSize = clamp((aAttr.x * 24.0 * (1.0 + uAwaken * 0.75) * uPixelRatio) / dist, 2.0, 26.0);
    vAlpha = smoothstep(42.0, 2.5, dist);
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
    float halo = pow(1.0 - r2 * 4.0, 2.0) * 0.55;
    float tw = 0.65 + 0.35 * sin(uTime * 2.8 + vPhase * 32.0);
    vec3 col = mix(uColorA, uColorB, vPhase) * 1.45 + vec3(0.45) * core;
    gl_FragColor = vec4(col, (core + halo) * tw * vAlpha * (0.65 + uAwaken * 0.35));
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
      float caStrength = 0.001 + uAwaken * 0.008 + min(0.005, uSpeed * 0.025);
      vec2 ca = dist * r2 * caStrength;

      vec3 col;
      col.r = texture2D(tDiffuse, vUv + ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - ca).b;

      if (uAwaken > 0.02) {
        vec3 acc = col;
        for (int i = 1; i <= 3; i++) {
          float s = 1.0 - float(i) * 0.006 * uAwaken;
          acc += texture2D(tDiffuse, 0.5 + dist * s).rgb;
        }
        col = mix(col, acc * 0.25, uAwaken * 0.42);
      }

      // Cinema vignette
      col *= 1.0 - r2 * 0.34;

      // Subtle 35mm shadow-weighted film grain
      float grain = fract(sin(dot(vUv + fract(uTime * 0.13), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += grain * 0.016 * (1.0 - luma * 0.75);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};
