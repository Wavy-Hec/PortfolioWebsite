// The fold's fighter: one figure drawn as squares of light on one lattice, lit by the moon behind
// him. js/fighter-hector.js registers the figure; this file poses it, samples it onto the lattice
// and runs the stage. Nothing is drawn while nothing moves.
(() => {
  'use strict';
  const DEG = Math.PI / 180;
  const FPS = 30;
  const GRAVITY = 9.81;

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }
  function sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }
  function along(a, d, s) {
    return [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
  }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }
  function len(a) {
    return Math.hypot(a[0], a[1], a[2]);
  }
  function unit(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = t => t * t * (3 - 2 * t);
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // x runs toward the board on the right, y up, z toward the viewer, in metres from his mark on the
  // floor. A body frame is its right, up and forward after a turn about the vertical (0 faces the
  // board, 90 the viewer), a lean toward the viewer and a tilt in the picture plane (positive
  // toward the board).
  function frame(yaw, lean, tilt) {
    const cy = Math.cos(yaw * DEG);
    const sy = Math.sin(yaw * DEG);
    const cl = Math.cos(lean * DEG);
    const sl = Math.sin(lean * DEG);
    const ct = Math.cos(tilt * DEG);
    const st = Math.sin(tilt * DEG);
    const turn = (x, y, z) => {
      const y1 = y * cl - z * sl;
      const z1 = y * sl + z * cl;
      return [x * ct + y1 * st, -x * st + y1 * ct, z1];
    };
    return { r: turn(-sy, 0, cy), u: turn(0, 1, 0), f: turn(cy, 0, sy) };
  }
  function place(o, F, p) {
    return [
      o[0] + F.r[0] * p[0] + F.u[0] * p[1] + F.f[0] * p[2],
      o[1] + F.r[1] * p[0] + F.u[1] * p[1] + F.f[1] * p[2],
      o[2] + F.r[2] * p[0] + F.u[2] * p[1] + F.f[2] * p[2],
    ];
  }
  // a turn in the picture plane, positive toward the board
  function spun(p, deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    return [p[0] * c + p[1] * s, -p[0] * s + p[1] * c, p[2]];
  }
  // the middle joint of a two-bone limb, bent toward the pole
  function bend(root, target, l1, l2, pole) {
    let d = sub(target, root);
    let dist = len(d);
    const reach = (l1 + l2) * 0.998;
    if (dist > reach) {
      d = [(d[0] * reach) / dist, (d[1] * reach) / dist, (d[2] * reach) / dist];
      dist = reach;
    }
    const dir = [d[0] / dist, d[1] / dist, d[2] / dist];
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const side = unit(along(pole, dir, -dot(pole, dir)));
    return [along(along(root, dir, a), side, h), add(root, d)];
  }
  const planted = (p, toe) => ({ p, toe, held: false });
  const carried = (p, toe) => ({ p, toe, held: true });
  // a planted foot turned on its ball to a new toe: the ball stays where the foot it turned from had it
  const pivoted = (foot, toe) => ({ from: foot, toe, held: false });
  const pose = (base, change) => ({ ...base, ...change });

  // materials: three tones of one hue, how much of it the body shows unlit by the rim (base), how
  // much the rim adds, how much it glows. Id 0 is nothing.
  const MATERIALS = [null];
  // a look is a colour as the eye sees it: two materials of the same colour are one look
  const LOOKS = new Map();
  const lookOf = hex => {
    if (!LOOKS.has(hex)) LOOKS.set(hex, LOOKS.size + 1);
    return LOOKS.get(hex);
  };
  function materials(spec) {
    const ids = {};
    for (const name of Object.keys(spec)) {
      const m = { rim: 1, glow: 1, line: true, ...spec[name] };
      m.fills = [null, m.dim, m.mid, m.bright];
      m.looks = m.fills.map(hex => (hex ? lookOf(hex) : 0));
      m.rgb = m.fills.map(hex =>
        hex ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) : null,
      );
      ids[name] = MATERIALS.length;
      MATERIALS.push(m);
    }
    return ids;
  }
  const OWN = materials({
    wood: { dim: '#5f5b55', mid: '#aaa49a', bright: '#e9e5dc', base: 1.4, rim: 0.9, glow: 0.5 },
    ground: { dim: '#3a3936', mid: '#5f5e5b', bright: '#aba9a4', base: 0, glow: 0 },
  });

  // the skeleton: a pose gives the pelvis, the trunk's angles, where the head looks, where the
  // ankles are (planted on the floor, or carried by the pelvis) and where the hands are on the chest
  function solve(p, def) {
    const size = def.size;
    const tilt = p.tilt + p.spin;
    const P = frame(p.yaw, p.lean, tilt);
    const C = frame(p.yaw + p.twist, p.lean, tilt + p.curl);
    const pelvis = p.root;
    const waist = along(pelvis, P.u, size.spine * 0.42);
    const chest = along(waist, C.u, size.spine * 0.58);
    const headYaw = p.look[0];
    const H = frame(
      headYaw,
      p.lean * 0.5 - p.look[1] * Math.sin(headYaw * DEG),
      (p.tilt + p.curl) * 0.5 + p.spin - p.look[1] * Math.cos(headYaw * DEG),
    );
    const head = along(along(chest, C.u, size.neck), H.u, 0.1);
    const j = { P, C, H, pelvis, waist, chest, head };
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? -1 : 1;
      const shoulder = place(chest, C, [sign * size.shoulder, -0.035, 0]);
      const hand = place(chest, C, p['hand' + side]);
      const elbowPole = place([0, 0, 0], C, p['elbow' + side]);
      const arm = bend(shoulder, hand, size.upperArm, size.forearm, elbowPole);
      j['shoulder' + side] = shoulder;
      j['elbow' + side] = arm[0];
      j['hand' + side] = arm[1];
      const hip = place(pelvis, P, [sign * size.hip, -0.02, 0]);
      const foot = p['foot' + side];
      const leg = bend(hip, foot.at, size.thigh, size.shin, p['knee' + side]);
      j['hip' + side] = hip;
      j['knee' + side] = leg[0];
      j['ankle' + side] = leg[1];
      j['toe' + side] = unit(foot.toe);
    }
    if (def.points) def.points(j);
    return j;
  }

  // between two keys every number and vector runs straight. A foot on the floor at both keys keeps
  // its ball (the figure's size.ball along the toe from the ankle) on a straight line and turns
  // about it, so a foot that keeps its place turns on its ball; one that changes its place steps,
  // and a foot leaving the floor or coming down to it lifts clear of it on the way. A pose already
  // in the world (a frame the stage showed) has its feet `at` a point, `held` when off the floor
  let ballM = 0.12;
  const ballOf = (ankle, toe) => along(ankle, unit(toe), ballM);
  const ankleOf = foot =>
    foot.from ? along(ballOf(ankleOf(foot.from), foot.from.toe), unit(foot.toe), -ballM) : foot.p;
  const footAt = (foot, root, spin) => (foot.held ? add(root, spun(foot.p, spin)) : ankleOf(foot));
  const lift = (s, from, to) => Math.sin(Math.PI * s) * Math.min(0.07, len(sub(to, from)) * 0.3);
  function between(a, b, s, root) {
    const out = { root };
    for (const k in a) {
      if (k === 'root' || k === 'footL' || k === 'footR') continue;
      const x = a[k];
      const y = b[k] === undefined ? x : b[k];
      if (typeof x === 'number') out[k] = x + (y - x) * s;
      else if (Array.isArray(x)) out[k] = x.map((v, i) => v + (y[i] - v) * s);
      else out[k] = s < 1 ? x : y;
    }
    const spin = out.spin || 0;
    const turned = (foot, v) => (foot.held ? spun(v, spin) : v);
    for (const side of ['L', 'R']) {
      const fa = a['foot' + side];
      const fb = b['foot' + side];
      const from = fa.at || footAt(fa, root, spin);
      const to = fb.at || footAt(fb, root, spin);
      const toeA = fa.at ? fa.toe : turned(fa, fa.toe);
      const toeB = fb.at ? fb.toe : turned(fb, fb.toe);
      const toe = mix(toeA, toeB, s);
      const down = fa.held === false && fb.held === false;
      let at;
      if (down) {
        const ballA = ballOf(from, toeA);
        const ballB = ballOf(to, toeB);
        const ball = mix(ballA, ballB, s);
        ball[1] += lift(s, ballA, ballB);
        at = along(ball, unit(toe), -ballM);
      } else {
        at = mix(from, to, s);
        if (fa.held === false || fb.held === false) at[1] += lift(s, from, to);
      }
      const kneeA = fa.at ? a['knee' + side] : turned(fa, a['knee' + side]);
      const kneeB = fb.at ? b['knee' + side] : turned(fb, b['knee' + side]);
      out['foot' + side] = { at, toe, held: !down };
      out['knee' + side] = mix(kneeA, kneeB, s);
    }
    return out;
  }
  // whether two poses are the same body, wherever its root is
  function sameBody(a, b) {
    for (const k in a) {
      const x = a[k];
      const y = b[k];
      if (k === 'root') continue;
      if (typeof x === 'number') {
        if (x !== y) return false;
      } else if (Array.isArray(x)) {
        if (x.some((v, i) => v !== y[i])) return false;
      } else {
        if (x.held !== y.held || x.toe.some((v, i) => v !== y.toe[i])) return false;
        // a foot off the floor goes where the root goes
        for (let i = 0; i < 3; i++) {
          const off = x.held ? a.root[i] - b.root[i] : 0;
          if (Math.abs(x.at[i] - y.at[i] - off) > 1e-9) return false;
        }
      }
    }
    return true;
  }
  const EASE = {
    lin: t => t,
    in: t => t * t,
    out: t => 1 - (1 - t) * (1 - t),
    io: smooth,
    snap: t => 1 - (1 - t) * (1 - t) * (1 - t),
  };

  // a clip is a frame table at 30 fps: keys of [frame, pose, ease], a new pose every 1, 2 or 3
  // frames from each entry of steps, the root on a parabola between the keys at air[0] and
  // air[1], and a freeze after contact in which nothing of the figure moves
  const frozenAt = (clip, f) => clip.freeze && f >= clip.freeze[0] && f <= clip.freeze[1];
  // the clock that gravity sees: it stops through the freeze
  function liveFrame(clip, f) {
    if (!clip.freeze || f < clip.freeze[0]) return f;
    if (f <= clip.freeze[1]) return clip.freeze[0] - 1;
    return f - (clip.freeze[1] - clip.freeze[0] + 1);
  }
  function poseFrame(clip, f) {
    let from = 0;
    let every = 1;
    for (const [at, n] of clip.steps || []) {
      if (f >= at) {
        from = at;
        every = n;
      }
    }
    if (frozenAt(clip, f)) return clip.freeze[0] - 1;
    return from + Math.floor((f - from) / every) * every;
  }
  // a new pose every 1, 2 or 3 frames at this frame of a clip
  function stepAt(clip, f) {
    let every = 1;
    for (const [at, n] of clip.steps || []) if (f >= at) every = n;
    return every;
  }
  // in the air the root runs straight from the take-off key to the touchdown key, raised by the arc
  const airborne = (clip, f) => clip.air && f > clip.air[0] && f < clip.air[1];
  function arcAt(clip, f) {
    const t0 = liveFrame(clip, clip.air[0]) / FPS;
    const t1 = liveFrame(clip, clip.air[1]) / FPS;
    const t = liveFrame(clip, f) / FPS;
    return [(t - t0) / (t1 - t0), 0.5 * GRAVITY * (t - t0) * (t1 - t)];
  }
  function sampleClip(clip, f, start) {
    const keys = clip.keys;
    const fp = Math.min(poseFrame(clip, f), keys[keys.length - 1][0]);
    let i = 0;
    while (i < keys.length - 2 && fp >= keys[i + 1][0]) i++;
    const a = i === 0 ? start : keys[i][1];
    const b = keys[i + 1][1];
    const span = keys[i + 1][0] - keys[i][0];
    const s = EASE[keys[i + 1][2] || 'lin'](clamp((fp - keys[i][0]) / span, 0, 1));
    let root = mix(a.root, b.root, s);
    if (airborne(clip, f)) {
      const up = keys.find(k => k[0] === clip.air[0])[1].root;
      const down = keys.find(k => k[0] === clip.air[1])[1].root;
      const [u, lift] = arcAt(clip, f);
      root = mix(up, down, u);
      root[1] += lift;
    }
    return between(a, b, s, root);
  }
  // the striking foot's keys from aim[0] to aim[1] follow the board to where it is held
  function aimed(clip, at) {
    const dx = at[0] - clip.board[0];
    const dy = at[1] - clip.board[1];
    if (!dx && !dy) return clip;
    const keys = clip.keys.map(key => {
      if (key[0] < clip.aim[0] || key[0] > clip.aim[1]) return key;
      const foot = key[1][clip.foot];
      const p = [foot.p[0] + dx, foot.p[1] + dy, foot.p[2]];
      return [key[0], pose(key[1], { [clip.foot]: carried(p, foot.toe) }), key[2]];
    });
    return { ...clip, keys };
  }

  // loose parts: a chain of links hung from a point on the body. Each link follows where its anchor
  // was some frames ago (the lag grows from the first link to the last) on a damped spring, whose
  // damping sets the overshoot and whose settle sets how many frames it takes to come to rest;
  // gain pushes the swing past life
  function newChain(spec) {
    const zeta = spec.damping;
    const omega = 4 / (zeta * (spec.settle / FPS));
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const count = spec.links + 1;
    return {
      spec,
      count,
      zw: zeta * omega,
      wd,
      decay: Math.exp((-zeta * omega) / FPS),
      cos: Math.cos(wd / FPS),
      sin: Math.sin(wd / FPS),
      history: [],
      x: new Float32Array(count * 3),
      v: new Float32Array(count * 3),
      goal: null,
      nodes: null,
      still: 0,
    };
  }
  const HISTORY = 12;
  // a loose part this close to where it hangs is put there, so it does not creep a cell at a time
  let restWithinM = 0;
  function lagged(history, lag) {
    const i = Math.min(history.length - 1, Math.floor(lag));
    const k = Math.min(history.length - 1, i + 1);
    return mix(history[i], history[k], lag - Math.floor(lag));
  }
  function stepChain(c, anchor, hang) {
    const { spec, count } = c;
    c.history.unshift(anchor);
    if (c.history.length > HISTORY) c.history.length = HISTORY;
    if (!c.goal) {
      c.goal = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) c.goal[i * 3 + k] = anchor[k] + hang[k] * i * spec.length;
      }
    }
    let moving = 0;
    const nodes = [anchor];
    for (let i = 1; i < count; i++) {
      const back = lagged(
        c.history,
        lerp(spec.lag[0], spec.lag[1], count > 2 ? (i - 1) / (count - 2) : 0),
      );
      const node = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const n = i * 3 + k;
        const goal = back[k] + hang[k] * i * spec.length;
        // where the link was, measured from where it now wants to be
        const x0 = c.x[n] + c.goal[n] - goal;
        const v0 = c.v[n];
        const B = (v0 + c.zw * x0) / c.wd;
        const along0 = x0 * c.cos + B * c.sin;
        const x1 = c.decay * along0;
        c.v[n] = c.decay * (-c.zw * along0 + c.wd * (B * c.cos - x0 * c.sin));
        c.x[n] = x1;
        c.goal[n] = goal;
        moving = Math.max(
          moving,
          Math.abs(x1) + Math.abs(goal - anchor[k] - hang[k] * i * spec.length),
        );
        const rest = anchor[k] + hang[k] * i * spec.length;
        node[k] = rest + (goal + x1 - rest) * spec.gain;
      }
      nodes.push(node);
    }
    // links keep their length, a loose point stays within its reach, nothing hangs through the floor
    for (let i = 1; i < count; i++) {
      if (spec.length > 0) {
        const d = sub(nodes[i], nodes[i - 1]);
        nodes[i] = along(nodes[i - 1], d, spec.length / (len(d) || 1e-6));
      } else if (spec.reach) {
        const d = sub(nodes[i], anchor);
        const l = len(d);
        if (l > spec.reach) nodes[i] = along(anchor, d, spec.reach / l);
      }
      if (nodes[i][1] < 0.012) nodes[i][1] = 0.012;
    }
    if (moving < restWithinM) {
      for (let i = 1; i < count; i++) nodes[i] = along(anchor, hang, i * spec.length);
      c.x.fill(0);
      c.v.fill(0);
      moving = 0;
    }
    c.nodes = nodes;
    c.still = moving < 2e-4 ? c.still + 1 : 0;
  }
  function newLoose(def) {
    const out = {};
    for (const [name, spec] of Object.entries(def.loose)) out[name] = newChain(spec);
    return out;
  }
  const DOWN = [0, -1, 0];
  function stepLoose(parts, j) {
    for (const part of Object.values(parts)) {
      stepChain(part, part.spec.anchor(j), part.spec.hang ? part.spec.hang(j) : DOWN);
    }
  }
  const looseStill = parts => Object.values(parts).every(part => part.still > 2);

  // a clip as the stage plays it, up to one frame: the pose, the joints and the loose parts
  function restOf(def, look) {
    const rest = look ? pose(def.rest, { look }) : def.rest;
    return between(rest, rest, 0, rest.root);
  }
  function play(def, clip, frame, at) {
    const shown = at && clip.board ? aimed(clip, at) : clip;
    const start = restOf(def);
    const loose = newLoose(def);
    let joints = solve(start, def);
    for (let i = 0; i < 4; i++) stepLoose(loose, joints);
    let p = start;
    for (let f = 1; f <= frame; f++) {
      p = sampleClip(shown, f, start);
      joints = solve(p, def);
      if (!frozenAt(shown, f)) stepLoose(loose, joints);
    }
    return { pose: p, joints, loose };
  }

  let figure = null;
  let registered = null;
  function register(def) {
    figure = def;
    ballM = def.size.ball || 0.12;
    if (registered) registered();
  }
  window.SumiFighter = {
    register,
    materials,
    kit: {
      DEG,
      FPS,
      GRAVITY,
      add,
      sub,
      along,
      mix,
      dot,
      len,
      unit,
      lerp,
      clamp,
      smooth,
      rng,
      frame,
      place,
      spun,
      bend,
      planted,
      carried,
      pivoted,
      pose,
      solve,
      play,
    },
  };

  // the stage
  const hero = document.querySelector('.hero');
  const ring = hero && hero.querySelector('.ring');
  if (!ring) return;
  const S = window.SUMI;
  const canvas = ring.querySelector('canvas.fighter');
  const glowCanvas = ring.querySelector('canvas.glow');
  const moon = hero.querySelector('canvas.moon');
  const floorLine = ring.querySelector('.floor');
  const deck = ring.querySelector('.deck');
  const kickButtons = [...deck.querySelectorAll('.kick')];
  const pauseButton = deck.querySelector('.pause');
  const said = ring.querySelector('.said');
  const ctx = canvas.getContext('2d');

  const STAGE_M = 2.5; // the floor line's length
  const MARK_M = 0.95; // where he stands, from the floor line's left end
  const ROWS_PER_M = 120 / 1.75; // a figure 1.75 m tall is 120 rows of squares
  const PITCH_CSS = [3, 5];
  const SIDES = [0.41, 0.63, 0.85]; // a dim, mid and bright square, as fractions of the pitch
  const TONE_AT = [0.12, 0.3, 0.62]; // the tone at which a cell turns dim, mid and bright
  // a lit cell keeps last frame's tier this close to a boundary; the step from unlit to dim is left
  // to the dither, so nothing is held dark because it was dark
  const TONE_BAND = 0.054;
  const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    v => (v / 15 - 0.5) * 0.1,
  );
  // the moon models the body from the right and above: a surface turned toward it is lit from
  // n.l = LIT_FROM to fully at LIT_TO; one turned away keeps WRAP_FLOOR of its tone
  const WRAP_FLOOR = 0.12;
  const LIT_FROM = -0.7;
  const LIT_TO = 0.6;
  const SHADE = 0.25; // a cell beside a nearer part
  const NEAR_M = 0.045;
  const RIM_CUT = 0.2;
  // the rim's light reaches a cell or two in from the outline that faces the moon
  const RIM_REACH = [0.22, 0.12];
  const SEAM_CELLS = [9, 2]; // the rim breaks for 2 cells in every 9 along a surface
  const HOLD_CELLS = 2; // the one-frame hold reaches this far from what he paints now
  // the glow: the lit cells' light near them (a quarter of the lattice, stretched) and wide (an eighth,
  // blurred), weighted against the reference's falloff; a mid square gives GLOW_MID of a bright one's
  const GLOW_WEIGHTS = [0.55, 0.85];
  const GLOW_GAIN = 1;
  const GLOW_MID = 0.22;
  const GLOW_REACH_CELLS = 26;
  const SMEAR_CELLS = 15;
  const SMEAR_ALPHA = 0.1;
  const STREAK_START = 0.6;
  const STREAK_FADE = 0.62;
  const STREAK_GONE = 0.15;
  const STREAK_STEPS = 4;
  const STREAK_ALPHA = [0.6, 0.37, 0.23];
  const SUMI = '#141416';
  const PAPER = [233, 231, 226];
  // toward the moon: behind, above and to the right; the side light only models the body
  const MOON = unit([0.42, 0.62, -0.66]);
  const SIDE_LIGHT = unit([0.62, 0.7, -0.1]);
  const MOON_X = MOON[0] / Math.hypot(MOON[0], MOON[1]);
  const MOON_Y = MOON[1] / Math.hypot(MOON[0], MOON[1]);
  // the figure's memory of its cells reaches this far from its mark: behind, ahead, below, above
  const MEMORY_M = [1.4, 2.0, 0.4, 2.6];
  const BOARD_SIDE_M = 0.3;
  // no corner of a half is farther than this from its centre
  const HALF_REACH_M = 0.19;
  const BOARD_BEHIND_M = 1;
  const BOARD_GAP_M = 0.03;
  // a level split opens round the striking leg: each half a cell clear of his outline, tipped
  const OPEN_CELLS = 1;
  const TIP_DEG = 5;
  const BOARD_PART = 250;
  // where he crosses the moon, a dark ring of this many cells keeps him off its dots
  const HALO_CELLS = 2;
  const SETTLE_FRAMES = 4;
  const LOOK_STEP_DEG = 4;
  const BOW_DELAY_MS = 700;
  const BOW_KEY = 'sumi-bowed';
  const PAUSE_KEY = 'sumi-paused';

  // the lattice: pitch, cells and the sample buffer behind them, in device pixels
  let dpr = 1;
  let pitch = 4;
  let cellsPerM = 70;
  let cols = 0;
  let rows = 0;
  let markCell = 0;
  let floorCell = 0;
  // the moon's middle and reach in cells
  let moonX = 0;
  let moonY = 0;
  let moonR = 0;
  let sideOf = [0, 0, 0, 0];
  let towardMoon = [0, 0];
  let insetOf = [0, 0, 0, 0];
  let depth;
  let mat;
  let part;
  let normal;
  let seamOf;
  let cellMat;
  let cellPart;
  let cellDepth;
  let cellWrap;
  let cellSeam;
  let covers;
  let tier;
  let keyOf;
  let order;
  let memState;
  let memStateBefore;
  let memCover;
  let memStamp;
  let memTrue;
  let renders = 0;
  let MW = 0;
  let MH = 0;
  let MEMORY_X = 0;
  let MEMORY_Y = 0;
  let streak;
  let floorTier;
  let glowW = 0;
  let glowH = 0;
  let glowSrc;
  let eighthW = 0;
  let eighthH = 0;
  let eighthA;
  let eighthB;
  let glowCtx;
  let glowImage;
  let smearGlow;
  let glowColA;
  let glowColB;
  let glowColT;
  let changed;
  let drawnCode;
  const box = () => ({ x0: 1e9, y0: 1e9, x1: -1, y1: -1 });
  let touched = box();
  let lastContent = box();
  let streakBox = box();
  let lastStreak = box();
  let lastGlow = box();
  const grow = (b, x0, y0, x1, y1) => {
    if (x0 < b.x0) b.x0 = x0;
    if (y0 < b.y0) b.y0 = y0;
    if (x1 > b.x1) b.x1 = x1;
    if (y1 > b.y1) b.y1 = y1;
  };
  const isEmpty = b => b.x1 < 0;
  // the samples each row of solids touched, so the painter clears only what it wrote
  let rowLo;
  let rowHi;
  // each cell's column and row
  let colOf;
  let rowOf;
  // each visited cell's place in his memory this frame (-1 outside it)
  let memAt;
  // the cells a frame visits, each list in reading order: those painted now, those covered in the
  // last frame drawn (and the rise of his grid then), the same moved with his grid, those to visit,
  // and those this frame leaves covered
  let nowCells;
  let nowCount = 0;
  let lastCells;
  let lastCount = 0;
  let lastRise = 0;
  let lastRun = 0;
  let movedCells;
  let movedCount = 0;
  let beforeCells;
  let beforeCount = 0;
  let visit;
  let visitCount = 0;
  let shownCells;
  let shownCount = 0;
  // the halo's cells now and in the frame before, and the stamp that marks a cell as halo now
  let haloStamp;
  let haloFrame = 1;
  let haloCells;
  let haloCount = 0;
  let lastHalo;
  let lastHaloCount = 0;

  function mark(x0, y0, x1, y1) {
    grow(touched, x0, y0, x1, y1);
    for (let y = y0; y <= y1; y++) {
      if (x0 < rowLo[y]) rowLo[y] = x0;
      if (x1 > rowHi[y]) rowHi[y] = x1;
    }
  }

  function layout() {
    // back to the stylesheet's box, then onto whole device pixels so every square stays sharp
    for (const c of [canvas, glowCanvas]) {
      c.style.width = '';
      c.style.height = '';
      c.style.transform = '';
    }
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const metre = floorLine.offsetWidth / STAGE_M;
    if (!w || !h || !metre) return false;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const want = clamp(metre / ROWS_PER_M, PITCH_CSS[0], PITCH_CSS[1]);
    pitch = Math.max(2, Math.round(want * dpr));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = canvas.width / dpr + 'px';
    canvas.style.height = canvas.height / dpr + 'px';
    const at = canvas.getBoundingClientRect();
    const shiftX = Math.round(at.left * dpr) / dpr - at.left;
    const shiftY = Math.round(at.top * dpr) / dpr - at.top;
    if (shiftX || shiftY) canvas.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
    cellsPerM = (metre * dpr) / pitch;
    draw.cell = hasher.cell = 1 / cellsPerM;
    restWithinM = 0.5 / cellsPerM;
    cols = Math.ceil(canvas.width / pitch);
    rows = Math.ceil(canvas.height / pitch);
    const cb = canvas.getBoundingClientRect();
    const fb = floorLine.getBoundingClientRect();
    markCell = Math.round(((fb.left - cb.left + MARK_M * metre) * dpr) / pitch);
    floorCell = Math.round(((fb.top - cb.top) * dpr) / pitch);
    const mb = moon.getBoundingClientRect();
    moonX = ((mb.left + mb.width / 2 - cb.left) * dpr) / pitch;
    moonY = ((mb.top + mb.height / 2 - cb.top) * dpr) / pitch;
    moonR = ((mb.width / 2) * dpr) / pitch + HALO_CELLS + 1;
    // three sizes of whole device pixels, never touching; on a small pitch the dim square keeps half
    const big = Math.min(pitch - 1, Math.round(SIDES[2] * pitch));
    let midSide = Math.max(1, Math.min(big - 1, Math.round(SIDES[1] * pitch)));
    let small = Math.max(1, Math.min(midSide - 1, Math.round(SIDES[0] * pitch)));
    if (want <= PITCH_CSS[0]) small = Math.max(small, Math.min(midSide - 1, Math.round(pitch / 2)));
    // on four device pixels or fewer a square of one pixel is lost: the dim square keeps half the
    // pitch and the mid square takes the bright one's size
    if (pitch <= 4) {
      small = Math.max(small, Math.round(pitch / 2));
      midSide = big;
    }
    sideOf = [0, small, midSide, big];
    // two and three cells toward the moon, as offsets in the cell arrays
    towardMoon = [2, 3].map(k => -Math.round(k * MOON_Y) * cols + Math.round(k * MOON_X));
    insetOf = sideOf.map(s => Math.floor((pitch - s) / 2));
    depth = new Float32Array(cols * rows).fill(-1e9);
    mat = new Uint8Array(cols * rows);
    part = new Uint8Array(cols * rows);
    normal = new Int8Array(cols * rows * 3);
    seamOf = new Uint16Array(cols * rows);
    const n = cols * rows;
    cellMat = new Uint8Array(n);
    cellPart = new Uint8Array(n);
    cellDepth = new Float32Array(n);
    cellWrap = new Float32Array(n);
    cellSeam = new Uint16Array(n);
    covers = new Uint8Array(n);
    rowLo = new Int32Array(rows).fill(1e9);
    rowHi = new Int32Array(rows).fill(-1);
    colOf = new Uint16Array(n);
    rowOf = new Uint16Array(n);
    memAt = new Int32Array(n);
    for (let c = 0; c < n; c++) {
      rowOf[c] = (c / cols) | 0;
      colOf[c] = c - rowOf[c] * cols;
    }
    nowCells = new Int32Array(n);
    lastCells = new Int32Array(n);
    movedCells = new Int32Array(n);
    beforeCells = new Int32Array(n);
    visit = new Int32Array(n);
    shownCells = new Int32Array(n);
    haloStamp = new Uint16Array(n);
    haloCells = new Int32Array(n);
    lastHalo = new Int32Array(n);
    haloCount = 0;
    lastHaloCount = 0;
    nowCount = 0;
    lastCount = 0;
    lastRise = 0;
    lastRun = 0;
    visitCount = 0;
    shownCount = 0;
    tier = new Uint8Array(n);
    keyOf = new Uint16Array(n);
    order = new Int32Array(n);
    streak = new Float32Array(n);
    MW = Math.ceil((MEMORY_M[0] + MEMORY_M[1]) * cellsPerM);
    MH = Math.ceil((MEMORY_M[2] + MEMORY_M[3]) * cellsPerM);
    MEMORY_X = Math.round(MEMORY_M[0] * cellsPerM);
    MEMORY_Y = Math.round(MEMORY_M[3] * cellsPerM);
    memState = new Uint16Array(MW * MH);
    memStateBefore = new Uint16Array(MW * MH);
    memCover = new Uint8Array(MW * MH);
    memStamp = new Uint16Array(MW * MH);
    memTrue = new Uint16Array(MW * MH);
    rise = 0;
    run = 0;
    glowW = Math.ceil(cols / 4) + 1;
    glowH = Math.ceil(rows / 4) + 1;
    glowSrc = new Float32Array(glowW * glowH * 3);
    eighthW = Math.ceil(glowW / 2);
    eighthH = Math.ceil(glowH / 2);
    eighthA = new Float32Array(eighthW * eighthH * 3);
    eighthB = new Float32Array(eighthW * eighthH * 3);
    glowCanvas.width = glowW;
    glowCanvas.height = glowH;
    glowCanvas.style.width = (glowW * 4 * pitch) / dpr + 'px';
    glowCanvas.style.height = (glowH * 4 * pitch) / dpr + 'px';
    glowCanvas.style.transform = canvas.style.transform;
    glowCtx = glowCanvas.getContext('2d');
    glowImage = glowCtx.createImageData(glowW, glowH);
    smearGlow = new Float32Array(glowW * glowH);
    glowColA = new Int32Array(glowW);
    glowColB = new Int32Array(glowW);
    glowColT = new Float64Array(glowW);
    changed = new Int32Array(n);
    drawnCode = new Uint16Array(n);
    floorTier = groundRow(cols);
    touched = box();
    lastContent = box();
    lastGlow = box();
    lastStreak = box();
    streakBox = box();
    return true;
  }
  // the ground line: a row of dim squares under the figure that thins out toward both ends
  function groundRow(n) {
    const out = new Uint8Array(n);
    const half = (STAGE_M / 2) * cellsPerM;
    const mid = markCell + (STAGE_M / 2 - MARK_M) * cellsPerM;
    for (let x = 0; x < n; x++) {
      const far = Math.abs(x + 0.5 - mid) / half;
      const keep = 1 - smooth(clamp((far - 0.55) / 0.45, 0, 1));
      out[x] = keep > (DITHER[(x & 3) * 4 + ((x >> 2) & 3)] + 0.05) * 10 ? 1 : 0;
    }
    return out;
  }

  // the solids write the samples they cover where they are nearer than what is there. tx, ty place
  // the painter: the figure is painted where its grid sits, the board on the stage's own grid
  let tx = 0;
  let ty = 0;
  // the last row a sheet may cover
  let floorRow = 1e9;
  let paintPart = 1;
  // each solid painted this frame has a number; a sample keeps the number of the solid that painted
  // it where the rim may break there (0 where it never does), and each solid what the rim's breaks
  // along its outline are measured from: a limb its axis, a ball or blob its centre and size
  let serial = 0;
  const LIMB = 1;
  const BALL = 2;
  const BLOB = 3;
  let solidKind = new Uint8Array(256);
  let solidAt = new Float64Array(256 * 6);
  function keepSolid(kind, a, b, c, d, e, f) {
    if (serial >= solidKind.length) {
      const kinds = new Uint8Array(serial * 2);
      kinds.set(solidKind);
      solidKind = kinds;
      const at = new Float64Array(serial * 12);
      at.set(solidAt);
      solidAt = at;
    }
    solidKind[serial] = kind;
    const o = serial * 6;
    solidAt[o] = a;
    solidAt[o + 1] = b;
    solidAt[o + 2] = c;
    solidAt[o + 3] = d;
    solidAt[o + 4] = e;
    solidAt[o + 5] = f;
  }
  function write(i, z, m, nx, ny, nz, s) {
    depth[i] = z;
    mat[i] = m;
    part[i] = paintPart;
    normal[i * 3] = nx * 127;
    normal[i * 3 + 1] = ny * 127;
    normal[i * 3 + 2] = nz * 127;
    seamOf[i] = s;
  }
  function ball(c, r, m) {
    serial++;
    const X = tx + c[0] * cellsPerM;
    const Y = ty - c[1] * cellsPerM;
    const R = r * cellsPerM;
    const x0 = Math.max(0, Math.floor(X - R));
    const x1 = Math.min(cols - 1, Math.ceil(X + R));
    const y0 = Math.max(0, Math.floor(Y - R));
    const y1 = Math.min(rows - 1, Math.ceil(Y + R));
    if (x0 > x1 || y0 > y1) return;
    mark(x0, y0, x1, y1);
    keepSolid(BALL, X, Y, R, 0, 0, 0);
    const RR = R * R;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - Y;
      // the circle's chord across this row, a cell wider each side
      const chord = RR - dy * dy;
      if (chord <= 0) continue;
      const half = Math.sqrt(chord);
      const xs = Math.max(x0, Math.floor(X - half - 0.5) - 1);
      const xe = Math.min(x1, Math.ceil(X + half - 0.5) + 1);
      for (let x = xs; x <= xe; x++) {
        const dx = x + 0.5 - X;
        const d2 = dx * dx + dy * dy;
        if (d2 >= RR) continue;
        const h = Math.sqrt(RR - d2);
        const z = c[2] + h / cellsPerM;
        const i = y * cols + x;
        if (z <= depth[i]) continue;
        const nz = h / R;
        write(i, z, m, dx / R, -dy / R, nz, nz < 0.5 ? serial : 0);
      }
    }
  }
  // a tapered limb, round in section
  function limb(a, b, ra, rb, m) {
    const ax = tx + a[0] * cellsPerM;
    const ay = ty - a[1] * cellsPerM;
    const ex = (b[0] - a[0]) * cellsPerM;
    const ey = -(b[1] - a[1]) * cellsPerM;
    const ee = ex * ex + ey * ey;
    if (ee < 1) {
      ball(a, ra, m);
      ball(b, rb, m);
      return;
    }
    serial++;
    const Ra = ra * cellsPerM;
    const Rb = rb * cellsPerM;
    const x0 = Math.max(0, Math.floor(Math.min(ax - Ra, ax + ex - Rb)));
    const x1 = Math.min(cols - 1, Math.ceil(Math.max(ax + Ra, ax + ex + Rb)));
    const y0 = Math.max(0, Math.floor(Math.min(ay - Ra, ay + ey - Rb)));
    const y1 = Math.min(rows - 1, Math.ceil(Math.max(ay + Ra, ay + ey + Rb)));
    if (x0 > x1 || y0 > y1) return;
    mark(x0, y0, x1, y1);
    const dz = b[2] - a[2];
    const axis = Math.sqrt(ee);
    keepSolid(LIMB, ax, ay, ex, ey, ee, axis);
    const reach = Math.max(Ra, Rb);
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ay;
      // a slanted limb reaches only part of a row: where its axis is within a radius of the row
      let xs = x0;
      let xe = x1;
      if (ey > 0.5 || ey < -0.5) {
        let ta = (py - reach) / ey;
        let tb = (py + reach) / ey;
        if (ta > tb) {
          const swap = ta;
          ta = tb;
          tb = swap;
        }
        if (ta < 0) ta = 0;
        if (tb > 1) tb = 1;
        if (ta > tb) continue;
        xs = Math.max(x0, Math.floor(ax + Math.min(ex * ta, ex * tb) - reach));
        xe = Math.min(x1, Math.ceil(ax + Math.max(ex * ta, ex * tb) + reach));
      }
      for (let x = xs; x <= xe; x++) {
        const px = x + 0.5 - ax;
        let t = (px * ex + py * ey) / ee;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const dx = px - ex * t;
        const dy = py - ey * t;
        const R = Ra + (Rb - Ra) * t;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R * R) continue;
        const i = y * cols + x;
        const axisZ = a[2] + dz * t;
        // a sample is nearer than its axis by at most the radius
        if (axisZ + R / cellsPerM <= depth[i]) continue;
        const h = Math.sqrt(R * R - d2);
        const z = axisZ + h / cellsPerM;
        if (z <= depth[i]) continue;
        write(i, z, m, dx / R, -dy / R, h / R, serial);
      }
    }
  }
  // an ellipsoid in a body frame; pattern(right, up, forward), each in -1..1, may choose another
  // material there or return 0 to leave a hole
  function blob(c, F, rr, ru, rf, m, pattern) {
    serial++;
    const X = tx + c[0] * cellsPerM;
    const Y = ty - c[1] * cellsPerM;
    const ex = Math.hypot(F.r[0] * rr, F.u[0] * ru, F.f[0] * rf) * cellsPerM;
    const ey = Math.hypot(F.r[1] * rr, F.u[1] * ru, F.f[1] * rf) * cellsPerM;
    const x0 = Math.max(0, Math.floor(X - ex));
    const x1 = Math.min(cols - 1, Math.ceil(X + ex));
    const y0 = Math.max(0, Math.floor(Y - ey));
    const y1 = Math.min(rows - 1, Math.ceil(Y + ey));
    if (x0 > x1 || y0 > y1) return;
    mark(x0, y0, x1, y1);
    const b1 = F.r[2] / rr;
    const b2 = F.u[2] / ru;
    const b3 = F.f[2] / rf;
    const A = b1 * b1 + b2 * b2 + b3 * b3;
    const around = (ex + ey) * 0.5;
    keepSolid(BLOB, X, Y, around, 0, 0, 0);
    // along a row the solid's depth test is a quadratic in x: its roots bound the row's samples
    const p1 = F.r[0] / rr;
    const p2 = F.u[0] / ru;
    const p3 = F.f[0] / rf;
    const pb = p1 * b1 + p2 * b2 + p3 * b3;
    const pp = p1 * p1 + p2 * p2 + p3 * p3;
    const qa = pb * pb - A * pp;
    for (let y = y0; y <= y1; y++) {
      const dy = -(y + 0.5 - Y) / cellsPerM;
      let xs = x0;
      let xe = x1;
      if (qa < 0) {
        const q1 = (dy * F.r[1]) / rr;
        const q2 = (dy * F.u[1]) / ru;
        const q3 = (dy * F.f[1]) / rf;
        const qb = q1 * b1 + q2 * b2 + q3 * b3;
        const half = pb * qb - A * (p1 * q1 + p2 * q2 + p3 * q3);
        const rest = qb * qb - A * (q1 * q1 + q2 * q2 + q3 * q3 - 1);
        const roots = half * half - qa * rest;
        if (roots < 0) continue;
        const r0 = (-half + Math.sqrt(roots)) / qa;
        const r1 = (-half - Math.sqrt(roots)) / qa;
        xs = Math.max(x0, Math.floor(X + Math.min(r0, r1) * cellsPerM - 0.5) - 1);
        xe = Math.min(x1, Math.ceil(X + Math.max(r0, r1) * cellsPerM - 0.5) + 1);
      }
      for (let x = xs; x <= xe; x++) {
        const dx = (x + 0.5 - X) / cellsPerM;
        const a1 = (dx * F.r[0] + dy * F.r[1]) / rr;
        const a2 = (dx * F.u[0] + dy * F.u[1]) / ru;
        const a3 = (dx * F.f[0] + dy * F.f[1]) / rf;
        const B = a1 * b1 + a2 * b2 + a3 * b3;
        const disc = B * B - A * (a1 * a1 + a2 * a2 + a3 * a3 - 1);
        if (disc < 0) continue;
        const dz = (-B + Math.sqrt(disc)) / A;
        const z = c[2] + dz;
        const i = y * cols + x;
        if (z <= depth[i]) continue;
        const l1 = a1 + dz * b1;
        const l2 = a2 + dz * b2;
        const l3 = a3 + dz * b3;
        const shown = pattern ? pattern(l1, l2, l3) : m;
        if (!shown) continue;
        const nx = (l1 / rr) * F.r[0] + (l2 / ru) * F.u[0] + (l3 / rf) * F.f[0];
        const ny = (l1 / rr) * F.r[1] + (l2 / ru) * F.u[1] + (l3 / rf) * F.f[1];
        const nz = (l1 / rr) * F.r[2] + (l2 / ru) * F.u[2] + (l3 / rf) * F.f[2];
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        write(i, z, shown, nx / nl, ny / nl, nz / nl, nz / nl < 0.5 ? serial : 0);
      }
    }
  }
  // a flat triangle between three corners
  function sheet(p0, p1, p2, m) {
    const ax = tx + p0[0] * cellsPerM;
    const ay = ty - p0[1] * cellsPerM;
    const bx = tx + p1[0] * cellsPerM;
    const by = ty - p1[1] * cellsPerM;
    const cx = tx + p2[0] * cellsPerM;
    const cy = ty - p2[1] * cellsPerM;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 0.01) return;
    serial++;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(cols - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(rows - 1, floorRow, Math.ceil(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) return;
    mark(x0, y0, x1, y1);
    const e1 = sub(p1, p0);
    const e2 = sub(p2, p0);
    let n = unit([
      e1[1] * e2[2] - e1[2] * e2[1],
      e1[2] * e2[0] - e1[0] * e2[2],
      e1[0] * e2[1] - e1[1] * e2[0],
    ]);
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const w1 = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
        const w2 = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
        const w0 = 1 - w1 - w2;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * p0[2] + w1 * p1[2] + w2 * p2[2];
        const i = y * cols + x;
        if (z <= depth[i]) continue;
        write(i, z, m, n[0], n[1], n[2], 0);
      }
    }
  }
  const draw = {
    ball,
    limb,
    blob,
    sheet,
    part(id) {
      paintPart = id;
    },
    // a lattice cell in metres, for marks drawn to the cell
    cell: 0,
  };

  // a dry run of the paint: every solid's numbers, on the sample grid, folded into one hash. A frame
  // whose hash is the same as the last two draws the same picture and is not sampled again
  let hash = 0;
  let lastHash = 0;
  let steady = 0;
  const fold = v => {
    hash = (Math.imul(hash, 31) + Math.round(v)) | 0;
  };
  const foldPoint = p => {
    fold(p[0] * cellsPerM);
    fold(p[1] * cellsPerM);
    fold(p[2] * cellsPerM * 0.5);
  };
  const foldFrame = F => {
    for (let k = 0; k < 3; k++) {
      fold(F.r[k] * 256);
      fold(F.u[k] * 256);
      fold(F.f[k] * 256);
    }
  };
  const hasher = {
    ball(c, r, m) {
      foldPoint(c);
      fold(r * cellsPerM * 4);
      fold(m);
    },
    limb(a, b, ra, rb, m) {
      foldPoint(a);
      foldPoint(b);
      fold(ra * cellsPerM * 4);
      fold(rb * cellsPerM * 4);
      fold(m);
    },
    blob(c, F, rr, ru, rf, m) {
      foldPoint(c);
      foldFrame(F);
      fold(rr * cellsPerM * 4);
      fold(ru * cellsPerM * 4);
      fold(rf * cellsPerM * 4);
      fold(m);
    },
    sheet(p0, p1, p2, m) {
      foldPoint(p0);
      foldPoint(p1);
      foldPoint(p2);
      fold(m);
    },
    part(id) {
      fold(id);
    },
    cell: 0,
  };
  function sameAsBefore() {
    hash = 0;
    if (joints) {
      placeGrid();
      fold(tx);
      fold(ty);
      fold(rise);
      fold(run);
      figure.paint(hasher, joints, loose, current);
    }
    if (board) {
      fold(board.x * cellsPerM);
      fold(board.y * cellsPerM);
      fold(board.shake);
      for (const h of board.halves || []) {
        if (h.gone) continue;
        fold(h.x * cellsPerM);
        fold(h.y * cellsPerM);
        fold(h.turn);
      }
    }
    steady = hash === lastHash ? steady + 1 : 0;
    lastHash = hash;
    return steady >= 2;
  }

  // the stage's state
  const kickNames = kickButtons.map(b => b.dataset.kick);
  let chosen = Math.max(
    0,
    kickButtons.findIndex(b => b.getAttribute('aria-pressed') === 'true'),
  );
  let state = 'rest';
  let clip = null;
  let clipFrame = 0;
  let clipStart = null;
  let pending = null;
  let current = null;
  let joints = null;
  let lastJoints = null;
  let lastPose = null;
  let loose = {};
  let board = null;
  let look = [0, 0];
  let rise = 0;
  let run = 0;
  let ready = false;
  let paused = false;
  let running = false;
  let onScreen = false;
  let dirty = true;
  let boardDirty = false;
  let bodyMoved = false;
  let heldFor = 0;
  let lastShown = -1;
  let stanceFrom = 0;
  let settled = false;
  let frameDebt = 0;
  let quietFrames = 0;
  let restDrawn = false;

  // the board: held up by the visitor, on whole cells of the stage. It settles toward goal in a few
  // frames; struck, it is whole in one frame and in two halves in the next, split where the foot
  // lands, level or upright as the kick says; the halves shake a cell through the freeze, then fly
  // until each is below the floor or off the stage
  const snapM = v => Math.round(v * cellsPerM) / cellsPerM;
  function raiseBoard(at) {
    const x = snapM(at[0]);
    const y = snapM(at[1]);
    if (board && !board.halves && board.x === x && board.y === y) return;
    board = { x, y, goal: [x, y], halves: null, shake: 0 };
    boardDirty = true;
  }
  // how the halves leave, [x, y] in m/s: the upper half (or the one farther from him) first, then
  // the other; a kick may give its own as `fly`
  const FLY = {
    level: [
      [3.0, 3.2],
      [1.8, -0.6],
    ],
    upright: [
      [3.0, 1.6],
      [0.2, 0.6],
    ],
  };
  function breakBoard(kick) {
    if (!board || board.halves) return;
    const upright = kick.split === 'upright';
    const fly = kick.fly || FLY[kick.split];
    // each half's centre, a quarter of the board from the middle, and the break open by a gap
    const half = BOARD_SIDE_M / 4 + BOARD_GAP_M / 2;
    board.upright = upright;
    board.halves = [1, -1].map((side, i) => ({
      x: board.x + (upright ? side * half : 0),
      y: board.y + (upright ? 0 : side * half),
      vx: fly[i][0],
      vy: fly[i][1],
      turn: 0,
      rate: -side * 560,
      gone: false,
    }));
    // they shake from the hit to the last frame of the freeze, and fly after it
    board.shake = kick.freeze ? kick.freeze[1] - kick.hit + 1 : 0;
    board.opening = !upright;
    boardDirty = true;
  }
  // a level split opens round the leg that broke it, on the first frame drawn: the upper half above
  // his outline in the board's columns and the lower half below it, each a cell clear and tipped
  // away from the strike
  function openAround() {
    board.opening = false;
    const across = BOARD_SIDE_M * 0.57;
    const x0 = Math.max(0, Math.floor(markCell + (board.x - across) * cellsPerM));
    const x1 = Math.min(cols - 1, Math.ceil(markCell + (board.x + across) * cellsPerM));
    const y0 = Math.max(0, Math.floor(floorCell - (board.y + BOARD_SIDE_M) * cellsPerM));
    const y1 = Math.min(rows - 1, Math.ceil(floorCell - (board.y - BOARD_SIDE_M) * cellsPerM));
    let top = rows;
    let bottom = -1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = y * cols + x;
        if (!mat[c] || part[c] >= BOARD_PART) continue;
        if (y < top) top = y;
        bottom = y;
      }
    }
    if (bottom < 0) return;
    const halfHigh = BOARD_SIDE_M / 4 + Math.sin(TIP_DEG * DEG) * across;
    const [upper, lower] = board.halves;
    upper.y = snapM((floorCell - top + OPEN_CELLS) / cellsPerM + halfHigh);
    lower.y = snapM((floorCell - bottom - 1 - OPEN_CELLS) / cellsPerM - halfHigh);
    upper.turn = TIP_DEG;
    lower.turn = -TIP_DEG;
  }
  function stepBoard() {
    if (!board) return false;
    if (!board.halves) {
      const dx = board.goal[0] - board.x;
      const dy = board.goal[1] - board.y;
      if (!dx && !dy) return false;
      // a share of the way each frame, never under a cell
      const step = Math.max(1 / cellsPerM, Math.hypot(dx, dy) / SETTLE_FRAMES);
      const k = Math.min(1, step / Math.hypot(dx, dy));
      board.x = k === 1 ? board.goal[0] : snapM(board.x + dx * k);
      board.y = k === 1 ? board.goal[1] : snapM(board.y + dy * k);
      return true;
    }
    if (board.shake > 0) {
      board.shake--;
      return true;
    }
    const leftM = -markCell / cellsPerM - HALF_REACH_M;
    const rightM = (cols - markCell) / cellsPerM + HALF_REACH_M;
    for (const h of board.halves) {
      if (h.gone) continue;
      h.vy -= GRAVITY / FPS;
      h.x += h.vx / FPS;
      h.y += h.vy / FPS;
      h.turn += h.rate / FPS;
      h.gone = h.y < -HALF_REACH_M || h.x < leftM || h.x > rightM;
    }
    if (board.halves.every(h => h.gone)) board = null;
    return true;
  }
  // the board is drawn behind him: his heel goes through it, and its shake never covers his foot
  function boardPiece(x, y, turn, across, rise) {
    const wide = spun([across, 0, 0], turn);
    const upward = spun([0, rise, 0], turn);
    const c = [x, y, -BOARD_BEHIND_M];
    const depthM = [0, 0, 0.82 * across];
    const a = add(add(add(c, wide), upward), depthM);
    const b = sub(add(c, upward), add(wide, depthM));
    const d = sub(sub(c, upward), add(wide, depthM));
    const e = add(sub(add(c, wide), upward), depthM);
    sheet(a, b, d, OWN.wood);
    sheet(a, d, e, OWN.wood);
  }
  // the cells the board's solids last touched
  let boardBox = box();
  function paintBoard() {
    const his = touched;
    touched = box();
    paintPieces();
    boardBox = touched;
    touched = his;
    if (!isEmpty(boardBox)) grow(touched, boardBox.x0, boardBox.y0, boardBox.x1, boardBox.y1);
  }
  function paintPieces() {
    if (!board) return;
    if (board.opening) openAround();
    paintPart = BOARD_PART;
    const half = BOARD_SIDE_M / 2;
    if (!board.halves) {
      boardPiece(board.x, board.y, 0, half * 0.57 * 2, half);
      return;
    }
    const jitter =
      board.shake > 0 ? ((board.shake & 1 ? 1 : -1) * Math.min(1, board.shake / 3)) / cellsPerM : 0;
    // the floor stops what falls: nothing of the board is drawn below it
    floorRow = floorCell - 1;
    for (const h of board.halves) {
      if (h.gone) continue;
      const across = board.upright ? half * 0.57 : half * 0.57 * 2;
      const rise = board.upright ? half : half / 2;
      boardPiece(h.x + jitter, h.y, h.turn, across, rise);
    }
    floorRow = 1e9;
  }

  // arc streaks: a fast point leaves a line one cell thin along the path it just swept, behind it
  // only, that fades in three frames. Its path is found by posing the figure between the frames.
  function trail(from, to) {
    const ax = markCell + from[0] * cellsPerM;
    const ay = floorCell - from[1] * cellsPerM;
    const bx = markCell + to[0] * cellsPerM;
    const by = floorCell - to[1] * cellsPerM;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    for (let i = 0; i < n; i++) {
      const x = Math.floor(lerp(ax, bx, i / n));
      const y = Math.floor(lerp(ay, by, i / n));
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      streak[y * cols + x] = STREAK_START;
      grow(streakBox, x, y, x, y);
    }
  }
  function streakFrom(prevPose, nowPose) {
    const spec = clip.streak;
    if (!spec || !lastJoints || clipFrame < spec.from || clipFrame > spec.to) return;
    const name = spec.point;
    const speed = len(sub(joints[name], lastJoints[name])) * FPS;
    if (speed < spec.speed) return;
    let from = lastJoints[name];
    for (let i = 1; i <= STREAK_STEPS; i++) {
      const s = i / STREAK_STEPS;
      const p =
        i === STREAK_STEPS
          ? nowPose
          : between(prevPose, nowPose, s, mix(prevPose.root, nowPose.root, s));
      const to = i === STREAK_STEPS ? joints[name] : solve(p, figure)[name];
      trail(from, to);
      from = to;
    }
  }
  function fadeStreaks() {
    if (isEmpty(streakBox)) return false;
    let any = false;
    for (let y = streakBox.y0; y <= streakBox.y1; y++) {
      for (let x = streakBox.x0; x <= streakBox.x1; x++) {
        const c = y * cols + x;
        if (!streak[c]) continue;
        streak[c] = streak[c] * STREAK_FADE < STREAK_GONE ? 0 : streak[c] * STREAK_FADE;
        any = true;
      }
    }
    if (!any) streakBox = box();
    return true;
  }

  // where the figure's grid sits: on the stage's grid while a foot is down; in the air it follows
  // his root from take-off in whole cells and his solids keep take-off's sub-cell phase, so a pose
  // held in the air is the same picture
  function placeGrid() {
    tx = markCell;
    ty = floorCell;
    rise = 0;
    run = 0;
    if (!clip || !airborne(clip, clipFrame)) return;
    const from = clip.keys.find(k => k[0] === clip.air[0])[1].root;
    const dx = (current.root[0] - from[0]) * cellsPerM;
    const dy = (current.root[1] - from[1]) * cellsPerM;
    run = Math.round(dx);
    rise = -Math.round(dy);
    tx += run - dx;
    ty += dy + rise;
  }
  const forget = () => {
    memState.fill(0);
    memStateBefore.fill(0);
    memCover.fill(0);
    memStamp.fill(0);
  };

  function paintAll() {
    if (!isEmpty(touched)) {
      for (let y = touched.y0; y <= touched.y1; y++) {
        if (rowHi[y] < 0) continue;
        const row = y * cols;
        depth.fill(-1e9, row + rowLo[y], row + rowHi[y] + 1);
        mat.fill(0, row + rowLo[y], row + rowHi[y] + 1);
        rowLo[y] = 1e9;
        rowHi[y] = -1;
      }
    }
    touched = box();
    serial = 0;
    if (joints) {
      placeGrid();
      paintPart = 1;
      figure.paint(draw, joints, loose, current);
    }
    tx = markCell;
    ty = floorCell;
    paintBoard();
  }

  // the memory is kept in the figure's own cells: the square a cell showed (0 for none, else
  // 1 + tier + 4 * material) and whether it was covered, last frame and the frame before. A frame
  // visits only the cells painted now and those covered in the last frame drawn: any other cell's
  // memory ages as if it had been visited empty
  let memX = 0;
  let memY = 0;
  function memOf(c) {
    const my = rowOf[c] + memY;
    const mx = colOf[c] + memX;
    return my >= 0 && my < MH && mx >= 0 && mx < MW ? my * MW + mx : -1;
  }
  // two lists in reading order as one, each cell once
  function merge(a, an, b, bn, out) {
    let i = 0;
    let j = 0;
    let n = 0;
    while (i < an || j < bn) {
      const x = i < an ? a[i] : 0x7fffffff;
      const y = j < bn ? b[j] : 0x7fffffff;
      if (x <= y) {
        out[n++] = x;
        i++;
        if (x === y) j++;
      } else {
        out[n++] = y;
        j++;
      }
    }
    return n;
  }
  // the cells painted now, from the second row to the second last, so every cell visited has a row
  // above and below it; the last frame's covered cells, where they were and, if his grid has moved
  // since, where his memory of them now is; and all of them together
  function gather() {
    nowCount = 0;
    const y0 = Math.max(1, touched.y0);
    const y1 = Math.min(rows - 2, touched.y1);
    for (let y = y0; y <= y1; y++) {
      const row = y * cols;
      for (let x = rowLo[y]; x <= rowHi[y]; x++) {
        if (mat[row + x]) nowCells[nowCount++] = row + x;
      }
    }
    let before = lastCells;
    beforeCount = lastCount;
    if (rise !== lastRise || run !== lastRun) {
      const dx = run - lastRun;
      const shift = (rise - lastRise) * cols + dx;
      movedCount = 0;
      for (let i = 0; i < lastCount; i++) {
        const c = lastCells[i] + shift;
        const x = colOf[lastCells[i]] + dx;
        if (x >= 0 && x < cols && c >= cols && c < (rows - 1) * cols) movedCells[movedCount++] = c;
      }
      beforeCount = merge(lastCells, lastCount, movedCells, movedCount, beforeCells);
      before = beforeCells;
    }
    visitCount = merge(nowCells, nowCount, before, beforeCount, visit);
  }
  // each cell takes its sample: material, part, depth, how the moon's side light models it and
  // whether the rim may light it. A cell's memory is as old as the render that last wrote it: one
  // left alone since has been empty since
  function cellsOf() {
    renders = (renders + 1) & 0xffff;
    memX = MEMORY_X - markCell - run;
    memY = MEMORY_Y - floorCell - rise;
    for (let i = 0; i < visitCount; i++) {
      const c = visit[i];
      const m = mat[c];
      cellMat[c] = m;
      covers[c] = m ? 1 : 0;
      if (m) {
        cellPart[c] = part[c];
        cellDepth[c] = depth[c];
        const lit =
          (normal[c * 3] * SIDE_LIGHT[0] +
            normal[c * 3 + 1] * SIDE_LIGHT[1] +
            normal[c * 3 + 2] * SIDE_LIGHT[2]) /
          127;
        let w = (lit - LIT_FROM) / (LIT_TO - LIT_FROM);
        w = w < 0 ? 0 : w > 1 ? 1 : w;
        cellWrap[c] = w * w * (3 - 2 * w);
        cellSeam[c] = seamOf[c];
      }
      const mi = memOf(c);
      memAt[c] = mi;
      if (mi < 0) continue;
      // an empty cell that remembers nothing stays as it is
      if (!m && !memState[mi] && !memStateBefore[mi] && !(memCover[mi] & 3)) continue;
      const age = (renders - memStamp[mi]) & 0xffff;
      if (age === 2) {
        memStateBefore[mi] = memState[mi];
        memState[mi] = 0;
        memCover[mi] = 4 | ((memCover[mi] & 1) << 1);
      } else if (age > 2) {
        memStateBefore[mi] = 0;
        memState[mi] = 0;
        memCover[mi] = memStamp[mi] ? 4 : 0;
      }
      memStamp[mi] = (renders - 1) & 0xffff;
    }
  }
  const covered = c => covers[c] === 1;
  // the look of each square a cell can show, by its state, and each material's tone numbers (built
  // when the figure registers)
  let looksOf = new Uint16Array(1);
  let baseOf = new Float64Array(1);
  let rimOf = new Float64Array(1);
  let lineOf = new Uint8Array(1);
  function tableLooks() {
    looksOf = new Uint16Array(4 * MATERIALS.length + 1);
    for (let st = 1; st < looksOf.length; st++) {
      const m = MATERIALS[(st - 1) >> 2];
      looksOf[st] = m ? m.looks[(st - 1) & 3] : 0;
    }
    baseOf = new Float64Array(MATERIALS.length);
    rimOf = new Float64Array(MATERIALS.length);
    lineOf = new Uint8Array(MATERIALS.length);
    for (let i = 1; i < MATERIALS.length; i++) {
      baseOf[i] = MATERIALS[i].base;
      rimOf[i] = MATERIALS[i].rim;
      lineOf[i] = MATERIALS[i].line ? 1 : 0;
    }
  }
  // whether the rim may light a cell on an outline: it breaks for 2 cells in every 9 along the
  // outline of the solid that painted the cell
  function rimMay(c) {
    const k = cellSeam[c];
    if (!k) return true;
    const o = k * 6;
    let arc;
    if (solidKind[k] === LIMB) {
      const px = colOf[c] + 0.5 - solidAt[o];
      const py = rowOf[c] + 0.5 - solidAt[o + 1];
      let t = (px * solidAt[o + 2] + py * solidAt[o + 3]) / solidAt[o + 4];
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      arc = t * solidAt[o + 5];
    } else if (solidKind[k] === BALL) {
      const dy = rowOf[c] + 0.5 - solidAt[o + 1];
      const dx = colOf[c] + 0.5 - solidAt[o];
      arc = Math.atan2(dy, dx) * solidAt[o + 2];
    } else {
      const dy = -(rowOf[c] + 0.5 - solidAt[o + 1]) / cellsPerM;
      const dx = (colOf[c] + 0.5 - solidAt[o]) / cellsPerM;
      arc = Math.atan2(dy, dx) * solidAt[o + 2];
    }
    return (arc + k * 3.7) % SEAM_CELLS[0] >= SEAM_CELLS[1];
  }
  // whether his solids paint this cell now, or one within HOLD_CELLS of it
  function nearHim(c) {
    for (let dy = -HOLD_CELLS; dy <= HOLD_CELLS; dy++) {
      const y = rowOf[c] + dy;
      if (y < 0 || y >= rows) continue;
      for (let dx = -HOLD_CELLS; dx <= HOLD_CELLS; dx++) {
        const x = colOf[c] + dx;
        if (x < 0 || x >= cols) continue;
        const n = y * cols + x;
        if (mat[n] && part[n] < BOARD_PART) return true;
      }
    }
    return false;
  }
  // a frame holds nothing (plain) from the hit to the first frame drawn after the freeze (clean),
  // so the hit is clean, and once at rest (letGo)
  let holding = false;
  let plain = false;
  let clean = false;
  let letGo = false;
  let drawnPose = null;
  let heldCount = 0;
  let brights = new Int32Array(0);
  // the cells lit mid or bright in the last frame drawn, which give the glow its light
  let glowing = new Int32Array(0);
  let glows = 0;
  // a covered cell's tone is its material's base, modelled by the side light and dimmed on the far
  // side (measured from his root, so a limb swinging in front does not dim the rest), plus the rim
  // where its outline faces the moon
  function toneAt(c, rootZ) {
    const mc = cellMat[c];
    const pt = cellPart[c];
    const z = cellDepth[c];
    // a neighbour is open if it is empty or another part well behind; a nearer one shades
    const behind = z - NEAR_M;
    const before = z + NEAR_M;
    const up = c - cols;
    const down = c + cols;
    let n = c - 1;
    const left = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    let shaded = covers[n] === 1 && cellPart[n] !== pt && cellDepth[n] > before;
    n = c + 1;
    const right = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    shaded = shaded || (covers[n] === 1 && cellPart[n] !== pt && cellDepth[n] > before);
    n = up;
    const above = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    shaded = shaded || (covers[n] === 1 && cellPart[n] !== pt && cellDepth[n] > before);
    n = down;
    const below = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    shaded = shaded || (covers[n] === 1 && cellPart[n] !== pt && cellDepth[n] > before);
    n = up - 1;
    const upLeft = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    n = up + 1;
    const upRight = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    n = down - 1;
    const downLeft = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    n = down + 1;
    const downRight = covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind) ? 1 : 0;
    const ux = right + upRight + downRight - left - upLeft - downLeft;
    const uy = above + upLeft + upRight - below - downLeft - downRight;
    let rim = 0;
    if (ux || uy) {
      const l = Math.sqrt(ux * ux + uy * uy);
      rim = clamp(((ux * MOON_X + uy * MOON_Y) / l - RIM_CUT) / (1 - RIM_CUT), 0, 1);
      if (rim && !rimMay(c)) rim = 0;
    } else {
      n = c + towardMoon[0];
      if (covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind)) rim = RIM_REACH[0];
      else {
        n = c + towardMoon[1];
        if (covers[n] !== 1 || (cellPart[n] !== pt && cellDepth[n] < behind)) rim = RIM_REACH[1];
      }
    }
    const far = pt < BOARD_PART ? clamp(0.6 + (z - rootZ + 0.38) * 0.8, 0.6, 1) : 1;
    const tone = baseOf[mc] * (WRAP_FLOOR + (1 - WRAP_FLOOR) * cellWrap[c]) * far + rimOf[mc] * rim;
    return shaded ? tone * SHADE : tone;
  }
  const tierOfTone = t => (t < TONE_AT[0] ? 0 : t < TONE_AT[1] ? 1 : t < TONE_AT[2] ? 2 : 3);
  // white is line: a bright cell that touches no unlit cell is drawn mid. The board behind him
  // counts as unlit to him, so his outline holds where it crosses the board
  const dark = (n, his) => covers[n] !== 1 || tier[n] === 0 || (his && cellPart[n] >= BOARD_PART);
  function lineOnly(count) {
    for (let i = 0; i < count; i++) {
      const c = brights[i];
      const his = cellPart[c] < BOARD_PART;
      if (!(dark(c - 1, his) || dark(c + 1, his) || dark(c - cols, his) || dark(c + cols, his)))
        tier[c] = 2;
    }
  }
  function tiersOf(rootZ) {
    if (brights.length < cols * rows) {
      brights = new Int32Array(cols * rows);
      glowing = new Int32Array(cols * rows);
    }
    let bright = 0;
    glows = 0;
    for (let i = 0; i < nowCount; i++) {
      const c = nowCells[i];
      const mc = cellMat[c];
      const tone = toneAt(c, rootZ);
      let k;
      if (cellPart[c] < BOARD_PART) {
        const t = tone + DITHER[((rowOf[c] - rise) & 3) * 4 + ((colOf[c] - run) & 3)];
        k = tierOfTone(t);
        const mi = state === 'act' && !settled ? memAt[c] : -1;
        const was = mi >= 0 ? memState[mi] : 0;
        const wt = was ? (was - 1) & 3 : 0;
        if (wt && k && Math.abs(wt - k) === 1 && Math.abs(t - TONE_AT[Math.min(wt, k)]) < TONE_BAND)
          k = wt;
      } else {
        k = tierOfTone(tone);
      }
      tier[c] = k;
      if (k === 3 && lineOf[mc]) brights[bright++] = c;
    }
    lineOnly(bright);
    // what a cell shows never goes back in the next frame to what it showed the frame before last:
    // it holds one frame more, so a one-cell edge sweeping across the body does not blink. A held
    // cell is drawn though nothing painted it, so the next frame visits it too. Where the board
    // is behind him his memory holds the same way, and the board shows once it lets go. While his
    // pose holds, a held cell stays held until what is drawn there moves: a held pose is one picture
    shownCount = 0;
    heldCount = 0;
    for (let i = 0; i < visitCount; i++) {
      const c = visit[i];
      const board = cellMat[c] && cellPart[c] >= BOARD_PART;
      const mi = memAt[c];
      if (mi < 0 || (board && !memState[mi] && !memStateBefore[mi] && !(memCover[mi] & 3))) {
        if (covers[c] === 1) {
          if (tier[c] >= 2) glowing[glows++] = c;
          shownCells[shownCount++] = c;
        }
        continue;
      }
      if (!covers[c] && !memState[mi] && !memStateBefore[mi] && !(memCover[mi] & 3)) continue;
      let square = !board && covers[c] === 1 && tier[c] ? 1 + tier[c] + 4 * cellMat[c] : 0;
      let cover = board ? 0 : covers[c];
      const truth = square + (cover << 12);
      const was = memState[mi];
      const coverWas = memCover[mi] & 1;
      let held = false;
      if (holding && memCover[mi] & 8 && memTrue[mi] === truth && nearHim(c)) {
        square = was;
        cover = coverWas;
        held = true;
      } else if (!plain) {
        const back =
          looksOf[was] !== looksOf[square] && looksOf[memStateBefore[mi]] === looksOf[square];
        const coverBack =
          memCover[mi] >> 2 && coverWas !== cover && ((memCover[mi] >> 1) & 1) === cover;
        // only near him: a cell he has moved away from lets go at once, or a fast frame leaves
        // the one before it behind as a ghost
        if ((back || coverBack) && nearHim(c)) {
          if (back) square = was;
          if (coverBack) cover = coverWas;
          held = true;
        }
      }
      if (square) {
        tier[c] = (square - 1) & 3;
        cellMat[c] = (square - 1) >> 2;
        covers[c] = 1;
        if (!cellPart[c] || cellPart[c] >= BOARD_PART) cellPart[c] = 1;
      } else if (!board) {
        tier[c] = 0;
        covers[c] = cover;
        if (cover && !cellMat[c]) {
          cellMat[c] = OWN.ground;
          cellPart[c] = 1;
        }
      } else if (cover) {
        tier[c] = 0;
        cellMat[c] = OWN.ground;
        cellPart[c] = 1;
      }
      const his = cellPart[c] < BOARD_PART;
      memStateBefore[mi] = was;
      memState[mi] = his && covers[c] === 1 && tier[c] ? 1 + tier[c] + 4 * cellMat[c] : 0;
      if (held) heldCount++;
      memCover[mi] = 4 | ((memCover[mi] & 1) << 1) | (his ? covers[c] : 0) | (held ? 8 : 0);
      memTrue[mi] = truth;
      memStamp[mi] = renders;
      if (covers[c] === 1 && !his) {
        if (tier[c] >= 2) glowing[glows++] = c;
        shownCells[shownCount++] = c;
      } else if (covers[c] === 1) {
        const y = rowOf[c];
        const x = colOf[c];
        if (x < lastContent.x0) lastContent.x0 = x;
        if (y < lastContent.y0) lastContent.y0 = y;
        if (x > lastContent.x1) lastContent.x1 = x;
        if (y > lastContent.y1) lastContent.y1 = y;
        if (tier[c] >= 2) glowing[glows++] = c;
        shownCells[shownCount++] = c;
      }
    }
  }

  // drawing: only the cells whose look changed since the last frame are cleared and drawn again.
  // A look is a code: 0 for nothing; under 2048 the backing with a square's material and tier;
  // then a streak's level; 4096 the floor
  const keyCount = new Uint16Array(512);
  const keyStart = new Uint16Array(513);
  const keyFill = new Uint16Array(512);
  let smears = [];
  // a frame in which his body moved skips the paint's dry run: it cannot be the same
  function render(all, moved = false) {
    if (moved) lastHash = 0;
    else if (!all && sameAsBefore()) {
      // nothing on the lattice moved: only a fading streak can change
      if (isEmpty(streakBox) && isEmpty(lastStreak)) return;
      smears = [];
      drawChanges(STREAKS);
      const look = { ...streakBox };
      if (!isEmpty(lastStreak))
        grow(look, lastStreak.x0, lastStreak.y0, lastStreak.x1, lastStreak.y1);
      lastStreak = { ...streakBox };
      const glow = { ...lastGlow };
      grow(glow, look.x0, look.y0, look.x1, look.y1);
      drawGlow(glow);
      return;
    }
    paintAll();
    const content = box();
    if (!isEmpty(touched)) {
      grow(
        content,
        Math.max(1, touched.x0),
        Math.max(1, touched.y0),
        Math.min(cols - 2, touched.x1),
        Math.min(rows - 2, touched.y1),
      );
    }
    const cells = { ...content };
    if (!isEmpty(lastContent))
      grow(cells, lastContent.x0, lastContent.y0, lastContent.x1, lastContent.y1);
    lastContent = content;
    smears = [];
    if (!isEmpty(cells)) {
      const posed = state === 'act' && !settled;
      plain = letGo || (posed && clean);
      // on the floor a held pose is also held in place; in the air his grid carries it
      holding =
        posed &&
        !plain &&
        drawnPose !== null &&
        sameBody(current, drawnPose) &&
        (airborne(clip, clipFrame) || current.root.every((v, i) => v === drawnPose.root[i]));
      gather();
      cellsOf();
      tiersOf(current ? current.root[2] : 0);
      drawnPose = current;
      if (clean && clipFrame > (clip.freeze ? clip.freeze[1] : clip.hit)) clean = false;
      letGo = false;
      smearFrom();
      const swap = lastCells;
      lastCells = shownCells;
      lastCount = shownCount;
      lastRise = rise;
      lastRun = run;
      shownCells = swap;
      haloOf();
    }
    drawChanges(all ? EVERY : VISITED);
    const look = all ? { x0: 0, y0: 0, x1: cols - 1, y1: rows - 1 } : { ...cells };
    if (!isEmpty(streakBox)) grow(look, streakBox.x0, streakBox.y0, streakBox.x1, streakBox.y1);
    if (!isEmpty(lastStreak))
      grow(look, lastStreak.x0, lastStreak.y0, lastStreak.x1, lastStreak.y1);
    lastStreak = { ...streakBox };
    const glow = { ...look };
    if (!isEmpty(glow)) {
      const pad = GLOW_REACH_CELLS;
      glow.x0 = Math.max(0, (glow.x0 - pad) & ~7);
      glow.y0 = Math.max(0, (glow.y0 - pad) & ~7);
      glow.x1 = Math.min(cols - 1, glow.x1 + pad);
      glow.y1 = Math.min(rows - 1, glow.y1 + pad);
    }
    const glowWipe = { ...glow };
    if (!isEmpty(lastGlow)) grow(glowWipe, lastGlow.x0, lastGlow.y0, lastGlow.x1, lastGlow.y1);
    lastGlow = glow;
    if (!isEmpty(glowWipe)) drawGlow(glowWipe);
  }

  // a frame in which only the board or a streak moved: only the board is painted and drawn again;
  // his samples, picture and memory stay as last drawn
  function drawBoard() {
    boardDirty = false;
    const was = boardBox;
    for (let y = was.y0; y <= was.y1; y++) {
      for (let x = was.x0; x <= was.x1; x++) {
        const c = y * cols + x;
        if (part[c] < BOARD_PART) continue;
        mat[c] = 0;
        depth[c] = -1e9;
      }
    }
    tx = markCell;
    ty = floorCell;
    paintBoard();
    const area = { ...was };
    if (!isEmpty(boardBox)) grow(area, boardBox.x0, boardBox.y0, boardBox.x1, boardBox.y1);
    // the board's cells now and those it left, in reading order
    let boardCount = 0;
    visitCount = 0;
    if (!isEmpty(area)) {
      for (let y = Math.max(1, area.y0 - 1); y <= Math.min(rows - 2, area.y1 + 1); y++) {
        for (let x = Math.max(0, area.x0 - 1); x <= Math.min(cols - 1, area.x1 + 1); x++) {
          const c = y * cols + x;
          if (covers[c] === 1 && cellPart[c] < BOARD_PART) continue;
          if (mat[c] && part[c] >= BOARD_PART) {
            cellMat[c] = mat[c];
            covers[c] = 1;
            cellPart[c] = part[c];
            cellDepth[c] = depth[c];
            const lit =
              (normal[c * 3] * SIDE_LIGHT[0] +
                normal[c * 3 + 1] * SIDE_LIGHT[1] +
                normal[c * 3 + 2] * SIDE_LIGHT[2]) /
              127;
            let w = (lit - LIT_FROM) / (LIT_TO - LIT_FROM);
            w = w < 0 ? 0 : w > 1 ? 1 : w;
            cellWrap[c] = w * w * (3 - 2 * w);
            cellSeam[c] = seamOf[c];
            nowCells[boardCount++] = c;
          } else if (covers[c] === 1) {
            covers[c] = 0;
            cellMat[c] = 0;
            tier[c] = 0;
          } else continue;
          visit[visitCount++] = c;
        }
      }
    }
    let bright = 0;
    for (let i = 0; i < boardCount; i++) {
      const c = nowCells[i];
      tier[c] = tierOfTone(toneAt(c, 0));
      if (tier[c] === 3 && lineOf[cellMat[c]]) brights[bright++] = c;
    }
    lineOnly(bright);
    // the cells shown: his as drawn, the board's as now
    let n = 0;
    let j = 0;
    for (let i = 0; i <= lastCount; i++) {
      const c = i < lastCount ? lastCells[i] : 0x7fffffff;
      if (c < 0x7fffffff && cellPart[c] >= BOARD_PART) continue;
      while (j < boardCount && nowCells[j] < c) shownCells[n++] = nowCells[j++];
      if (c < 0x7fffffff) shownCells[n++] = c;
    }
    const swap = lastCells;
    lastCells = shownCells;
    lastCount = n;
    shownCells = swap;
    if (!isEmpty(boardBox)) {
      grow(lastContent, boardBox.x0, boardBox.y0, boardBox.x1, boardBox.y1);
    }
    let g = 0;
    for (let i = 0; i < glows; i++) {
      if (cellPart[glowing[i]] < BOARD_PART) glowing[g++] = glowing[i];
    }
    for (let i = 0; i < boardCount; i++) if (tier[nowCells[i]] >= 2) glowing[g++] = nowCells[i];
    glows = g;
    smears = [];
    drawChanges(VISITED);
    const look = { ...area };
    if (!isEmpty(streakBox)) grow(look, streakBox.x0, streakBox.y0, streakBox.x1, streakBox.y1);
    if (!isEmpty(lastStreak))
      grow(look, lastStreak.x0, lastStreak.y0, lastStreak.x1, lastStreak.y1);
    lastStreak = { ...streakBox };
    const glow = { ...lastGlow };
    if (!isEmpty(look)) {
      grow(
        glow,
        Math.max(0, (look.x0 - GLOW_REACH_CELLS) & ~7),
        Math.max(0, (look.y0 - GLOW_REACH_CELLS) & ~7),
        Math.min(cols - 1, look.x1 + GLOW_REACH_CELLS),
        Math.min(rows - 1, look.y1 + GLOW_REACH_CELLS),
      );
    }
    lastGlow = glow;
    if (!isEmpty(glow)) drawGlow(glow);
  }

  // the halo: where he is over the moon, the cells within HALO_CELLS of his outline are backed
  // and left unlit. The last frame's are looked at again, so a ring he has left is cleared
  function haloOf() {
    const swap = lastHalo;
    lastHalo = haloCells;
    lastHaloCount = haloCount;
    haloCells = swap;
    haloCount = 0;
    haloFrame = (haloFrame % 65535) + 1;
    const reach = moonR * moonR;
    for (let i = 0; i < lastCount; i++) {
      const c = lastCells[i];
      if (cellPart[c] >= BOARD_PART) continue;
      const x = colOf[c];
      const y = rowOf[c];
      const dx = x + 0.5 - moonX;
      const dy = y + 0.5 - moonY;
      if (dx * dx + dy * dy > reach) continue;
      if (covered(c - 1) && covered(c + 1) && covered(c - cols) && covered(c + cols)) continue;
      for (let ny = Math.max(0, y - HALO_CELLS); ny <= Math.min(rows - 1, y + HALO_CELLS); ny++) {
        for (let nx = Math.max(0, x - HALO_CELLS); nx <= Math.min(cols - 1, x + HALO_CELLS); nx++) {
          const n = ny * cols + nx;
          if (haloStamp[n] === haloFrame || covered(n)) continue;
          haloStamp[n] = haloFrame;
          haloCells[haloCount++] = n;
        }
      }
    }
  }
  const HALO = 3072;
  function codeOf(c, x, y) {
    if (covered(c)) return 1 + (tier[c] << 1) + (cellMat[c] << 3);
    const v = streak[c];
    if (v) return 2048 + (v > 0.5 ? 0 : v > 0.3 ? 1 : 2);
    if (haloStamp[c] === haloFrame) return HALO;
    return y === floorCell && floorTier[x] ? 4096 : 0;
  }
  // which cells a drawing looks at: every cell (after a layout), the cells this frame visited and the
  // streaks', or the streaks' alone
  const EVERY = 0;
  const VISITED = 1;
  const STREAKS = 2;
  let changedCount = 0;
  function consider(c, x, y) {
    const code = codeOf(c, x, y);
    if (code === drawnCode[c]) return;
    drawnCode[c] = code;
    changed[changedCount++] = c;
  }
  function considerBox(b) {
    if (isEmpty(b)) return;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) consider(y * cols + x, x, y);
    }
  }
  // a rect along one row over each run of neighbouring cells that `take` accepts
  function runs(n, take) {
    ctx.beginPath();
    for (let i = 0; i < n;) {
      const c = changed[i];
      if (!take(drawnCode[c])) {
        i++;
        continue;
      }
      let end = c;
      let k = i + 1;
      while (k < n && changed[k] === end + 1 && colOf[end] < cols - 1 && take(drawnCode[end + 1])) {
        end++;
        k++;
      }
      ctx.rect(colOf[c] * pitch, rowOf[c] * pitch, (end - c + 1) * pitch, pitch);
      i = k;
    }
    ctx.fill();
  }
  const isBacked = code => (code > 0 && code < 2048) || code === HALO;
  const isBare = code => code === 0 || code >= 2048;
  function drawChanges(which) {
    changedCount = 0;
    if (which === EVERY) {
      considerBox({ x0: 0, y0: 0, x1: cols - 1, y1: rows - 1 });
    } else {
      if (which === VISITED) {
        for (let i = 0; i < visitCount; i++) {
          const c = visit[i];
          consider(c, colOf[c], rowOf[c]);
        }
      }
      // the halo's cells come out of reading order: they are few, and only cost a rect each
      if (which === VISITED) {
        for (let i = 0; i < haloCount; i++) {
          const c = haloCells[i];
          consider(c, colOf[c], rowOf[c]);
        }
        for (let i = 0; i < lastHaloCount; i++) {
          const c = lastHalo[i];
          consider(c, colOf[c], rowOf[c]);
        }
      }
      const before = changedCount;
      considerBox(streakBox);
      considerBox(lastStreak);
      if (changedCount > before && before) changed.subarray(0, changedCount).sort();
    }
    const n = changedCount;
    if (!n) return;
    // cells that are now empty, floor, streak or halo are cleared; a covered or halo cell's opaque
    // backing replaces what was there. destination-out takes away as much as the fill's alpha
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = SUMI;
    runs(n, isBare);
    ctx.globalCompositeOperation = 'source-over';
    // sumi under every covered cell: the figure is a silhouette against the moon
    ctx.fillStyle = SUMI;
    runs(n, isBacked);
    // the lit squares, sorted by material and tier
    keyCount.fill(0);
    for (let i = 0; i < n; i++) {
      const c = changed[i];
      const code = drawnCode[c];
      if (!code || code >= 2048 || !tier[c]) continue;
      const key = cellMat[c] * 4 + tier[c];
      keyOf[c] = key;
      keyCount[key]++;
    }
    keyStart[0] = 0;
    for (let k = 0; k < 512; k++) keyStart[k + 1] = keyStart[k] + keyCount[k];
    keyFill.set(keyStart.subarray(0, 512));
    for (let i = 0; i < n; i++) {
      const c = changed[i];
      const code = drawnCode[c];
      if (code && code < 2048 && tier[c]) order[keyFill[keyOf[c]]++] = c;
    }
    for (let key = 0; key < 512; key++) {
      const count = keyCount[key];
      if (!count) continue;
      const t = key & 3;
      const s = sideOf[t];
      const inset = insetOf[t];
      ctx.fillStyle = MATERIALS[key >> 2].fills[t];
      ctx.beginPath();
      for (let i = keyStart[key]; i < keyStart[key] + count; i++) {
        const c = order[i];
        ctx.rect(colOf[c] * pitch + inset, rowOf[c] * pitch + inset, s, s);
      }
      ctx.fill();
    }
    // the floor's dim squares, and the streaks: mid squares of paper, as bright as they are fresh
    ctx.fillStyle = MATERIALS[OWN.ground].fills[1];
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const c = changed[i];
      if (drawnCode[c] === 4096)
        ctx.rect(
          colOf[c] * pitch + insetOf[1],
          rowOf[c] * pitch + insetOf[1],
          sideOf[1],
          sideOf[1],
        );
    }
    ctx.fill();
    for (let level = 0; level < 3; level++) {
      ctx.fillStyle = `rgba(${PAPER[0]},${PAPER[1]},${PAPER[2]},${STREAK_ALPHA[level]})`;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const c = changed[i];
        if (drawnCode[c] === 2048 + level) {
          ctx.rect(
            colOf[c] * pitch + insetOf[2],
            rowOf[c] * pitch + insetOf[2],
            sideOf[2],
            sideOf[2],
          );
        }
      }
      ctx.fill();
    }
  }

  // glow: the lit cells' light at a quarter of the lattice's resolution (near) and blurred at an eighth
  // (wide), summed and written to a small canvas of its own that the stylesheet stretches over the
  // stage and adds to it, so scaling and blending stay off the page's main thread
  function drawGlow(region) {
    const gx0 = region.x0 >> 2;
    const gy0 = region.y0 >> 2;
    const gx1 = Math.min(glowW - 1, region.x1 >> 2);
    const gy1 = Math.min(glowH - 1, region.y1 >> 2);
    for (let y = gy0; y <= gy1; y++) {
      glowSrc.fill(0, (y * glowW + gx0) * 3, (y * glowW + gx1 + 1) * 3);
      smearGlow.fill(0, y * glowW + gx0, y * glowW + gx1 + 1);
    }
    for (let i = 0; i < smears.length; i += 4) {
      for (let k = 0; k < SMEAR_CELLS; k++) {
        const x = smears[i] + smears[i + 2] * (k + 1);
        const y = smears[i + 1] + smears[i + 3] * (k + 1);
        if (x < 0 || y < 0 || x >= cols || y >= rows) break;
        smearGlow[(y >> 2) * glowW + (x >> 2)] += (SMEAR_ALPHA * 255 * (1 - k / SMEAR_CELLS)) / 16;
      }
    }
    for (let i = 0; i < glows; i++) {
      const c = glowing[i];
      const t = tier[c];
      const m = MATERIALS[cellMat[c]];
      const w = ((t === 3 ? 1 : GLOW_MID) * m.glow) / 16;
      if (!w) continue;
      const rgb = m.rgb[t];
      const g = ((rowOf[c] >> 2) * glowW + (colOf[c] >> 2)) * 3;
      glowSrc[g] += rgb[0] * w;
      glowSrc[g + 1] += rgb[1] * w;
      glowSrc[g + 2] += rgb[2] * w;
    }
    if (!isEmpty(streakBox)) {
      for (let y = streakBox.y0; y <= streakBox.y1; y++) {
        for (let x = streakBox.x0; x <= streakBox.x1; x++) {
          const v = streak[y * cols + x];
          if (!v) continue;
          const g = ((y >> 2) * glowW + (x >> 2)) * 3;
          const w = (v * 0.48) / 16;
          glowSrc[g] += PAPER[0] * w;
          glowSrc[g + 1] += PAPER[1] * w;
          glowSrc[g + 2] += PAPER[2] * w;
        }
      }
    }
    const ex0 = gx0 >> 1;
    const ey0 = gy0 >> 1;
    const ex1 = Math.min(eighthW - 1, gx1 >> 1);
    const ey1 = Math.min(eighthH - 1, gy1 >> 1);
    halve(glowSrc, glowW, glowH, eighthA, eighthW, ex0, ex1, ey0, ey1);
    for (let pass = 0; pass < 2; pass++) {
      blurX(eighthA, eighthB, 1, eighthW, ex0, ex1, ey0, ey1);
      blurY(eighthB, eighthA, 1, eighthW, ex0, ex1, ey0, ey1);
    }
    const [wNear, wWide] = GLOW_WEIGHTS;
    const px = glowImage.data;
    // the eighth grid's two columns beside each column, and how far between them
    for (let x = gx0; x <= gx1; x++) {
      const fx = Math.min(ex1, Math.max(ex0, (x + 0.5) / 2 - 0.5));
      glowColA[x] = Math.floor(fx);
      glowColB[x] = Math.min(ex1, glowColA[x] + 1);
      glowColT[x] = fx - glowColA[x];
    }
    for (let y = gy0; y <= gy1; y++) {
      // the eighth grid's two rows under this one, and how far between them
      const fy = Math.min(ey1, Math.max(ey0, (y + 0.5) / 2 - 0.5));
      const ya = Math.floor(fy);
      const yb = Math.min(ey1, ya + 1);
      const ty2 = fy - ya;
      for (let x = gx0; x <= gx1; x++) {
        const xa = glowColA[x];
        const xb = glowColB[x];
        const tx2 = glowColT[x];
        const e00 = (ya * eighthW + xa) * 3;
        const e01 = (ya * eighthW + xb) * 3;
        const e10 = (yb * eighthW + xa) * 3;
        const e11 = (yb * eighthW + xb) * 3;
        const w00 = (1 - tx2) * (1 - ty2);
        const w01 = tx2 * (1 - ty2);
        const w10 = (1 - tx2) * ty2;
        const w11 = tx2 * ty2;
        const g = (y * glowW + x) * 3;
        const i = (y * glowW + x) * 4;
        const smear = smearGlow[y * glowW + x];
        let top = 0;
        for (let k = 0; k < 3; k++) {
          const wide =
            eighthA[e00 + k] * w00 +
            eighthA[e01 + k] * w01 +
            eighthA[e10 + k] * w10 +
            eighthA[e11 + k] * w11;
          const v = GLOW_GAIN * (wNear * glowSrc[g + k] + wWide * wide) + (PAPER[k] / 255) * smear;
          glowRgb[k] = v;
          if (v > top) top = v;
        }
        if (top < 1) {
          px[i + 3] = 0;
          continue;
        }
        px[i] = (glowRgb[0] / top) * 255;
        px[i + 1] = (glowRgb[1] / top) * 255;
        px[i + 2] = (glowRgb[2] / top) * 255;
        px[i + 3] = Math.min(255, top);
      }
    }
    glowCtx.putImageData(glowImage, 0, 0, gx0, gy0, gx1 - gx0 + 1, gy1 - gy0 + 1);
  }
  const glowRgb = [0, 0, 0];
  // a grid at half the resolution of another, each of its points the mean of four
  function halve(from, fw, fh, to, tw, x0, x1, y0, y1) {
    for (let y = y0; y <= y1; y++) {
      const below = 2 * y + 1 < fh ? fw * 3 : 0;
      for (let x = x0; x <= x1; x++) {
        const beside = 2 * x + 1 < fw ? 3 : 0;
        const f = (2 * y * fw + 2 * x) * 3;
        const t = (y * tw + x) * 3;
        for (let k = 0; k < 3; k++) {
          to[t + k] =
            (from[f + k] +
              from[f + beside + k] +
              from[f + below + k] +
              from[f + below + beside + k]) *
            0.25;
        }
      }
    }
  }
  function blurX(from, to, r, stride, x0, x1, y0, y1) {
    const w = 2 * r + 1;
    for (let y = y0; y <= y1; y++) {
      const row = y * stride;
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let x = x0; x <= Math.min(x1, x0 + r); x++) sum += from[(row + x) * 3 + k];
        for (let x = x0; x <= x1; x++) {
          to[(row + x) * 3 + k] = sum / w;
          if (x - r >= x0) sum -= from[(row + x - r) * 3 + k];
          if (x + r + 1 <= x1) sum += from[(row + x + r + 1) * 3 + k];
        }
      }
    }
  }
  function blurY(from, to, r, stride, x0, x1, y0, y1) {
    const w = 2 * r + 1;
    for (let x = x0; x <= x1; x++) {
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let y = y0; y <= Math.min(y1, y0 + r); y++) sum += from[(y * stride + x) * 3 + k];
        for (let y = y0; y <= y1; y++) {
          to[(y * stride + x) * 3 + k] = sum / w;
          if (y - r >= y0) sum -= from[((y - r) * stride + x) * 3 + k];
          if (y + r + 1 <= y1) sum += from[((y + r + 1) * stride + x) * 3 + k];
        }
      }
    }
  }

  // a smear: behind a part that moved fast this frame, each of its rows (or columns) trails a soft
  // ramp on one side only, 10% of white fading to nothing over 15 cells, drawn off the grid with the glow
  function smearFrom() {
    const spec = clip && clip.smear && clip.smear[clipFrame];
    if (!spec || !lastJoints) return;
    const move = sub(joints[spec.point], lastJoints[spec.point]);
    const level = Math.abs(move[0]) >= Math.abs(move[1]);
    const dx = level ? (move[0] > 0 ? -1 : 1) : 0;
    const dy = level ? 0 : move[1] > 0 ? 1 : -1;
    for (let i = 0; i < shownCount; i++) {
      const c = shownCells[i];
      if (cellPart[c] !== spec.part) continue;
      const back = c + dx + dy * cols;
      if (covered(back) && cellPart[back] === spec.part) continue;
      smears.push(colOf[c], rowOf[c], dx, dy);
    }
  }

  // one frame of the stage
  function stepFrame() {
    let p;
    let frozen = false;
    let moved = state === 'rest' && !restDrawn;
    if (state === 'act') {
      clipFrame++;
      frozen = frozenAt(clip, clipFrame);
      if (clipFrame === clip.hit) {
        breakBoard(clip);
        clean = true;
      }
      const shown = poseFrame(clip, clipFrame);
      // a frame that shows the same pose keeps it, and the joints solved for it; so does the freeze
      if (!frozen && (shown !== lastShown || airborne(clip, clipFrame))) {
        p = sampleClip(clip, clipFrame, clipStart);
        moved = true;
      } else {
        p = current;
      }
      lastShown = shown;
      // tones are held at a boundary only while he moves: back in his stance, and at rest, his
      // picture depends on his pose alone, the same after every action
      if (shown >= stanceFrom) settled = true;
    } else {
      // at rest his head turns to the board in steps
      const goal = lookAt();
      for (let k = 0; k < 2; k++) {
        if (look[k] === goal[k]) continue;
        look[k] += clamp(goal[k] - look[k], -LOOK_STEP_DEG, LOOK_STEP_DEG);
        moved = true;
      }
      p = restOf(figure, look);
    }
    lastJoints = joints;
    lastPose = current;
    if (p !== current) joints = solve(p, figure);
    current = p;
    if (!frozen) stepLoose(loose, joints);
    if (state === 'act') streakFrom(lastPose || p, p);
    if (stepBoard()) boardDirty = true;
    if (fadeStreaks()) boardDirty = true;
    if (state === 'act' && clipFrame >= clip.frames) finish();
    if (moved) bodyMoved = true;
    if (moved || (!frozen && !looseStill(loose))) dirty = true;
  }
  function lookAt() {
    const rest = figure.rest.look;
    if (!board || board.halves || !joints) return rest;
    const head = joints.head;
    const pitchDeg = Math.atan2(board.y - head[1], Math.abs(board.x - head[0]) + 0.3) / DEG;
    return [rest[0], clamp(Math.round(pitchDeg / LOOK_STEP_DEG) * LOOK_STEP_DEG, -24, 32)];
  }

  function tick(dt) {
    if (!ready || !figure) return;
    frameDebt += dt * FPS;
    let n = Math.floor(frameDebt + 0.25);
    frameDebt -= n;
    if (n > 3) {
      n = 3;
      frameDebt = 0;
    }
    for (let i = 0; i < n; i++) stepFrame();
    // a tick too early for a new frame draws only the board, if it moved (a press shows it at once)
    if (!n) {
      if (boardDirty) drawBoard();
      return;
    }
    if (dirty) {
      // while his body holds, the parts that trail it are drawn as often as his clip steps, and
      // never more often than every other frame
      if (!bodyMoved && ++heldFor < (state === 'act' ? Math.max(2, stepAt(clip, clipFrame)) : 2)) {
        if (boardDirty) drawBoard();
        quietFrames = 0;
        return;
      }
      heldFor = 0;
      const moved = bodyMoved;
      bodyMoved = false;
      dirty = false;
      boardDirty = false;
      render(false, moved);
      if (state === 'rest') restDrawn = true;
      quietFrames = 0;
    } else if (boardDirty) {
      drawBoard();
      quietFrames = 0;
    } else if (++quietFrames > 2 && state !== 'act') {
      // at rest his picture is his pose's alone: what the last frame held is let go before he sleeps
      if (heldCount) {
        letGo = true;
        render(false, true);
      } else {
        stop();
      }
    }
  }
  function go() {
    if (S.REDUCED || !ready || !figure || !onScreen || running || (paused && bowing())) return;
    running = true;
    S.add(tick);
  }
  function stop() {
    if (!running) return;
    running = false;
    S.remove(tick);
  }

  // an action: a clip from where he stands now, at a board held at `held` that settles to `goal`
  // (none for the bow)
  function start(kick, held, goal) {
    if (goal) {
      if (!board || board.halves) raiseBoard(held);
      board.goal = [snapM(goal[0]), snapM(goal[1])];
      clip = aimed(kick, board.goal);
      say(kick.name);
    } else {
      if (board) boardDirty = true;
      board = null;
      clip = kick;
    }
    clipFrame = 0;
    lastShown = -1;
    // the clip ends in his stance: the frame from which it holds that pose
    const keys = clip.keys;
    let last = keys.length - 1;
    while (last > 0 && keys[last - 1][1] === keys[keys.length - 1][1]) last--;
    stanceFrom = keys[last][0];
    settled = false;
    clipStart = current || restOf(figure, look);
    state = 'act';
    restDrawn = false;
    pending = null;
    dirty = true;
    go();
  }
  function finish() {
    const bowEnded = bowing();
    look = figure.rest.look.slice();
    clip = null;
    state = 'rest';
    restDrawn = false;
    if (bowEnded) stopBow();
    if (pending) start(...pending);
  }
  // where the kick can strike: the board settles to the nearest point of its reach
  function reachOf(kick, at) {
    return [
      clamp(at[0], kick.reach[0][0], kick.reach[0][1]),
      clamp(at[1], kick.reach[1][0], kick.reach[1][1]),
    ];
  }
  const bowing = () => state === 'act' && clip === figure.bow;
  // the chosen kick at a board held at `at` (its own place if none); asked for while another
  // kick plays, it waits for that one to end, and the latest ask wins. The bow gives way at once
  function throwKick(at) {
    if (!figure || S.REDUCED || !ready) return;
    stopBow();
    const kick = figure.kicks[kickNames[chosen]];
    const held = at || kick.board;
    const goal = reachOf(kick, held);
    if (state === 'act' && !bowing()) pending = [kick, held, goal];
    else start(kick, held, goal);
  }
  function say(words) {
    said.textContent = '';
    setTimeout(() => (said.textContent = words + '.'), 60);
  }
  function halt() {
    rise = 0;
    run = 0;
    drawnPose = null;
    clean = false;
    letGo = false;
    forget();
    clip = null;
    state = 'rest';
    pending = null;
    board = null;
    streak.fill(0);
    streakBox = box();
    look = figure.rest.look.slice();
    loose = newLoose(figure);
    current = restOf(figure, look);
    joints = solve(current, figure);
    for (let i = 0; i < 4; i++) stepLoose(loose, joints);
    lastJoints = null;
    lastPose = null;
    restDrawn = false;
    dirty = true;
  }

  // under reduced motion each kick is one still: the frame it names, the board at its place
  function stillFrame() {
    const kick = figure.kicks[kickNames[chosen]];
    halt();
    forget();
    const at = play(figure, kick, kick.still, kick.board);
    current = at.pose;
    joints = at.joints;
    loose = at.loose;
    raiseBoard(kick.board);
    if (kick.still >= kick.hit) {
      breakBoard(kick);
      for (let f = kick.hit; f <= kick.still; f++) stepBoard();
    }
    render(true);
  }

  // the first setup puts him at rest; a later one (a resize, the web fonts) only lays the lattice
  // out again and redraws what is on stage
  function setup() {
    if (!figure) return;
    const first = !ready;
    tableLooks();
    ready = layout();
    if (!ready) return;
    floorLine.style.visibility = 'hidden';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    forget();
    if (S.REDUCED) {
      stillFrame();
      return;
    }
    if (first) {
      halt();
      stepFrame();
    }
    render(true);
    if (state === 'rest') restDrawn = true;
    dirty = state === 'act';
    soonBow();
    go();
  }

  // one bow a visit, a beat after the fold is first seen: the only thing that moves by itself, so
  // the pause is offered only until it has played
  let bowed = remembered(BOW_KEY);
  let bowTimer = 0;
  function soonBow() {
    if (bowed || paused || S.REDUCED || !onScreen || !ready || !figure.bow || bowTimer) return;
    if (bowing()) return;
    bowTimer = setTimeout(() => {
      bowTimer = 0;
      if (bowed || paused || !onScreen || state !== 'rest' || board) return;
      start(figure.bow, null, null);
    }, BOW_DELAY_MS);
  }
  // the bow has played to its end, or the visitor acted first: no bow this visit
  function stopBow() {
    clearTimeout(bowTimer);
    bowTimer = 0;
    if (!bowed) {
      bowed = true;
      keep(BOW_KEY);
    }
    showPause();
  }
  function showPause() {
    if (bowed && document.activeElement === pauseButton) kickButtons[chosen].focus();
    ring.classList.toggle('bowed', bowed);
    pauseButton.firstElementChild.textContent = paused ? 'Play' : 'Pause';
  }
  function remembered(key) {
    try {
      return sessionStorage.getItem(key) === '1';
    } catch (e) {
      return false;
    }
  }
  function keep(key, on = true) {
    try {
      if (on) sessionStorage.setItem(key, '1');
      else sessionStorage.removeItem(key);
    } catch (e) {}
  }

  // the three kicks: a press chooses one and throws it at its board
  function choose(i) {
    chosen = i;
    kickButtons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  }
  kickButtons.forEach((b, i) =>
    b.addEventListener('click', () => {
      choose(i);
      if (S.REDUCED) {
        if (ready) stillFrame();
        return;
      }
      throwKick(null);
    }),
  );
  // keys 1 to 3 while focus is on the fold's controls: digits typed anywhere else stay the page's
  // (the footer listens for 140.85)
  deck.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const i = '123'.indexOf(e.key);
    if (i < 0 || !kickButtons[i]) return;
    e.preventDefault();
    kickButtons[i].focus();
    kickButtons[i].click();
  });

  // pause holds the bow where it is, or keeps it from starting, for the rest of the visit; play
  // goes on with it. A kick the visitor asks for still plays
  paused = remembered(PAUSE_KEY);
  showPause();
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    keep(PAUSE_KEY, paused);
    showPause();
    if (!figure || !ready || S.REDUCED) return;
    if (paused) {
      clearTimeout(bowTimer);
      bowTimer = 0;
      if (bowing()) stop();
    } else if (bowing()) {
      go();
    } else if (!bowed && state === 'rest') {
      start(figure.bow, null, null);
    }
  });

  // the board: held up where the pointer is over the stage, struck on a click or a tap. A pointer
  // that only passes over shows it and turns his head; it never strikes
  const toStage = e => {
    const r = canvas.getBoundingClientRect();
    return [
      (((e.clientX - r.left) * dpr) / pitch - markCell) / cellsPerM,
      (floorCell - ((e.clientY - r.top) * dpr) / pitch) / cellsPerM,
    ];
  };
  const onControls = e => e.target.closest('.deck, figcaption');
  if (!S.REDUCED) {
    ring.addEventListener('click', e => {
      if (!figure || !ready || onControls(e)) return;
      // a second click while he kicks is not a second strike
      if (state === 'act' && !bowing()) return;
      throwKick(toStage(e));
    });
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      ring.addEventListener(
        'pointermove',
        e => {
          if (!figure || !ready || e.pointerType !== 'mouse' || state === 'act') return;
          if (onControls(e)) {
            leave();
            return;
          }
          raiseBoard(toStage(e));
          go();
        },
        { passive: true },
      );
      ring.addEventListener('pointerleave', leave);
    }
  }
  function leave() {
    if (state === 'rest' && board && !board.halves) {
      board = null;
      boardDirty = true;
      go();
    }
  }

  let resizeTimer = 0;
  let lastW = 0;
  let lastH = 0;
  new ResizeObserver(() => {
    if (ring.clientWidth === lastW && ring.clientHeight === lastH) return;
    lastW = ring.clientWidth;
    lastH = ring.clientHeight;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(setup, ready ? 150 : 0);
  }).observe(ring);
  if (S.REDUCED) ring.classList.add('still');
  deck.hidden = false;

  new IntersectionObserver(
    entries => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (!onScreen) stop();
      else if (dirty || state === 'act') go();
      soonBow();
    },
    { threshold: 0 },
  ).observe(hero);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : dirty && go()));
  registered = () => {
    if (lastW) setup();
  };
})();
