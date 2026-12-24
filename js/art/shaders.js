// The art's shaders, in GLSL, and the sizes they share with passes.js, which runs them.
import { BLUE_SIZE } from './blue-noise.js';
import { FIELD, GLOW_CODE } from './palette.js';

// a cell's tone is the mean of 6 x 6 samples: one that crosses an edge moves it by less than MARGIN
// below, so a turning object does not sparkle
export const SAMPLES = 6;
export const MOST_JOINTS = 12;
export const GLOW_TEXEL_PX = 4;
const MOST_TAPS = 32;
// one for each tower of the startup
const FEET = 6;

const ITEM_VERTEX = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float part;
uniform mat4 view;
uniform mat4 projection;
uniform vec3 at;
uniform vec3 size;
uniform mat4 joints[${MOST_JOINTS}];
uniform float lights[${MOST_JOINTS}];
out vec3 viewPosition;
out vec3 viewNormal;
out vec3 restPosition;
out float light;

void main() {
  int k = int(part + 0.5);
  // a normal is as long as its corner is light. Stored in whole steps, a full one can be short of 1
  light = min(1.02 * length(normal), 1.0) * lights[k];
  restPosition = position;
  vec3 posed = (joints[k] * vec4(position, 1.0)).xyz;
  vec4 placed = view * vec4(posed * size + at, 1.0);
  viewPosition = placed.xyz;
  viewNormal = mat3(view) * ((mat3(joints[k]) * normal) / size);
  gl_Position = projection * placed;
}`;

// how light an item is: one light, a rim, and fog that thickens with depth
const TONE_FRAGMENT = `#version 300 es
precision highp float;
uniform float gain;
uniform float ceiling;
// the distance of what the lens looks at
uniform float focus;
uniform float tint;
// a band of light through the object: the way it runs, and how far along it is
uniform vec4 band;
uniform float bandGain;
// the way to the light, as the lens sees it
uniform vec3 lightFrom;
in vec3 viewPosition;
in vec3 viewNormal;
in vec3 restPosition;
in float light;
out vec4 tone;

const float BAND_WIDE = 0.1;

void main() {
  vec3 toEye = normalize(-viewPosition);
  vec3 normal = normalize(viewNormal);
  if (dot(normal, toEye) < 0.0) normal = -normal;
  float rim = pow(1.0 - dot(normal, toEye), 3.0);
  float shade = 0.16 + 0.66 * max(dot(normal, lightFrom), 0.0) + 0.45 * rim;
  float off = (dot(restPosition, band.xyz) - band.w) / BAND_WIDE;
  shade *= 1.0 + bandGain * exp(-off * off);
  float depth = clamp((length(viewPosition) / focus - 0.85) * 0.4, 0.0, 1.0);
  // never 0, which marks a sample no item covers
  float lit = max(min(shade * light * gain * pow(1.0 - depth, 3.0), ceiling), 1.0 / 255.0);
  tone = vec4(lit, tint, 0.0, 1.0);
}`;

// one triangle over the whole target
const FULL_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

// what stands in each cell, as a code and a tint: 0 for nothing, 1 to 4 for an item with no square
// or a dim, a mid or a bright one, 5 to 7 for fog, 8 and 9 for the startup's light
const CELL_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D tones;
uniform sampler2D previous;
uniform sampler2D blue;
uniform float cellPx;
uniform float time;
// rows of cells above the screen's own, which hold no fog
uniform int above;

uniform float fogAmount;
// a pool of fog, in CSS px: its center and its radius, below 0 where there is no pool
uniform vec3 pool;
// how many times wider than tall it is
uniform float poolStretch;
// how far the clear well round the object in it is open, from 0 to 1
uniform float poolWell;
// its place in the cloud and the one it moves to, with a tint at each. The cells whose blue noise
// is under poolSwap have moved
uniform vec4 poolPlace;
uniform vec2 poolTint;
uniform float poolSwap;

// the startup's fog: the horizon, the lamp behind the field, the glow round each footprint, and the
// circle that has cleared, with its edge
uniform float fieldAmount;
uniform vec3 horizon;
uniform vec4 lamp;
uniform vec3 lampLight;
uniform vec4 feet[${FEET}];
uniform vec4 cleared;
out vec4 result;

const int SAMPLES = ${SAMPLES};
const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0,
  15.0, 7.0, 13.0, 5.0);
const float MARGIN = 0.03;
// a cloud's size, and in a pool its size in radii; one drifts by in 28 s
const float CLOUD_PX = 220.0;
const float POOL_CLOUD = 0.9;
const float DRIFT_S = 28.0;
const float MOST_FOG = 0.45;
// a pool's edge wanders between these radii
const float RIM_NEAR = 0.97;
const float RIM_FAR = 1.5;
const float MOST_HAZE = 0.4;
const float EVEN_HAZE = 0.6;
// the light that a tier of the startup's squares takes, and how much the clouds vary it
const float LIGHT_STEP = 0.28;
const float LIGHT_GRAIN = 0.15;
const float FOOT_FLAT = 0.38;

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

float blueNoise(ivec2 cell) {
  return texelFetch(blue, cell & ${BLUE_SIZE - 1}, 0).r;
}

// 0 in a gap between clouds, 1 in a bank. p counts clouds, and the finer noise changes faster
float bankAt(vec2 p, float drift) {
  float cloud = 0.7 * (0.62 * valueNoise(p + vec2(drift, 0.0))
    + 0.38 * valueNoise(2.2 * p + vec2(1.5 * drift + 17.0, 17.0)))
    + 0.3 * valueNoise(4.7 * p + vec2(2.2 * drift + 29.0, 29.0));
  return smoothstep(0.38, 0.67, cloud);
}

int tierOf(float tone) {
  return int(tone >= 0.12) + int(tone >= 0.3) + int(tone >= 0.62);
}

// the tier of an item's square, dithered. Where one stood last frame it changes only past a margin
int itemTier(ivec2 cell, ivec2 counted, float tone) {
  float dithered = tone - (BAYER[(counted.y & 3) * 4 + (counted.x & 3)] / 15.0 - 0.5) * 0.1;
  int last = int(texelFetch(previous, cell, 0).r * 255.0 + 0.5);
  if (last < 1 || last > 4) return tierOf(dithered);
  return clamp(last - 1, tierOf(dithered - MARGIN), tierOf(dithered + MARGIN));
}

// the pool's cloud at p: how thick it is, how much of it reaches there, and its tint
void poolAt(vec2 p, ivec2 counted, float drift, out float bank, out float reach, inout float tint) {
  bank = 0.0;
  reach = 0.0;
  vec2 from = p - pool.xy;
  vec2 inPool = from / vec2(poolStretch, 1.0);
  float radius = max(pool.z, 0.001);
  float r = length(inPool) / radius;
  if (r >= RIM_FAR) return;
  bool moved = blueNoise(counted + ${BLUE_SIZE / 2}) < poolSwap;
  vec2 place = moved ? poolPlace.zw : poolPlace.xy;
  tint = moved ? poolTint.y : poolTint.x;
  bank = bankAt(from / (POOL_CLOUD * radius * sqrt(poolStretch)) + place, drift);
  // the edge's radius follows noise read round a circle, and reaches out under a bank
  vec2 toward = inPool / max(length(inPool), 0.001);
  float wander = 0.7 * valueNoise(1.2 * toward + place + vec2(0.5 * drift + 31.0, 31.0))
    + 0.3 * valueNoise(2.6 * toward + place + vec2(47.0, 47.0 - 0.4 * drift));
  float rim = min(mix(RIM_NEAR, RIM_FAR, wander) + 0.3 * (bank - 0.5), RIM_FAR);
  float well = mix(1.0, smoothstep(0.15, 0.85, r), poolWell);
  reach = well * (1.0 - smoothstep(rim - 0.28, rim, r));
}

// adds the startup's fog at p, where it is the thicker, and gives the tier of its light's square
int fieldAt(vec2 p, ivec2 counted, float drift, bool covered, float through, inout float density,
  inout float light) {
  float cloud = bankAt(p / CLOUD_PX, drift);
  // thin cloud clears first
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
  float field = min(haze * through * left * MOST_HAZE * (0.35 + 0.65 * cloud), MOST_FOG);
  density = max(density, field);
  light = max(light, left * (haze * (0.3 + 0.5 * cloud) + shine));
  // half a step up, so that next to no light makes no square
  float order = blueNoise(counted + ivec2(23, 41)) + 0.5 / 255.0;
  float steps = shine / LIGHT_STEP;
  return min(int(steps) + int(fract(steps) > order), 2);
}

// the code of the fog or the startup's light in a cell, or 0. While the well is closed it shows in
// an item's dark cells too, so that an unlit object cuts no hole in its cloud
int fogAt(ivec2 cell, ivec2 counted, bool covered, out float tint) {
  tint = poolTint.x;
  float through = covered ? 1.0 - poolWell : 1.0;
  if (counted.y < 0 || (fogAmount + fieldAmount) * through <= 0.0) return 0;
  vec2 p = (vec2(cell) + 0.5) * cellPx;
  float drift = time / DRIFT_S;
  float bank;
  float reach;
  if (pool.z < 0.0) {
    bank = bankAt(p / CLOUD_PX, drift);
    reach = 1.0;
  } else {
    poolAt(p, counted, drift, bank, reach, tint);
  }
  float density = min(fogAmount * through * reach * (0.03 + 0.55 * bank), MOST_FOG);
  float light = bank * reach;
  int lit = 0;
  if (fieldAmount > 0.0) lit = fieldAt(p, counted, drift, covered, through, density, light);
  if (lit > 0) return 7 + lit;
  if (density > blueNoise(counted)) return 5 + int(light > 0.3) + int(light > 0.7);
  return 0;
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  // counted from the screen's own first row, so that rows added above it change no square
  ivec2 counted = cell - ivec2(0, above);
  float tone = 0.0;
  float tint = 0.0;
  bool covered = false;
  for (int k = 0; k < SAMPLES * SAMPLES; k++) {
    vec2 value = texelFetch(tones, cell * SAMPLES + ivec2(k % SAMPLES, k / SAMPLES), 0).rg;
    tone += value.r / float(SAMPLES * SAMPLES);
    tint = max(tint, value.g);
    covered = covered || value.r > 0.5 / 255.0;
  }
  int code = covered ? 1 + itemTier(cell, counted, tone) : 0;
  if (code <= 1) {
    float fogTint;
    int fog = fogAt(cell, counted, covered, fogTint);
    if (fog > 0) {
      code = fog;
      tint = fogTint;
    }
  }
  result = vec4(float(code) / 255.0, tint, 0.0, 1.0);
}`;

// the light that squares cast on each block of device px, by how much of it they cover
const GLOW_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D cells;
uniform sampler2D palette;
uniform int pitch;
uniform int sideOf[10];
out vec4 glow;

const int BLOCK = ${GLOW_TEXEL_PX};
// by code. The startup's squares glow as if they covered as much of a cell as a dim one at ratio 2
const float WHITE_GLOW = 0.55;
const float WEIGHT[10] = float[10](0.0, 0.0, 0.0, 0.22 * WHITE_GLOW, WHITE_GLOW, 0.0, 0.0, 0.0, 1.0,
  2.0);
const float LIGHT_COVER = 9.0 / 64.0;

void main() {
  ivec2 block = ivec2(gl_FragCoord.xy) * BLOCK;
  ivec2 size = textureSize(cells, 0);
  vec3 lit = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    ivec2 cell = block / pitch + ivec2(k & 1, k >> 1);
    if (cell.x >= size.x || cell.y >= size.y) continue;
    ivec2 found = ivec2(texelFetch(cells, cell, 0).rg * 255.0 + 0.5);
    int code = found.x;
    int side = sideOf[code];
    ivec2 from = cell * pitch + (pitch - side) / 2;
    ivec2 overlap = clamp(min(from + side, block + BLOCK) - max(from, block), 0, BLOCK);
    float weight = WEIGHT[code];
    if (code >= 8) weight *= LIGHT_COVER * float(pitch * pitch) / float(side * side);
    vec3 halo = texelFetch(palette, ivec2(${GLOW_CODE}, found.y), 0).rgb;
    lit += weight * float(overlap.x * overlap.y) * halo;
  }
  glow = vec4(lit / float(BLOCK * BLOCK), 1.0);
}`;

// a gaussian in one direction. Each tap is an offset and a weight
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
  for (int k = 0; k < tapCount; k++) {
    vec2 offset = direction * taps[k].x;
    sum += (texture(source, uv + offset).rgb + texture(source, uv - offset).rgb) * taps[k].y;
  }
  glow = vec4(sum, 1.0);
}`;

// each device px: its cell's square or the field, and the glow. The rows above the screen's own lie
// over the page's black top band, and have squares alone
const SQUARE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D cells;
uniform sampler2D near;
uniform sampler2D wide;
uniform sampler2D palette;
uniform int pitch;
uniform int sideOf[10];
uniform int above;
uniform float height;
out vec4 color;

const vec3 FIELD = vec3(${FIELD.join(', ')}) / 255.0;

void main() {
  vec2 fromTop = vec2(gl_FragCoord.x, height - gl_FragCoord.y);
  ivec2 pixel = ivec2(fromTop);
  ivec2 cell = pixel / pitch;
  ivec2 within = pixel - cell * pitch;
  ivec2 found = ivec2(texelFetch(cells, cell, 0).rg * 255.0 + 0.5);
  int side = sideOf[found.x];
  int inset = (pitch - side) / 2;
  bool inside = all(greaterThanEqual(within, ivec2(inset)))
    && all(lessThan(within, ivec2(inset + side)));
  vec3 square = texelFetch(palette, found, 0).rgb;
  if (cell.y < above) {
    color = vec4(inside ? square : vec3(0.0), 1.0);
    return;
  }
  vec2 uv = fromTop / vec2(textureSize(near, 0) * ${GLOW_TEXEL_PX});
  vec3 glow = 0.6 * texture(near, uv).rgb + 0.85 * texture(wide, uv).rgb;
  color = vec4((inside ? square : FIELD) + glow, 1.0);
}`;

export const SHADERS = {
  tones: [ITEM_VERTEX, TONE_FRAGMENT],
  cells: [FULL_VERTEX, CELL_FRAGMENT],
  glow: [FULL_VERTEX, GLOW_FRAGMENT],
  blur: [FULL_VERTEX, BLUR_FRAGMENT],
  squares: [FULL_VERTEX, SQUARE_FRAGMENT],
};

// a square on its way (flight.js), as one point of the cells' texture. It leaves in its own time,
// goes round the middle of what it was a part of, and takes its new look halfway
const FLIGHT_VERTEX = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 way;
layout(location = 1) in uvec4 looks;
uniform vec2 grid;
uniform vec2 middle;
uniform float t;
flat out vec2 cell;

// the share of the flight that the last square waits
const float WAITS = 0.3;
// how far a square swings round the middle, in radians, and out from it, as a share
const float ROUND = 0.35;
const float OUT = 0.17;

float hash(uint n) {
  n = (n ^ (n >> 15u)) * 2246822519u;
  n = (n ^ (n >> 13u)) * 3266489917u;
  return float(n ^ (n >> 16u)) / 4294967295.0;
}

void main() {
  float s = clamp((t - WAITS * hash(uint(gl_VertexID))) / (1.0 - WAITS), 0.0, 1.0);
  float air = sin(3.14159265 * s);
  vec2 at = mix(way.xy, way.zw, s * s * (3.0 - 2.0 * s)) - middle;
  float turn = ROUND * air;
  at = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
  at = middle + at * (1.0 + OUT * (0.3 + hash(uint(gl_VertexID) + 7919u)) * air);
  uvec2 look = s < 0.5 ? looks.xy : looks.zw;
  // fog goes out early
  if (looks.z == 0u && s > 0.2) look = uvec2(0u);
  float code = float(look.x);
  // a mid or a bright square is a tier down at its fastest
  if ((look.x == 3u || look.x == 4u) && s > 0.3 && s < 0.7) code -= 1.0;
  cell = vec2(code, float(look.y)) / 255.0;
  // a square that is out is put outside the picture
  vec2 put = look.x == 0u ? vec2(-2.0) : floor(at + 0.5) + 0.5;
  gl_Position = vec4(put / grid * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}`;

const FLIGHT_FRAGMENT = `#version 300 es
precision highp float;
flat in vec2 cell;
out vec4 result;

void main() {
  result = vec4(cell, 0.0, 1.0);
}`;

// not one of SHADERS: lattice.js links it later, so that the first picture does not wait for it
export const FLIGHT = [FLIGHT_VERTEX, FLIGHT_FRAGMENT];
