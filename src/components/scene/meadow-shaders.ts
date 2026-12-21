// All colours are authored in display space (sRGB) and written straight to the framebuffer.

const NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec2 hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s;
  }
`;

/** Sky plane placement, shared with the water so reflections line up. */
export const SKY = { z: -92, width: 340, height: 170, bottom: -30 };

export const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Rendered once into a texture: cumulus with a few light-march steps, alpha = coverage. */
export const CLOUD_BAKE_FRAG = /* glsl */ `
  varying vec2 vUv;
  ${NOISE}
  float worley(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float d = 1.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash2(i + g);
      d = min(d, length(g + o - f));
    }
    return d;
  }
  float billow(vec2 p) {
    p += (vec2(fbm(p * 2.0), fbm(p * 2.0 + 9.0)) - 0.5) * 0.22;
    return 0.46 * (1.0 - worley(p * 2.6)) + 0.27 * (1.0 - worley(p * 5.6 + 3.0))
         + 0.16 * (1.0 - worley(p * 12.0 + 7.0)) + 0.11 * (1.0 - worley(p * 25.0 + 1.0));
  }
  float puff(vec2 q, vec2 c, vec2 r) {
    vec2 d = (q - c) / r;
    d.y *= d.y < 0.0 ? 1.9 : 1.0; // flat bases, tall tops
    return 1.0 - length(d);
  }
  float shape(vec2 q) {
    float s = -1.0;
    s = max(s, puff(q, vec2(-1.55, 0.62), vec2(0.72, 0.62)));
    s = max(s, puff(q, vec2(-1.02, 0.50), vec2(0.62, 0.38)));
    s = max(s, puff(q, vec2(-2.35, 0.50), vec2(0.90, 0.52)));
    s = max(s, puff(q, vec2(1.42, 0.55), vec2(0.66, 0.58)));
    s = max(s, puff(q, vec2(2.05, 0.68), vec2(0.72, 0.66)));
    s = max(s, puff(q, vec2(0.92, 0.36), vec2(0.60, 0.26)));
    s = max(s, puff(q, vec2(-0.10, 0.27), vec2(1.10, 0.20)));
    s = max(s, puff(q, vec2(3.20, 0.50), vec2(0.90, 0.50)));
    s = max(s, puff(q, vec2(-3.50, 0.60), vec2(0.90, 0.60)));
    s = max(s, puff(q, vec2(0.15, 1.95), vec2(0.60, 0.20)) - 0.12);
    s = max(s, puff(q, vec2(-1.60, 2.25), vec2(0.90, 0.32)));
    s = max(s, puff(q, vec2(1.90, 2.45), vec2(1.00, 0.40)));
    return s;
  }
  float dens(vec2 q) { return shape(q) * 1.15 + (billow(q) - 0.52) * 1.25; }
  void main() {
    vec2 q = vec2((vUv.x - 0.5) * ${(SKY.width / 40).toFixed(2)},
                  ${(SKY.bottom / 40).toFixed(3)} + vUv.y * ${(SKY.height / 40).toFixed(3)});
    float d = dens(q);
    float a = smoothstep(0.0, 0.2, d);
    float occ = 0.0;
    vec2 L = normalize(vec2(0.42, 0.9)) * 0.05;
    for (int i = 1; i <= 6; i++) occ += max(dens(q + L * float(i)), 0.0);
    float lit = exp(-occ * 0.62);
    vec3 shade = mix(vec3(0.70, 0.79, 0.93), vec3(0.86, 0.88, 0.96), smoothstep(0.1, 0.9, q.y));
    vec3 col = mix(shade, vec3(1.0, 0.988, 0.975), clamp(lit * 1.25, 0.0, 1.0));
    float wisps = smoothstep(0.52, 0.86, fbm(vec2(q.x * 0.9, q.y * 3.4) + 4.0)) * 0.34
                * smoothstep(0.5, 1.2, q.y);
    col = mix(vec3(1.0), col, clamp(a + 0.001, 0.0, 1.0));
    gl_FragColor = vec4(col, max(a, wisps));
  }
`;

const SKY_COLOR = /* glsl */ `
  vec3 skyGradient(float y) {
    vec3 c = mix(vec3(0.80, 0.90, 0.975), vec3(0.45, 0.70, 0.945), smoothstep(0.0, 26.0, y));
    c = mix(c, vec3(0.20, 0.49, 0.87), smoothstep(18.0, 62.0, y));
    return mix(c, vec3(0.11, 0.34, 0.74), smoothstep(62.0, 130.0, y));
  }
  vec3 skyAt(vec2 world, sampler2D clouds, float drift) {
    vec2 uv = vec2(world.x / ${SKY.width.toFixed(1)} + 0.5,
                   (world.y - ${SKY.bottom.toFixed(1)}) / ${SKY.height.toFixed(1)});
    vec4 c = texture2D(clouds, vec2(uv.x + drift, uv.y));
    return mix(skyGradient(world.y), c.rgb, c.a);
  }
`;

export const SKY_VERT = /* glsl */ `
  varying vec2 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const SKY_FRAG = /* glsl */ `
  uniform sampler2D uClouds;
  uniform float uTime;
  varying vec2 vWorld;
  ${SKY_COLOR}
  void main() {
    vec3 c = skyAt(vWorld, uClouds, sin(uTime * 0.012) * 0.03);
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor = vec4(c + (n - 0.5) / 200.0, 1.0);
  }
`;

const HAZE = /* glsl */ `
  vec3 haze(vec3 c, float dist) {
    return mix(c, vec3(0.70, 0.83, 0.93), smoothstep(22.0, 110.0, dist) * 0.72);
  }
`;

export const GROUND_VERT = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNormalW;
  varying float vDist;
  void main() {
    vPos = position;
    vNormalW = normal;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
export const GROUND_FRAG = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNormalW;
  varying float vDist;
  ${NOISE}
  ${HAZE}
  void main() {
    float broad = fbm(vPos.xz * 0.16);
    float fine = fbm(vPos.xz * vec2(2.4, 1.1));
    vec3 c = mix(vec3(0.27, 0.45, 0.15), vec3(0.60, 0.72, 0.27), broad * 0.75 + fine * 0.45 - 0.1);
    float sun = clamp(dot(normalize(vNormalW), normalize(vec3(0.55, 0.75, 0.35))), 0.0, 1.0);
    c *= 0.58 + sun * 0.58;
    // Drifts of distant flowers.
    float drift = smoothstep(0.50, 0.66, fbm(vPos.xz * 0.24 + 8.0));
    float dots = smoothstep(0.66, 0.9, vnoise(vPos.xz * vec2(9.0, 5.0)));
    c = mix(c, mix(vec3(0.96, 0.66, 0.76), vec3(1.0, 0.93, 0.95), vnoise(vPos.xz * 2.0)),
            drift * dots * 0.75);
    c = mix(vec3(0.42, 0.42, 0.24), c, smoothstep(0.0, 0.28, vPos.y));
    gl_FragColor = vec4(haze(c, vDist), 1.0);
  }
`;

export const WATER_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const WATER_FRAG = /* glsl */ `
  uniform sampler2D uClouds;
  uniform float uTime;
  varying vec3 vWorld;
  ${NOISE}
  ${SKY_COLOR}
  void main() {
    vec2 p = vWorld.xz;
    float r1 = vnoise(p * vec2(0.9, 3.2) + vec2(uTime * 0.12, uTime * 0.28)) - 0.5;
    float r2 = vnoise(p * vec2(2.6, 8.0) - vec2(uTime * 0.2, uTime * 0.16)) - 0.5;
    vec3 n = normalize(vec3((r1 * 0.6 + r2 * 0.4) * 0.045, 1.0, (r1 + r2) * 0.05));
    vec3 v = normalize(vWorld - cameraPosition);
    vec3 r = reflect(v, n);
    float t = (${SKY.z.toFixed(1)} - vWorld.z) / min(r.z, -0.05);
    vec2 hit = (vWorld + r * t).xy;
    vec3 c = skyAt(hit, uClouds, sin(uTime * 0.012) * 0.03);
    // The far hills reflect as a soft green band under the skyline.
    float ridge = 4.0 + abs(hit.x) * 0.10 + (vnoise(vec2(hit.x * 0.09, 2.0)) - 0.5) * 4.0;
    vec3 hill = mix(vec3(0.24, 0.40, 0.20), vec3(0.50, 0.63, 0.34), smoothstep(0.0, ridge, hit.y));
    c = mix(hill, c, smoothstep(ridge - 2.0, ridge + 2.0, hit.y));
    float fresnel = 0.62 + 0.38 * pow(1.0 - max(dot(-v, n), 0.0), 3.0);
    c = mix(vec3(0.16, 0.34, 0.40), c, fresnel);
    c += smoothstep(0.40, 0.5, r2) * 0.09;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const WIND = /* glsl */ `
  float wind(vec2 p, float seed) {
    return sin(uTime * 1.1 + p.x * 0.55 + p.y * 0.4) * 0.6
         + sin(uTime * 2.3 + seed * 6.28 + p.x) * 0.28 + uGust * 0.9;
  }
`;

export const GRASS_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGust;
  attribute vec4 aBlade; // x, y, z, height
  attribute float aSeed;
  varying float vH;
  varying float vSeed;
  varying float vDist;
  ${WIND}
  void main() {
    float a = aSeed * 6.283;
    vec3 p = vec3(position.x * cos(a) * 0.035, position.y * aBlade.w, position.x * sin(a) * 0.035);
    float bend = position.y * position.y;
    p.x += bend * (wind(aBlade.xz, aSeed) * 0.10 + (aSeed - 0.5) * 0.28) * aBlade.w * 2.0;
    vec4 mv = modelViewMatrix * vec4(p + aBlade.xyz, 1.0);
    vH = position.y; vSeed = aSeed; vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
export const GRASS_FRAG = /* glsl */ `
  varying float vH;
  varying float vSeed;
  varying float vDist;
  ${HAZE}
  void main() {
    vec3 tip = mix(vec3(0.52, 0.70, 0.20), vec3(0.76, 0.82, 0.36), fract(vSeed * 7.0));
    gl_FragColor = vec4(haze(mix(vec3(0.13, 0.27, 0.08), tip, vH), vDist), 1.0);
  }
`;

export const FLOWER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGust;
  attribute vec4 aFlower; // x, y, z, size
  attribute vec3 aTint;
  attribute vec2 aKind;   // atlas column, seed
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vBlur;
  varying float vDist;
  ${WIND}
  void main() {
    vUv = vec2((uv.x + aKind.x) / 4.0, uv.y);
    vTint = aTint;
    vec3 base = aFlower.xyz;
    float w = wind(base.xz, aKind.y);
    vec4 mv = modelViewMatrix * vec4(base, 1.0);
    // Upright billboard: the head sways, the foot stays planted.
    mv.x += position.x * aFlower.w + w * 0.07 * uv.y * uv.y * aFlower.w * 2.0;
    mv.y += (position.y + 1.0) * aFlower.w;
    vDist = -mv.z;
    vBlur = smoothstep(3.4, 1.5, vDist) * 3.6;
    gl_Position = projectionMatrix * mv;
  }
`;
export const FLOWER_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vBlur;
  varying float vDist;
  ${HAZE}
  void main() {
    vec4 t = texture2D(uMap, vUv, vBlur - 0.5);
    if (t.a < 0.03) discard;
    vec3 c = t.rgb / max(t.a, 0.001);
    c = min(c, vec3(1.0));
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    c = mix(c * vTint, c, smoothstep(0.08, 0.26, sat));
    gl_FragColor = vec4(haze(c, vDist), t.a);
  }
`;

export const BLOSSOM_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGust;
  uniform float uScale;
  attribute float aSize;
  attribute float aLight;
  attribute float aSeed;
  varying float vLight;
  varying float vSeed;
  varying float vDist;
  ${WIND}
  void main() {
    vec3 p = position;
    p.x += wind(p.xz, aSeed) * 0.022 * aSize * 2.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDist = -mv.z;
    gl_PointSize = aSize * uScale / vDist;
    gl_Position = projectionMatrix * mv;
    vLight = aLight; vSeed = aSeed;
  }
`;
export const BLOSSOM_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vLight;
  varying float vSeed;
  varying float vDist;
  ${HAZE}
  void main() {
    float a = vSeed * 6.283;
    vec2 q = gl_PointCoord - 0.5;
    q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q + 0.5;
    vec4 t = texture2D(uMap, q);
    if (t.a < 0.5) discard;
    float g = t.r / t.a;
    vec3 deep = vec3(0.74, 0.40, 0.52);
    vec3 mid = vec3(0.98, 0.70, 0.79);
    vec3 top = vec3(1.0, 0.92, 0.94);
    float l = clamp(vLight + (fract(vSeed * 13.0) - 0.5) * 0.22, 0.0, 1.0);
    vec3 c = l < 0.5 ? mix(deep, mid, l * 2.0) : mix(mid, top, l * 2.0 - 1.0);
    gl_FragColor = vec4(haze(c * (0.74 + 0.36 * g), vDist), 1.0);
  }
`;

export const BARK_FRAG = /* glsl */ `
  varying vec3 vNormalW;
  varying float vDist;
  ${HAZE}
  void main() {
    float sun = clamp(dot(normalize(vNormalW), normalize(vec3(0.55, 0.75, 0.35))), 0.0, 1.0);
    gl_FragColor = vec4(haze(vec3(0.31, 0.21, 0.18) * (0.7 + sun * 0.8), vDist), 1.0);
  }
`;

export const PETAL_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGust;
  attribute vec4 aPetal; // x, y, z, seed
  varying vec2 vP;
  varying float vShade;
  void main() {
    float s = aPetal.w;
    vec3 o = aPetal.xyz;
    float fall = uTime * (0.22 + s * 0.3);
    o.y = mod(o.y - fall, 7.0) - 0.4;
    o.x = mod(o.x + uTime * (0.18 + s * 0.2) + uGust * 1.4 + sin(uTime * 0.8 + s * 40.0) * 0.4 + 10.0, 20.0) - 10.0;
    o.z += cos(uTime * 0.6 + s * 30.0) * 0.35;
    float a = uTime * (0.8 + s * 1.6) + s * 50.0, b = uTime * (0.6 + s) + s * 20.0;
    vec3 p = vec3(position.x * 0.62, position.y, 0.0) * (0.05 + s * 0.05);
    p = vec3(p.x, p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a));
    p = vec3(p.x * cos(b) + p.z * sin(b), p.y, -p.x * sin(b) + p.z * cos(b));
    vP = position.xy;
    vShade = 0.86 + 0.14 * sin(a);
    gl_Position = projectionMatrix * viewMatrix * vec4(o + p, 1.0);
  }
`;
export const PETAL_FRAG = /* glsl */ `
  varying vec2 vP;
  varying float vShade;
  void main() {
    float d = length(vP * vec2(1.0 + vP.y * 0.35, 1.0));
    if (d > 1.0) discard;
    vec3 c = mix(vec3(1.0, 0.88, 0.92), vec3(0.97, 0.66, 0.76), smoothstep(0.6, -1.0, vP.y));
    gl_FragColor = vec4(c * vShade, smoothstep(1.0, 0.82, d));
  }
`;
