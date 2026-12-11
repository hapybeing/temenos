export const DIORAMA_VERT = /* glsl */ `
  uniform sampler2D uDepthA;
  uniform sampler2D uDepthB;
  uniform float uMix;
  uniform float uTime;
  uniform float uAwaken;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    float depth = mix(texture2D(uDepthA, uv).r, texture2D(uDepthB, uv).r, uMix);
    vDepth = depth;
    vec3 pos = position;
    pos.z += (depth - 0.35) * 2.15;
    float distC = length(uv - 0.5);
    pos.z += sin(distC * 12.0 - uTime * 4.5) * 0.14 * uAwaken;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const DIORAMA_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMapA;
  uniform sampler2D uMapB;
  uniform float uMix;
  uniform float uTime;
  uniform float uAwaken;
  uniform float uModeA;
  uniform float uModeB;
  uniform vec2 uMouse;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;
  varying float vDepth;

  vec2 animateUv(vec2 uv, float mode) {
    float edge = smoothstep(0.0, 0.10, uv.x) * smoothstep(1.0, 0.90, uv.x) * smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.90, uv.y);
    if (mode < 0.5) { uv.x += sin(uv.y * 30.0 + uTime * 2.0) * 0.0024 * smoothstep(0.42, 0.0, uv.y) * edge; }
    else if (mode < 1.5) { uv.x += sin(uv.y * 18.0 + uTime * 1.7) * 0.0038 * edge; uv.y += cos(uv.x * 15.0 + uTime * 1.4) * 0.0028 * edge; }
    else if (mode < 2.5) { uv.x += sin(uv.y * 36.0 - uTime * 3.8) * 0.0032 * smoothstep(0.60, 0.0, uv.y) * edge; }
    else if (mode < 3.5) { uv.x += sin(uv.y * 12.0 + uTime * 1.3) * 0.0020 * edge; }
    else { uv.x += sin(uv.y * 34.0 - uTime * 1.9) * 0.0040 * smoothstep(0.45, 0.0, uv.y) * edge; }
    return uv;
  }

  void main() {
    vec2 parOff = uMouse * (vDepth - 0.45) * 0.022;
    vec2 baseUv = clamp(vUv + parOff, 0.004, 0.996);
    vec2 dC = baseUv - 0.5;
    float rC = length(dC);
    float wave = sin(rC * 28.0 - uTime * 6.8) * exp(-rC * 3.0) * uAwaken;
    vec2 wUv = clamp(baseUv + normalize(dC + 0.0001) * wave * 0.012, 0.004, 0.996);

    float dissolveNoise = sin(vUv.x * 11.0 + uTime * 0.8) * cos(vUv.y * 9.0 - uTime * 0.6) * 0.12;
    float transMask = smoothstep(uMix - 0.16, uMix + 0.16, vDepth * 0.65 + vUv.x * 0.35 + dissolveNoise);
    float blend = clamp(1.0 - transMask, 0.0, 1.0);
    if (uMix <= 0.001) blend = 0.0;
    if (uMix >= 0.999) blend = 1.0;

    vec3 col = mix(texture2D(uMapA, animateUv(wUv, uModeA)).rgb, texture2D(uMapB, animateUv(wUv, uModeB)).rgb, blend);
    float edgeSeam = exp(-pow((blend - 0.5) * 7.5, 2.0)) * sin(uMix * 3.14159);
    col += mix(uPrimary, vec3(1.0, 0.92, 0.68), 0.5) * edgeSeam * 1.45;

    vec2 lightUv = vec2(0.5 + uMouse.x * 0.42, 0.5 + uMouse.y * 0.42);
    float spot = exp(-dot(vUv - lightUv, vUv - lightUv) * 5.2);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col += mix(uPrimary, vec3(1.0, 0.95, 0.84), 0.45) * spot * (0.14 + 0.32 * luma);
    col += col * smoothstep(0.68, 1.0, luma) * (0.38 + uAwaken * 0.65);
    col += mix(uPrimary, uSecondary, 0.5) * max(0.0, wave) * 0.55;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const RELIC_VERT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAwaken;
  void main() {
    vUv = uv;
    vec3 pos = position;
    pos.z += sin(length(uv - 0.5) * 10.0 - uTime * 4.0) * 0.05 * uAwaken;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const RELIC_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uAwaken;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;
  void main() {
    vec3 tex = texture2D(uMap, vUv).rgb;
    float luma = dot(tex, vec3(0.299, 0.587, 0.114));
    float shimmer = sin(vUv.x * 6.0 - vUv.y * 4.0 + uTime * 1.5) * 0.5 + 0.5;
    tex += uPrimary * pow(luma, 2.5) * shimmer * (0.24 + uAwaken * 0.55);
    float border = max(smoothstep(0.474, 0.496, abs(vUv.x - 0.5)), smoothstep(0.478, 0.496, abs(vUv.y - 0.5)));
    tex = mix(tex, mix(uPrimary, vec3(1.0, 0.92, 0.70), 0.5) * (1.55 + uAwaken * 0.9), border * 0.92);
    gl_FragColor = vec4(tex, 1.0);
  }
`;

export const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uSkyTop; uniform vec3 uSkyMid; uniform vec3 uSkyLow;
  uniform vec3 uPrimary; uniform vec3 uSecondary; uniform float uTime; uniform float uAwaken;
  varying vec3 vDir;
  float shash(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(mix(uSkyLow, uSkyMid, smoothstep(0.25, 0.55, h)), uSkyTop, smoothstep(0.52, 0.96, h));
    float rib1 = sin(d.x * 5.0 + d.z * 3.0 + uTime * 0.22) * cos(d.y * 7.0 - uTime * 0.16);
    float rib2 = sin(d.z * 6.0 - d.x * 4.0 - uTime * 0.20);
    col += mix(uPrimary, uSecondary, rib2 * 0.5 + 0.5) * smoothstep(0.15, 0.85, rib1 * 0.5 + 0.5) * smoothstep(0.0, 0.65, d.y) * (0.24 + uAwaken * 0.30);
    if (d.y > -0.05) {
      float s = shash(floor(d * 175.0));
      if (s > 0.991) {
        col += mix(vec3(1.0, 0.92, 0.72), uPrimary, 0.45) * smoothstep(0.991, 0.9995, s) * (0.6 + 0.4 * sin(uTime * 2.5 + s * 800.0)) * smoothstep(-0.05, 0.22, d.y) * 2.1;
      }
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const BRONZE_VERT = /* glsl */ `
  attribute float aCurvature; varying vec3 vWP; varying vec3 vN; varying float vCurv;
  void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vCurv = aCurvature; gl_Position = projectionMatrix * viewMatrix * wp; }
`;

export const BRONZE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary; uniform vec3 uSecondary; uniform float uAwaken; uniform float uGild;
  varying vec3 vWP; varying vec3 vN; varying float vCurv;
  void main() {
    vec3 N = normalize(vN), V = normalize(cameraPosition - vWP);
    vec3 L1 = normalize(vec3(8.0, 14.0, 10.0) - vWP), L2 = normalize(vec3(-9.0, 5.0, -8.0) - vWP);
    float mask = smoothstep(-0.42, 0.45, vCurv);
    vec3 base = mix(mix(vec3(0.14, 0.13, 0.16), vec3(0.24, 0.18, 0.12), uGild), mix(vec3(0.88, 0.83, 0.76), vec3(1.05, 0.82, 0.38), uGild), mask);
    float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), mix(36.0, 108.0, uGild));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    vec3 col = base * (0.24 + max(dot(N, L1), 0.0) * 0.85 * mix(vec3(1.0, 0.94, 0.84), uPrimary, 0.42) + max(dot(N, L2), 0.0) * 0.48 * uSecondary);
    col += mix(vec3(1.0, 0.92, 0.72), uPrimary, 0.38) * spec * (0.75 + 0.85 * uGild) + mix(uPrimary, uSecondary, 0.35) * fres * (0.55 + uAwaken * 1.15);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const PARTICLE_VERT = /* glsl */ `
  attribute vec2 aAttr; uniform float uPixelRatio; uniform float uAwaken; varying float vPhase; varying float vAlpha;
  void main() {
    vPhase = aAttr.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); float dist = max(1.0, -mv.z);
    gl_PointSize = clamp((aAttr.x * 22.0 * (1.0 + uAwaken * 0.65) * uPixelRatio) / dist, 2.0, 26.0);
    vAlpha = smoothstep(32.0, 3.0, dist); gl_Position = projectionMatrix * mv;
  }
`;

export const PARTICLE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColorA; uniform vec3 uColorB; uniform float uTime; uniform float uAwaken; varying float vPhase; varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5; float r2 = dot(c, c); if (r2 > 0.25) discard;
    float core = exp(-r2 * 18.0); float halo = pow(1.0 - r2 * 4.0, 2.0) * 0.55;
    float tw = 0.65 + 0.35 * sin(uTime * 2.6 + vPhase * 32.0);
    gl_FragColor = vec4(mix(uColorA, uColorB, vPhase) * 1.35 + vec3(0.4) * core, (core + halo) * tw * vAlpha * (0.64 + uAwaken * 0.36));
  }
`;

export const FILMIC_POST_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAwaken: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uAwaken; varying vec2 vUv;
    void main() {
      vec2 dist = vUv - 0.5; float r2 = dot(dist, dist);
      vec2 ca = dist * r2 * (0.008 + uAwaken * 0.018);
      vec3 col = vec3(texture2D(tDiffuse, vUv + ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - ca).b);
      col *= 1.0 - r2 * 0.42;
      float grain = fract(sin(dot(vUv + fract(uTime * 0.13), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += grain * 0.022 * (1.0 - dot(col, vec3(0.299, 0.587, 0.114)) * 0.75);
      gl_FragColor = vec4(col, 1.0);
    }
  `
};
