// The art: meshes under one light, drawn as squares on one lattice of whole device pixels, each in
// its own color, with fog and a soft glow (WebGL2). LATTICE.create(canvas) gives null where there is no usable GPU.
(() => {
  'use strict';

  // device px at each pixel ratio: [pitch, dim, mid, bright]. The CSS pitch is 4 from 720 px wide
  // and 3 below, which only ratio 2 needs a second row for. Fine is for small pictures: smaller
  // squares, nearer one size, so that a shape shows whole
  const RATIOS = [
    { dpr: 1, wide: [5, 2, 3, 4], fine: [3, 2, 2, 2] },
    { dpr: 1.25, wide: [5, 2, 3, 4], fine: [4, 3, 3, 3] },
    { dpr: 1.5, wide: [6, 2, 4, 5], fine: [4, 3, 3, 3] },
    { dpr: 2, wide: [8, 3, 5, 7], narrow: [6, 3, 4, 5], fine: [5, 3, 4, 4] },
    { dpr: 2.625, wide: [8, 3, 5, 7], fine: [7, 4, 5, 6] },
    { dpr: 3, wide: [9, 3, 6, 8], fine: [8, 4, 6, 7] },
  ];
  const NARROW_PX = 720;

  const PALETTE = {
    field: '#07060c',
    dim: '#3e4c63',
    mid: '#96abc6',
    bright: '#eef5ff',
    fogLow: '#24262e',
    fog: '#363844',
    fogLit: '#4c5061',
    halo: '#acd0ff',
  };

  // sigma of the glow's two blurs in CSS px, [from 720 px wide, below], and how far either reaches
  const NEAR_GLOW_PX = [6, 5];
  const WIDE_GLOW_PX = [40, 30];
  const GLOW_REACH_CELLS = 26;
  // the glow is blurred at a quarter of the device resolution
  const GLOW_TEXEL_PX = 4;
  // a cell's tone is the mean of 6 x 6 samples, so one sample crossing an edge moves a tone near
  // any threshold by less than the 0.03 margin, and a turning solid does not sparkle
  const SAMPLES = 6;
  const MOST_TAPS = 32;
  const BLUE_SIZE = 64;
  const DEG = Math.PI / 180;
  // how often the programs are asked whether they have linked, while the page goes on
  const LINK_POLL_MS = 8;
  // the startup's light has a glow round each of its six footprints
  const FEET = 6;

  // the lightness and chroma of a color's squares, by code: an item's three, the fog's three, the
  // startup's two; then the glow's. LATTICE.create().tint() turns them to each hue
  const TINT = [
    null,
    null,
    [0.43, 0.095],
    [0.745, 0.15],
    [0.955, 0.05],
    [0.27, 0.035],
    [0.35, 0.05],
    [0.45, 0.07],
    [0.43, 0.095],
    [0.745, 0.15],
    [0.78, 0.15],
  ];
  const HALO = TINT.length - 1;
  // a scene's colors at most, and the one with no hue of its own, the palette above
  const MOST_TINTS = 32;

  // a pool's place in the cloud and the place it goes over to, where a scene names none
  const ORIGIN = new Float32Array(4);
  // where an item's mesh stands, where it names no places
  const HERE = [{ at: [0, 0, 0], size: [1, 1, 1] }];
  // an item's parts where js/motion.js moves none of them, each lit as the rest
  const MOST_JOINTS = 12;
  const UNMOVED = new Float32Array(16 * MOST_JOINTS).map((_, i) => ((i % 16) % 5 ? 0 : 1));
  const EVENLY = new Float32Array(MOST_JOINTS).fill(1);
  const NO_BAND = new Float32Array(4);
  // a field's fog that has cleared nowhere: round a point, out to a radius, over an edge
  const UNCLEARED = new Float32Array([0, 0, -1, 1]);

  const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const vec3Of = hex => `vec3(${rgbOf(hex).join(', ')}) / 255.0`;
  const FIELD_RGB = rgbOf(PALETTE.field).map(level => level / 255);
  const PLAIN = ['field', 'field', 'dim', 'mid', 'bright', 'fogLow', 'fog', 'fogLit', 'dim', 'mid']
    .concat('halo')
    .map(name => rgbOf(PALETTE[name]));

  // OKLCH to sRGB in 0 to 255, its chroma drawn in until it fits
  function rgbOfOklch(lightness, chroma, hueDeg) {
    for (let c = chroma; ; c -= 0.005) {
      const a = c * Math.cos(hueDeg * DEG);
      const b = c * Math.sin(hueDeg * DEG);
      const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const linear = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ];
      if (c > 0 && linear.some(v => v < -0.0005 || v > 1.0005)) continue;
      return linear.map(v => {
        const level = Math.min(1, Math.max(0, v));
        return Math.round(
          255 * (level <= 0.0031308 ? 12.92 * level : 1.055 * level ** (1 / 2.4) - 0.055),
        );
      });
    }
  }

  // the colors of each code, then of the glow, for a hue in degrees and a share of the chroma
  const tinted = ({ hue, chroma }) =>
    TINT.map((tone, code) => (tone ? rgbOfOklch(tone[0], tone[1] * chroma, hue) : PLAIN[code]));

  const MESH_VERTEX = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float part;
uniform mat4 view;
uniform mat4 projection;
uniform vec3 at;
uniform vec3 size;
// where each part stands, and how brightly it is lit
uniform mat4 joints[${MOST_JOINTS}];
uniform float lights[${MOST_JOINTS}];
out vec3 viewPosition;
out vec3 viewNormal;
// where the corner is while the object is at rest
out vec3 atRest;
// a normal shorter than 1 darkens its corner by as much; one stored in whole steps is near enough 1
out float share;

void main() {
  int k = int(part + 0.5);
  share = min(1.02 * length(normal), 1.0) * lights[k];
  atRest = position;
  vec3 posed = (joints[k] * vec4(position, 1.0)).xyz;
  vec4 placed = view * vec4(posed * size + at, 1.0);
  viewPosition = placed.xyz;
  viewNormal = mat3(view) * ((mat3(joints[k]) * normal) / size);
  gl_Position = projection * placed;
}`;

  // the tone of each cell an item covers: one light from the upper left, a rim, and the fog's depth
  const MESH_FRAGMENT = `#version 300 es
precision highp float;
uniform float gain;
uniform float ceiling;
uniform float focus;
// the item's color, as its row in the palette over 255
uniform float tint;
// a band of light through the object: the way it runs, how far along it is, and its strength
uniform vec4 band;
uniform float bandGain;
in vec3 viewPosition;
in vec3 viewNormal;
in vec3 atRest;
in float share;
out vec4 tone;

const vec3 LIGHT = normalize(vec3(-0.55, 0.7, 0.45));
const float BAND_WIDE = 0.1;

void main() {
  vec3 toEye = normalize(-viewPosition);
  vec3 normal = normalize(viewNormal);
  if (dot(normal, toEye) < 0.0) normal = -normal;
  float rim = pow(1.0 - dot(normal, toEye), 3.0);
  float shade = 0.16 + 0.66 * max(dot(normal, LIGHT), 0.0) + 0.45 * rim;
  float off = (dot(atRest, band.xyz) - band.w) / BAND_WIDE;
  shade *= 1.0 + bandGain * exp(-off * off);
  // the fog's depth grows from 0.85 of the way to what the lens looks at
  float depth = clamp((length(viewPosition) / focus - 0.85) * 0.4, 0.0, 1.0);
  // never 0, which marks a sample no item covers
  float lit = max(min(shade * share * gain * pow(1.0 - depth, 3.0), ceiling), 1.0 / 255.0);
  tone = vec4(lit, tint, 0.0, 1.0);
}`;

  // one triangle over the whole target
  const FULL_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

  // a code for each cell and its color: 0 nothing; 1 to 4 an item with no square, a dim, a mid or a
  // bright one; 5 to 7 fog; 8 and 9 the startup's light. A tier is dithered with a 4 x 4 Bayer matrix, and
  // where an item showed last frame it moves only past a margin
  const TIER_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D tones;
uniform sampler2D previous;
uniform sampler2D blue;
uniform float cellPx;
uniform float fogAmount;
uniform vec3 pool;
// how many times wider than tall the pool is
uniform float poolStretch;
// how far the clear well round the pool's object is open, from 0 with no object lit to 1
uniform float poolWell;
// where in the cloud the pool stands, and the place it goes over to: the cells whose blue noise,
// read half the texture away, is under poolSwap stand there already
uniform vec4 poolPlace;
uniform float poolSwap;
// the pool's color at each of its two places
uniform vec2 poolTint;
// the startup's fog, in CSS px: how much stands, the horizon, the lamp behind the field, the glow
// round each footprint, and the circle that has cleared, with its edge
uniform float fieldAmount;
uniform vec3 horizon;
uniform vec4 lamp;
uniform vec3 lampLight;
uniform vec4 feet[${FEET}];
uniform vec4 cleared;
// the rows of cells above the screens' own first row
uniform int above;
uniform float time;
out vec4 code;

const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0,
  15.0, 7.0, 13.0, 5.0);
const float MARGIN = 0.03;
const int SAMPLES = ${SAMPLES};
// a cloud's size with no pool, and in a pool's radii; one drifts by in 28 s
const float CLOUD_PX = 220.0;
const float POOL_CLOUD = 0.9;
const float DRIFT_S = 28.0;
const float MOST_FOG = 0.45;
// a pool's edge wanders between these radii round its center; a gap draws it in by up to 0.15
// more, to 0.82, and a bank pushes it out, never past the far one
const float RIM_NEAR = 0.97;
const float RIM_FAR = 1.5;
// the field's haze at its thickest and once spread even; a step of light is a tier of its squares,
// and the cloud's banks and gaps move the light this much either way; a footprint's glow is flat
const float MOST_HAZE = 0.4;
const float EVEN_HAZE = 0.6;
const float LIGHT_STEP = 0.28;
const float LIGHT_GRAIN = 0.15;
const float FOOT_FLAT = 0.38;

int tierOf(float tone) {
  return int(tone >= 0.12) + int(tone >= 0.3) + int(tone >= 0.62);
}

float hash(ivec2 p) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) / 4294967295.0;
}

float valueNoise(vec2 p) {
  vec2 floored = floor(p);
  ivec2 corner = ivec2(floored);
  vec2 f = p - floored;
  vec2 u = f * f * (3.0 - 2.0 * f);
  float top = mix(hash(corner), hash(corner + ivec2(1, 0)), u.x);
  float bottom = mix(hash(corner + ivec2(0, 1)), hash(corner + ivec2(1, 1)), u.x);
  return mix(top, bottom, u.y);
}

// 0 in a gap between clouds, 1 in a bank; q counts clouds, and the finer noise changes faster
float bankAt(vec2 q, float drift) {
  float cloud = 0.7 * (0.62 * valueNoise(q + vec2(drift, 0.0))
    + 0.38 * valueNoise(2.2 * q + vec2(1.5 * drift + 17.0, 17.0)))
    + 0.3 * valueNoise(4.7 * q + vec2(2.2 * drift + 29.0, 29.0));
  return smoothstep(0.38, 0.67, cloud);
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  ivec2 counted = cell - ivec2(0, above);
  // a sample no item covers counts as 0 in the mean, and one that any item covers covers the cell
  float tone = 0.0;
  bool covered = false;
  float tint = 0.0;
  for (int k = 0; k < SAMPLES * SAMPLES; k++) {
    vec2 value = texelFetch(tones, cell * SAMPLES + ivec2(k % SAMPLES, k / SAMPLES), 0).rg;
    tone += value.r / float(SAMPLES * SAMPLES);
    covered = covered || value.r > 0.5 / 255.0;
    tint = max(tint, value.g);
  }
  int result = 0;
  if (covered) {
    float dithered = tone - (BAYER[(counted.y & 3) * 4 + (counted.x & 3)] / 15.0 - 0.5) * 0.1;
    int tier = tierOf(dithered);
    int last = int(texelFetch(previous, cell, 0).r * 255.0 + 0.5);
    if (last >= 1 && last <= 4) {
      tier = clamp(last - 1, tierOf(dithered - MARGIN), tierOf(dithered + MARGIN));
    }
    result = 1 + tier;
  }
  // fog stands where no square does, and in an item's dark cells only while the well round it is
  // closed, so that an unlit object cuts no hole in its cloud
  float through = covered ? 1.0 - poolWell : 1.0;
  float fogTint = poolTint.x;
  if (result <= 1 && counted.y >= 0 && (fogAmount + fieldAmount) * through > 0.0) {
    vec2 p = (vec2(cell) + 0.5) * cellPx;
    float drift = time / DRIFT_S;
    float bank = 0.0;
    float reach = 0.0;
    // a pool of no radius holds no fog; no pool at all is sent as a radius below 0
    if (pool.z < 0.0) {
      bank = bankAt(p / CLOUD_PX, drift);
      reach = 1.0;
    } else {
      vec2 from = p - pool.xy;
      vec2 inPool = from / vec2(poolStretch, 1.0);
      float radius = max(pool.z, 0.001);
      float r = length(inPool) / radius;
      // the noise is read only where the edge can reach
      if (r < RIM_FAR) {
        float order = texelFetch(blue, (counted + ${BLUE_SIZE / 2}) & ${BLUE_SIZE - 1}, 0).r;
        vec2 place = order < poolSwap ? poolPlace.zw : poolPlace.xy;
        fogTint = order < poolSwap ? poolTint.y : poolTint.x;
        bank = bankAt(from / (POOL_CLOUD * radius * sqrt(poolStretch)) + place, drift);
        // the edge's radius follows noise read round a circle, and reaches out under a bank
        vec2 toward = inPool / max(length(inPool), 0.001);
        float wander = 0.7 * valueNoise(1.2 * toward + place + vec2(0.5 * drift + 31.0, 31.0))
          + 0.3 * valueNoise(2.6 * toward + place + vec2(47.0, 47.0 - 0.4 * drift));
        float rim = min(mix(RIM_NEAR, RIM_FAR, wander) + 0.3 * (bank - 0.5), RIM_FAR);
        // the well round the object clears as it lights, so that thin fog round it reads as cloud
        float well = mix(1.0, smoothstep(0.15, 0.85, r), poolWell);
        reach = well * (1.0 - smoothstep(rim - 0.28, rim, r));
      }
    }
    float density = min(fogAmount * through * reach * (0.03 + 0.55 * bank), MOST_FOG);
    float light = bank * reach;
    int lit = 0;
    // of the field's fog and a pool's the thicker stands; the field's clears thin cloud first
    if (fieldAmount > 0.0) {
      float cloud = bankAt(p / CLOUD_PX, drift);
      float away = length(p - cleared.xy) + 0.2 * cleared.w * (cloud - 0.5);
      float left = covered ? 1.0 : smoothstep(cleared.z - cleared.w, cleared.z, away);
      // a ray near the horizon crosses the most haze
      float thinned = horizon.y / max(abs(p.y - horizon.x), cellPx);
      float haze = mix(1.0 - exp(-fieldAmount * thinned), fieldAmount * EVEN_HAZE, horizon.z);
      vec2 core = (p - lamp.xy) / lamp.zw;
      float shine = lampLight.x + lampLight.y * exp(-dot(core, core));
      // over the floor the lamp shows only through the haze before it
      if (p.y > horizon.x) shine *= mix(1.0 - exp(-thinned), 1.0, horizon.z);
      for (int k = 0; k < ${FEET}; k++) {
        vec2 foot = (p - feet[k].xy) / (feet[k].z * vec2(1.0, FOOT_FLAT));
        shine += feet[k].w * exp(-dot(foot, foot));
      }
      if (covered) shine *= lampLight.z;
      shine *= left * mix(1.0 - LIGHT_GRAIN, 1.0 + LIGHT_GRAIN, cloud);
      float steps = shine / LIGHT_STEP;
      // each threshold stands in the middle of its step, so that no light lights no square
      ivec2 at = (counted + ivec2(23, 41)) & ${BLUE_SIZE - 1};
      float order = texelFetch(blue, at, 0).r + 0.5 / 255.0;
      lit = min(int(steps) + int(fract(steps) > order), 2);
      float field = min(haze * through * left * MOST_HAZE * (0.35 + 0.65 * cloud), MOST_FOG);
      density = max(density, field);
      light = max(light, left * (haze * (0.3 + 0.5 * cloud) + shine));
    }
    if (lit > 0) {
      result = 7 + lit;
    } else if (density > texelFetch(blue, counted & ${BLUE_SIZE - 1}, 0).r) {
      result = 5 + int(light > 0.3) + int(light > 0.7);
    }
  }
  code = vec4(float(result) / 255.0, result > 4 ? fogTint : tint, 0.0, 1.0);
}`;

  // how much of each 4 x 4 block of device px the bright squares cover, the mid ones at 0.22. The
  // startup's light glows as if each square covered what one covers at ratio 2
  const GLOW_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D tiers;
uniform sampler2D palette;
uniform int pitch;
uniform int sideOf[10];
uniform float fogGlow;
out vec4 glow;

const float WHITE_GLOW = 0.55;
const float WEIGHT[10] = float[10](0.0, 0.0, 0.0, 0.22 * WHITE_GLOW, WHITE_GLOW, 0.0, 0.0, 0.0, 1.0,
  2.0);
const float FOG_COVER = 9.0 / 64.0;
const int BLOCK = ${GLOW_TEXEL_PX};

void main() {
  ivec2 block = ivec2(gl_FragCoord.xy) * BLOCK;
  ivec2 cells = textureSize(tiers, 0);
  vec3 lit = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    ivec2 cell = block / pitch + ivec2(k & 1, k >> 1);
    if (cell.x >= cells.x || cell.y >= cells.y) continue;
    ivec2 found = ivec2(texelFetch(tiers, cell, 0).rg * 255.0 + 0.5);
    int code = found.x;
    int side = sideOf[code];
    ivec2 from = cell * pitch + (pitch - side) / 2;
    ivec2 overlap = clamp(min(from + side, block + BLOCK) - max(from, block), 0, BLOCK);
    float weight = WEIGHT[code];
    if (code >= 5) weight *= fogGlow * FOG_COVER * float(pitch * pitch) / float(side * side);
    vec3 halo = texelFetch(palette, ivec2(${HALO}, found.y), 0).rgb;
    lit += weight * float(overlap.x * overlap.y) * halo;
  }
  glow = vec4(lit / float(BLOCK * BLOCK), 1.0);
}`;

  // half of a separable gaussian; each tap reads between two texels
  const BLUR_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
uniform vec2 direction;
uniform float center;
uniform vec2 taps[${MOST_TAPS}];
uniform int tapCount;
out vec4 glow;

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(source, 0));
  vec3 sum = texture(source, uv).rgb * center;
  for (int k = 0; k < ${MOST_TAPS}; k++) {
    if (k == tapCount) break;
    vec2 offset = direction * taps[k].x;
    sum += (texture(source, uv + offset).rgb + texture(source, uv - offset).rgb) * taps[k].y;
  }
  glow = vec4(sum, 1.0);
}`;

  // each device px: its cell's square or the field, plus the near glow at 0.55 and the wide at
  // 0.85. The rows above the screens' own lie over the top band: squares alone, on its black
  const SQUARE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D tiers;
uniform sampler2D near;
uniform sampler2D wide;
uniform sampler2D palette;
uniform int pitch;
uniform int sideOf[10];
uniform int above;
uniform float height;
uniform vec2 glowSpan;
out vec4 color;

const vec3 FIELD = ${vec3Of(PALETTE.field)};

void main() {
  vec2 fromTop = vec2(gl_FragCoord.x, height - gl_FragCoord.y);
  ivec2 pixel = ivec2(fromTop);
  ivec2 cell = pixel / pitch;
  ivec2 within = pixel - cell * pitch;
  ivec2 found = ivec2(texelFetch(tiers, cell, 0).rg * 255.0 + 0.5);
  int side = sideOf[found.x];
  int inset = (pitch - side) / 2;
  bool inside = all(greaterThanEqual(within, ivec2(inset)))
    && all(lessThan(within, ivec2(inset + side)));
  vec3 square = texelFetch(palette, found, 0).rgb;
  if (cell.y < above) {
    color = vec4(inside ? square : vec3(0.0), 1.0);
    return;
  }
  vec2 uv = fromTop / glowSpan;
  vec3 glow = 0.6 * texture(near, uv).rgb + 0.85 * texture(wide, uv).rgb;
  color = vec4((inside ? square : FIELD) + glow, 1.0);
}`;

  // the nearest row of the pixel-ratio table, a tie going to the higher ratio
  function table(dpr, cssWidth, fine = false) {
    let row = RATIOS[0];
    for (const candidate of RATIOS) {
      if (Math.abs(candidate.dpr - dpr) <= Math.abs(row.dpr - dpr)) row = candidate;
    }
    const sizes = cssWidth < NARROW_PX && row.narrow ? row.narrow : row.wide;
    const [pitch, dim, mid, bright] = fine ? row.fine : sizes;
    return { pitch, dim, mid, bright };
  }

  // mulberry32
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // blue-noise thresholds by void and cluster: cells are taken one at a time, each where the taken
  // ones are thinnest (a gaussian of sigma 1.5 on the torus), and a cell's threshold is its turn
  function blueNoise() {
    const REACH = 5;
    const kernel = [];
    for (let dy = -REACH; dy <= REACH; dy++) {
      for (let dx = -REACH; dx <= REACH; dx++) kernel.push(Math.exp(-(dx * dx + dy * dy) / 4.5));
    }
    const crowd = new Float32Array(BLUE_SIZE * BLUE_SIZE);
    // a trace of seeded noise decides between cells that are equally empty
    const random = seeded(64);
    for (let i = 0; i < crowd.length; i++) crowd[i] = random() * 1e-3;
    const emptiest = new Int32Array(BLUE_SIZE);
    const findEmptiest = y => {
      let best = y * BLUE_SIZE;
      for (let i = best + 1; i < (y + 1) * BLUE_SIZE; i++) {
        if (crowd[i] < crowd[best]) best = i;
      }
      emptiest[y] = best;
    };
    for (let y = 0; y < BLUE_SIZE; y++) findEmptiest(y);
    const thresholds = new Uint8Array(BLUE_SIZE * BLUE_SIZE);
    for (let turn = 0; turn < thresholds.length; turn++) {
      let taken = emptiest[0];
      for (let y = 1; y < BLUE_SIZE; y++) {
        if (crowd[emptiest[y]] < crowd[taken]) taken = emptiest[y];
      }
      thresholds[taken] = Math.floor((turn * 256) / thresholds.length);
      const tx = taken % BLUE_SIZE;
      const ty = (taken - tx) / BLUE_SIZE;
      let k = 0;
      for (let dy = -REACH; dy <= REACH; dy++) {
        const row = ((ty + dy + BLUE_SIZE) % BLUE_SIZE) * BLUE_SIZE;
        for (let dx = -REACH; dx <= REACH; dx++) {
          crowd[row + ((tx + dx + BLUE_SIZE) % BLUE_SIZE)] += kernel[k++];
        }
      }
      crowd[taken] = Infinity;
      // a row's emptiest cell changes only when this turn crowded it
      for (let dy = -REACH; dy <= REACH; dy++) {
        const y = (ty + dy + BLUE_SIZE) % BLUE_SIZE;
        const apart = Math.abs((emptiest[y] % BLUE_SIZE) - tx);
        if (Math.min(apart, BLUE_SIZE - apart) <= REACH) findEmptiest(y);
      }
    }
    return thresholds;
  }

  // a gaussian of sigma texels cut at reach texels, as pairs of taps that each read between two
  // texels through linear filtering
  function gaussian(sigma, reach) {
    const radius = Math.min(Math.ceil(3 * sigma), Math.floor(reach));
    const weight = k => (k > radius ? 0 : Math.exp(-(k * k) / (2 * sigma * sigma)));
    let total = weight(0);
    for (let k = 1; k <= radius; k++) total += 2 * weight(k);
    const taps = [];
    for (let k = 1; k <= radius; k += 2) {
      const pair = weight(k) + weight(k + 1);
      taps.push((k * weight(k) + (k + 1) * weight(k + 1)) / pair, pair / total);
    }
    return { center: weight(0) / total, taps: new Float32Array(taps), count: taps.length / 2 };
  }

  const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = a => {
    const length = Math.hypot(a[0], a[1], a[2]);
    return [a[0] / length, a[1] / length, a[2] / length];
  };

  // view matrices, column-major as WebGL takes them: a camera at eye looking at target, y up
  function lookAt(eye, target) {
    const forward = normalize(subtract(target, eye));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    // prettier-ignore
    return new Float32Array([
      right[0], up[0], -forward[0], 0,
      right[1], up[1], -forward[1], 0,
      right[2], up[2], -forward[2], 0,
      -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
    ]);
  }

  // or the mesh turned by yaw about y, seen from pitch above and distance away
  function orbit({ yawDeg, pitchDeg, distance }) {
    const cy = Math.cos(yawDeg * DEG);
    const sy = Math.sin(yawDeg * DEG);
    const cp = Math.cos(pitchDeg * DEG);
    const sp = Math.sin(pitchDeg * DEG);
    // prettier-ignore
    return new Float32Array([
      cy, sp * sy, -cp * sy, 0,
      0, cp, sp, 0,
      sy, -sp * cy, cp * cy, 0,
      0, 0, -distance, 1,
    ]);
  }

  // the center of a mesh's bounding box and the radius of a sphere around it
  function bounds(positions) {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i++) {
      low[i % 3] = Math.min(low[i % 3], positions[i]);
      high[i % 3] = Math.max(high[i % 3], positions[i]);
    }
    const center = [0, 1, 2].map(axis => (low[axis] + high[axis]) / 2);
    let radius = 0;
    for (let i = 0; i < positions.length; i += 3) {
      radius = Math.max(radius, Math.hypot(...subtract(positions.subarray(i, i + 3), center)));
    }
    return { center, radius };
  }

  let thresholds = null;

  function create(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      failIfMajorPerformanceCaveat: true,
      premultipliedAlpha: false,
    });
    if (!gl) return null;
    thresholds = thresholds || blueNoise();
    const lostListeners = new Set();
    const restoredListeners = new Set();
    const tell = listeners => listeners.forEach(listener => queueMicrotask(listener));
    let gpu = null;
    let meshes = new WeakMap();
    let layout = null;
    let lastScene = null;
    let lost = false;
    let linking = 0;
    let current = 0;
    let isReady = null;
    const ready = new Promise(resolve => (isReady = resolve));
    // a row of colors for each tint, the first of them the plain one
    const palette = new Uint8Array(4 * TINT.length * MOST_TINTS);
    tint([]);

    // tints 1 and up, each { hue, chroma } or null for the plain colors; an item or a pool names its
    // own by number
    function tint(list) {
      const rows = [
        PLAIN,
        ...list.slice(0, MOST_TINTS - 1).map(color => (color ? tinted(color) : PLAIN)),
      ];
      rows.forEach((row, y) =>
        row.forEach((rgb, x) => palette.set([...rgb, 255], 4 * (y * TINT.length + x))),
      );
      if (gpu) store(gpu.palette, TINT.length, MOST_TINTS, palette);
    }

    function compile(vertexSource, fragmentSource) {
      const linked = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertexSource],
        [gl.FRAGMENT_SHADER, fragmentSource],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(linked, shader);
      }
      gl.linkProgram(linked);
      return linked;
    }

    function program(linked) {
      if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) return null;
      const uniforms = {};
      const count = gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(linked, i).name.replace('[0]', '');
        uniforms[name] = gl.getUniformLocation(linked, name);
      }
      return { linked, uniforms };
    }

    function texture(format, filter) {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { texture: made, format };
    }

    function target(format, filter) {
      const into = texture(format, filter);
      into.framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, into.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, into.texture, 0);
      return into;
    }

    function store(into, width, height, pixels = null) {
      const [internalFormat, format, type] = into.format;
      gl.bindTexture(gl.TEXTURE_2D, into.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, pixels);
    }

    // a lost context takes every resource, so they are made again on its return. Asking for a
    // link's result before the extension or a fence says it is done would hold the page
    function build(then) {
      const compiled = {
        mesh: compile(MESH_VERTEX, MESH_FRAGMENT),
        tiers: compile(FULL_VERTEX, TIER_FRAGMENT),
        glow: compile(FULL_VERTEX, GLOW_FRAGMENT),
        blur: compile(FULL_VERTEX, BLUR_FRAGMENT),
        squares: compile(FULL_VERTEX, SQUARE_FRAGMENT),
      };
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const linked = () =>
        parallel
          ? Object.values(compiled).every(made =>
              gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR),
            )
          : gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
      const wait = () => {
        if (!linked()) {
          linking = setTimeout(wait, LINK_POLL_MS);
          return;
        }
        if (fence) gl.deleteSync(fence);
        then(resourcesOf(compiled));
      };
      linking = setTimeout(wait, LINK_POLL_MS);
    }

    function resourcesOf(compiled) {
      const programs = {};
      for (const [name, linked] of Object.entries(compiled)) {
        programs[name] = program(linked);
        if (!programs[name]) return null;
      }
      // tones want a float target; without one, 8 bits still resolve the 0.03 margin
      const floats =
        gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      const toneFormat = floats
        ? [gl.RG16F, gl.RG, gl.HALF_FLOAT]
        : [gl.RG8, gl.RG, gl.UNSIGNED_BYTE];
      const glowFormat = floats
        ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]
        : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
      const codeFormat = [gl.RG8, gl.RG, gl.UNSIGNED_BYTE];
      const resources = {
        programs,
        tones: target(toneFormat, gl.NEAREST),
        depth: gl.createRenderbuffer(),
        tiers: [target(codeFormat, gl.NEAREST), target(codeFormat, gl.NEAREST)],
        glow: target(glowFormat, gl.LINEAR),
        across: target(glowFormat, gl.LINEAR),
        near: target(glowFormat, gl.LINEAR),
        wide: target(glowFormat, gl.LINEAR),
        blue: texture([gl.R8, gl.RED, gl.UNSIGNED_BYTE], gl.NEAREST),
        palette: texture([gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], gl.NEAREST),
      };
      gl.bindFramebuffer(gl.FRAMEBUFFER, resources.tones.framebuffer);
      gl.bindRenderbuffer(gl.RENDERBUFFER, resources.depth);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        resources.depth,
      );
      store(resources.blue, BLUE_SIZE, BLUE_SIZE, thresholds);
      store(resources.palette, TINT.length, MOST_TINTS, palette);
      gl.useProgram(programs.tiers.linked);
      gl.uniform1i(programs.tiers.uniforms.previous, 1);
      gl.uniform1i(programs.tiers.uniforms.blue, 2);
      gl.useProgram(programs.squares.linked);
      gl.uniform1i(programs.squares.uniforms.near, 1);
      gl.uniform1i(programs.squares.uniforms.wide, 2);
      gl.uniform1i(programs.squares.uniforms.palette, 3);
      gl.useProgram(programs.glow.linked);
      gl.uniform1i(programs.glow.uniforms.palette, 1);
      return resources;
    }

    // sizes every target to the lattice and the glow; new storage is zeros, so no cell holds a tier
    function allocate() {
      const { cols, rows, glowWidth, glowHeight } = layout;
      store(gpu.tones, cols * SAMPLES, rows * SAMPLES);
      gl.bindRenderbuffer(gl.RENDERBUFFER, gpu.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, cols * SAMPLES, rows * SAMPLES);
      for (const tiers of gpu.tiers) store(tiers, cols, rows);
      for (const glow of [gpu.glow, gpu.across, gpu.near, gpu.wide]) {
        store(glow, glowWidth, glowHeight);
      }
    }

    // a canvas off the page gives its size, at its own ratio of pixels, and the width of the page it
    // is drawn for
    function resize(given, fine) {
      const dpr = given ? given.dpr : devicePixelRatio;
      const box = given || canvas.getBoundingClientRect();
      const across = given ? given.across : box.width;
      const width = Math.max(1, Math.round(box.width * dpr));
      const height = Math.max(1, Math.round(box.height * dpr));
      const sizes = table(dpr, across, fine);
      const { dim, mid, bright } = sizes;
      const narrow = across < NARROW_PX ? 1 : 0;
      const reach = (GLOW_REACH_CELLS * sizes.pitch) / GLOW_TEXEL_PX;
      const next = {
        ...sizes,
        dpr,
        width,
        height,
        cols: Math.ceil(width / sizes.pitch),
        rows: Math.ceil(height / sizes.pitch),
        glowWidth: Math.ceil(width / GLOW_TEXEL_PX),
        glowHeight: Math.ceil(height / GLOW_TEXEL_PX),
        sideOf: [0, 0, dim, mid, bright, dim, dim, dim, dim, mid],
        near: gaussian((NEAR_GLOW_PX[narrow] * dpr) / GLOW_TEXEL_PX, reach),
        wide: gaussian((WIDE_GLOW_PX[narrow] * dpr) / GLOW_TEXEL_PX, reach),
      };
      const resized =
        !layout || ['width', 'height', 'cols', 'rows'].some(key => next[key] !== layout[key]);
      layout = next;
      if (!resized) return;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      if (gpu && !lost) allocate();
    }

    function uploaded(mesh) {
      let found = meshes.get(mesh);
      if (found) return found;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      for (const [location, values] of [
        [0, mesh.positions],
        [1, mesh.normals],
      ]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
      }
      // a mesh in one piece leaves this at 0, its first part
      if (mesh.parts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, mesh.parts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const type = mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      found = { vao, type, count: mesh.indices.length, ...bounds(mesh.positions) };
      meshes.set(mesh, found);
      return found;
    }

    // an item's lens, framed to its rect of the tone target: x, y, w, h in cells with rows counted
    // from the top, so the lens is turned upside down
    function projection(fovDeg, near, far, x, y, w, h) {
      const { cols, rows } = layout;
      const f = 1 / Math.tan((fovDeg * DEG) / 2);
      const depth = near - far;
      // prettier-ignore
      return new Float32Array([
        (f * h) / cols, 0, 0, 0,
        0, (-f * h) / rows, 0, 0,
        1 - (2 * x + w) / cols, 1 - (2 * y + h) / rows, (far + near) / depth, -1,
        0, 0, (2 * far * near) / depth, 0,
      ]);
    }

    function cellsOf(rect) {
      const cellsPerPx = layout.dpr / layout.pitch;
      return [rect.x, rect.y, rect.w, rect.h].map(px => px * cellsPerPx);
    }

    function scissorTo([x, y, w, h], scale) {
      const left = Math.floor(x * scale);
      const top = Math.floor(y * scale);
      gl.scissor(left, top, Math.ceil((x + w) * scale) - left, Math.ceil((y + h) * scale) - top);
    }

    function drawItem(item, uniforms) {
      const mesh = uploaded(item.mesh);
      const { view: lens } = item;
      const view = lens.eye ? lookAt(lens.eye, lens.target) : orbit(lens);
      const focus = lens.eye ? Math.hypot(...subtract(lens.target, lens.eye)) : lens.distance;
      const places = item.places || HERE;
      const [cx, cy, cz] = mesh.center;
      let near = Infinity;
      let far = 0;
      for (const { at, size } of places) {
        const ahead = -(
          view[2] * (at[0] + size[0] * cx) +
          view[6] * (at[1] + size[1] * cy) +
          view[10] * (at[2] + size[2] * cz) +
          view[14]
        );
        // a part that moves can stand out of the mesh's own sphere
        const reach = (item.joints ? 1.6 : 1) * mesh.radius * Math.max(size[0], size[1], size[2]);
        near = Math.min(near, ahead - reach);
        far = Math.max(far, ahead + reach);
      }
      near = Math.max(near, far / 1000);
      const cells = cellsOf(item.rect);
      scissorTo(cells, SAMPLES);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(uniforms.view, false, view);
      gl.uniformMatrix4fv(uniforms.projection, false, projection(lens.fovDeg, near, far, ...cells));
      gl.uniform1f(uniforms.ceiling, item.ceiling ?? 1);
      gl.uniform1f(uniforms.focus, focus);
      gl.uniform1f(uniforms.tint, (item.tint || 0) / 255);
      gl.uniformMatrix4fv(uniforms.joints, false, item.joints || UNMOVED);
      gl.uniform1fv(uniforms.lights, item.lights || EVENLY);
      gl.uniform4fv(uniforms.band, item.band || NO_BAND);
      gl.uniform1f(uniforms.bandGain, item.bandGain || 0);
      gl.bindVertexArray(mesh.vao);
      for (const place of places) {
        gl.uniform3fv(uniforms.at, place.at);
        gl.uniform3fv(uniforms.size, place.size);
        gl.uniform1f(uniforms.gain, item.gain * (place.gain ?? 1));
        gl.drawElements(gl.TRIANGLES, mesh.count, mesh.type, 0);
      }
    }

    function bindTextures(...sources) {
      sources.forEach((source, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, source.texture);
      });
    }

    function blur(kernel, into) {
      const { linked, uniforms } = gpu.programs.blur;
      gl.useProgram(linked);
      gl.uniform1f(uniforms.center, kernel.center);
      gl.uniform2fv(uniforms.taps, kernel.taps);
      gl.uniform1i(uniforms.tapCount, kernel.count);
      for (const [from, to, direction] of [
        [gpu.glow, gpu.across, [1 / layout.glowWidth, 0]],
        [gpu.across, into, [0, 1 / layout.glowHeight]],
      ]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.framebuffer);
        bindTextures(from);
        gl.uniform2fv(uniforms.direction, direction);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    function draw(scene) {
      const { mesh, tiers, glow, squares } = gpu.programs;
      const codes = gpu.tiers[current];

      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.tones.framebuffer);
      gl.viewport(0, 0, layout.cols * SAMPLES, layout.rows * SAMPLES);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.SCISSOR_TEST);
      gl.useProgram(mesh.linked);
      for (const item of scene.items) drawItem(item, mesh.uniforms);
      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
      // a settled item takes no tier from the last frame: that frame's cells under it are emptied
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.tiers[1 - current].framebuffer);
      for (const item of scene.items) {
        if (!item.settled) continue;
        scissorTo(cellsOf(item.rect), 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.disable(gl.SCISSOR_TEST);

      const { fog } = scene;
      const pool = fog.pool ? [fog.pool.x, fog.pool.y, fog.pool.r] : [0, 0, -1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, codes.framebuffer);
      gl.viewport(0, 0, layout.cols, layout.rows);
      gl.useProgram(tiers.linked);
      bindTextures(gpu.tones, gpu.tiers[1 - current], gpu.blue);
      gl.uniform1f(tiers.uniforms.cellPx, layout.pitch / layout.dpr);
      gl.uniform1f(tiers.uniforms.fogAmount, fog.amount);
      gl.uniform3fv(tiers.uniforms.pool, pool);
      gl.uniform1f(tiers.uniforms.poolStretch, (fog.pool && fog.pool.stretch) || 1);
      gl.uniform1f(tiers.uniforms.poolWell, fog.well ?? 1);
      gl.uniform4fv(tiers.uniforms.poolPlace, fog.place || ORIGIN);
      gl.uniform1f(tiers.uniforms.poolSwap, fog.swap || 0);
      gl.uniform2f(tiers.uniforms.poolTint, (fog.from || 0) / 255, (fog.to || 0) / 255);
      gl.uniform1f(tiers.uniforms.fieldAmount, fog.field || 0);
      if (fog.field) {
        gl.uniform3fv(tiers.uniforms.horizon, fog.horizon);
        gl.uniform4fv(tiers.uniforms.lamp, fog.lamp);
        gl.uniform3fv(tiers.uniforms.lampLight, fog.lampLight);
        gl.uniform4fv(tiers.uniforms.feet, fog.feet);
        gl.uniform4fv(tiers.uniforms.cleared, fog.cleared || UNCLEARED);
      }
      gl.uniform1i(tiers.uniforms.above, scene.above || 0);
      gl.uniform1f(tiers.uniforms.time, fog.t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.glow.framebuffer);
      gl.viewport(0, 0, layout.glowWidth, layout.glowHeight);
      gl.useProgram(glow.linked);
      bindTextures(codes, gpu.palette);
      gl.uniform1i(glow.uniforms.pitch, layout.pitch);
      gl.uniform1iv(glow.uniforms.sideOf, layout.sideOf);
      gl.uniform1f(glow.uniforms.fogGlow, fog.glow || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      blur(layout.near, gpu.near);
      blur(layout.wide, gpu.wide);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, layout.width, layout.height);
      gl.useProgram(squares.linked);
      bindTextures(codes, gpu.near, gpu.wide, gpu.palette);
      gl.uniform1i(squares.uniforms.pitch, layout.pitch);
      gl.uniform1iv(squares.uniforms.sideOf, layout.sideOf);
      gl.uniform1i(squares.uniforms.above, scene.above || 0);
      gl.uniform1f(squares.uniforms.height, layout.height);
      gl.uniform2f(
        squares.uniforms.glowSpan,
        layout.glowWidth * GLOW_TEXEL_PX,
        layout.glowHeight * GLOW_TEXEL_PX,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      current = 1 - current;
    }

    function blank(above = 0) {
      const band = above * layout.pitch;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, layout.width, layout.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, layout.width, layout.height - band);
      gl.clearColor(...FIELD_RGB, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
    }

    // until the programs have linked a frame is the field alone, and its scene waits for them
    function frame(scene) {
      lastScene = scene;
      if (lost) return;
      if (gpu) draw(scene);
      else blank(scene.above);
    }

    // a context whose programs fail to link is as good as lost
    function start(then) {
      build(made => {
        gpu = made;
        if (!gpu) {
          lost = true;
          tell(lostListeners);
          isReady(false);
          return;
        }
        meshes = new WeakMap();
        allocate();
        if (lastScene) draw(lastScene);
        then();
      });
    }

    function contextLost(event) {
      // without this the browser never gives the context back
      event.preventDefault();
      clearTimeout(linking);
      gpu = null;
      lost = true;
      tell(lostListeners);
    }

    function contextRestored() {
      lost = false;
      blank(lastScene?.above);
      start(() => tell(restoredListeners));
    }

    canvas.addEventListener('webglcontextlost', contextLost);
    canvas.addEventListener('webglcontextrestored', contextRestored);
    resize();
    start(() => isReady(true));

    return {
      // true once the programs have linked, false where they cannot
      ready,
      tint,
      resize,
      frame,
      onLost(listener) {
        lostListeners.add(listener);
      },
      onRestored(listener) {
        restoredListeners.add(listener);
      },
      destroy() {
        canvas.removeEventListener('webglcontextlost', contextLost);
        canvas.removeEventListener('webglcontextrestored', contextRestored);
        clearTimeout(linking);
        lost = true;
        lastScene = null;
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  }

  window.LATTICE = { table, create };
})();
