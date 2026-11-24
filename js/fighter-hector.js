// Hector, the taekwondo fighter: white dobok, red belt with a black stripe, brown curls, and his
// three kicks as frame tables. js/sumi-fighter.js poses him and draws him.
(() => {
  'use strict';
  const F = window.SumiFighter;
  if (!F) return;
  const { add, sub, along, mix, dot, len, unit, place, planted, carried, pivoted, pose } = F.kit;

  // the body
  const M = F.materials({
    cloth: { dim: '#5f5e5b', mid: '#aba9a4', bright: '#e9e7e2', base: 0.3, rim: 1 },
    trim: { dim: '#5f5e5b', mid: '#aba9a4', bright: '#e9e7e2', base: 1, rim: 0.9, glow: 0.6 },
    skin: { dim: '#6e4a33', mid: '#b9815a', bright: '#e8b48a', base: 0.62, rim: 1, glow: 0.5 },
    // the light on his brow and the tops of his feet
    glint: { dim: '#6e4a33', mid: '#b9815a', bright: '#e8b48a', base: 1.2, rim: 1, glow: 0.5 },
    feet: { dim: '#6e4a33', mid: '#b9815a', bright: '#e8b48a', base: 0.95, rim: 1, glow: 0.5 },
    hair: { dim: '#5a3a28', mid: '#8a5a3c', bright: '#c28e62', base: 0.6, rim: 1, glow: 0.5 },
    shine: { dim: '#5a3a28', mid: '#8a5a3c', bright: '#c28e62', base: 1.4, rim: 1, glow: 0.5 },
    scalp: { dim: '#5a3a28', mid: '#8a5a3c', bright: '#c28e62', base: 0.34, rim: 0.8, glow: 0.3 },
    belt: { dim: '#8a2a2e', mid: '#e5484d', bright: '#ff6166', base: 1.25, rim: 0.4, glow: 1.2 },
    ink: { dim: '#2a2a2e', mid: '#2a2a2e', bright: '#2a2a2e', base: 0, rim: 0, glow: 0 },
  });
  const TRUNK = 1;
  const HEAD = 2;
  const ARM_L = 3;
  const ARM_R = 4;
  const LEG_L = 5;
  const LEG_R = 6;
  const WAIST = 7;

  const SIZE = {
    hip: 0.092,
    shoulder: 0.2,
    spine: 0.5,
    neck: 0.085,
    thigh: 0.43,
    shin: 0.42,
    upperArm: 0.285,
    forearm: 0.255,
    // from the ankle along the toe to where a planted foot turns: the ball of his drawn foot
    ball: 0.15,
  };
  const FLAT = { r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] };
  const BELT_UP = 0.085; // the belt's middle above his hip joints
  const HEM_DOWN = 0.17; // the jacket's hem below them

  // the curls on the hair's volume: [degrees from the crown toward his face, across toward his
  // right, radius, how far out]; the crest's stand out of it and break the outline against the moon
  const CURLS = [
    [74, 0.05, 0.028, 1],
    [44, -0.04, 0.034, 1],
    [12, 0.06, 0.037, 1],
    [-20, -0.05, 0.033, 1],
    [-52, 0.04, 0.036, 1],
    [-86, -0.06, 0.034, 1],
    [-118, 0.05, 0.031, 1],
    [-146, -0.03, 0.026, 0.98],
    [48, 0.66, 0.022, 0.9],
    [16, 0.74, 0.026, 0.9],
    [-16, 0.62, 0.027, 0.9],
    [-48, 0.76, 0.026, 0.9],
    [-80, 0.64, 0.027, 0.9],
    [-112, 0.74, 0.025, 0.9],
    [-140, 0.6, 0.022, 0.9],
    [0, 0.9, 0.02, 0.9],
    [-64, 0.9, 0.021, 0.9],
    [30, -0.66, 0.026, 0.9],
    [-8, -0.74, 0.027, 0.9],
    [-46, -0.64, 0.027, 0.9],
    [-88, -0.74, 0.026, 0.9],
    [-124, -0.64, 0.023, 0.9],
    // over the ears, so seen from the front his hair is wider than his head
    [30, 0.92, 0.024, 0.95],
    [-30, 0.94, 0.025, 0.95],
    [-96, 0.9, 0.023, 0.95],
    [22, -0.92, 0.024, 0.95],
    [-36, -0.94, 0.025, 0.95],
    [-100, -0.9, 0.023, 0.95],
    // two over the forehead
    [82, 0.3, 0.016, 0.97],
    [78, -0.16, 0.015, 0.97],
  ];
  // the curls the moon catches: a short stroke on each, all leaning the same way
  const SHINES = [9, 10, 12, 19];
  // single cells a little off the outline
  const STRAYS = [
    [52, 0.1],
    [-44, 0.2],
    [-118, 0.1],
  ];
  // the hair's volume, round the head: centre and radii in the head's frame
  const SCALP = { at: [0, 0.03, -0.02], r: [0.112, 0.12, 0.12] };
  const onScalp = (deg, side, out) => {
    const s = Math.sqrt(1 - side * side);
    const a = deg * (Math.PI / 180);
    return [
      SCALP.at[0] + side * SCALP.r[0] * out,
      SCALP.at[1] + Math.cos(a) * s * SCALP.r[1] * out,
      SCALP.at[2] + Math.sin(a) * s * SCALP.r[2] * out,
    ];
  };
  const curls = CURLS.map(([deg, side, r, out]) => ({
    p: onScalp(deg, side, out),
    r,
    // the back of the head swings further than the front
    sway: 0.7 + 0.5 * Math.max(0, -deg / 146),
  }));
  const strays = STRAYS.map(([deg, side]) => onScalp(deg, side, 1.32));
  // the hairline: over the brow in front, down to the nape behind
  const hairline = (r, u, f) =>
    u > Math.min(0.38, Math.max(-0.85, -0.85 + (f + 0.2) * 1.9)) ? M.scalp : 0;

  // one square: the cell whose middle is nearest p, in front of what is there
  function mark(draw, p, m) {
    const r = draw.cell * 0.8;
    const half = 0.5 / 0.8;
    draw.blob(p, FLAT, r, r, r, m, (x, y) => (Math.abs(x) < half && Math.abs(y) < half ? m : 0));
  }
  // red, black, red: the black is the one row (or column) whose middle lies within half a cell of
  // the stripe's line, so it is one unbroken line at any size of cell
  const striped = (cells, half) => {
    if (cells < -half || cells >= half) return 0;
    return cells >= -0.5 && cells < 0.5 ? M.ink : M.belt;
  };
  // the belt round his waist, three rows of squares in every column, and in front of it the knot, a
  // block of red a row deeper than the belt
  function belt(draw, j) {
    const P = j.P;
    const c = along(j.pelvis, P.u, BELT_UP);
    const perMetre = 1 / (P.u[1] * draw.cell);
    draw.blob(c, P, 0.178, 0.07, 0.136, M.belt, (r, u) => striped(u * 0.07 * perMetre, 1.5));
    const k = knot(j);
    const lift = dot(sub(k, c), P.u);
    draw.blob(k, P, 0.04, 0.05, 0.026, M.belt, (r, u) => {
      const row = (u * 0.05 + lift) * perMetre;
      return row >= -2.5 && row < 1.5 ? M.belt : 0;
    });
  }
  // a strap of belt from a to b, three cells across, the stripe down the cell nearest its middle in
  // every row (in every column where it lies flatter than it hangs); `cut` squares off its end at b
  function strap(draw, a, b, cut) {
    const cell = draw.cell;
    const d = sub(b, a);
    const length = len(d);
    if (length < 1e-4) return;
    const u = [d[0] / length, d[1] / length, d[2] / length];
    let r = [u[1], -u[0], 0];
    r = len(r) < 1e-3 ? [1, 0, 0] : unit(r);
    const f = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
    const frameOf = { r, u, f };
    const rr = cell * 2.2;
    const ru = length / 2 + cell * (cut ? 0.5 : 1.5);
    const rf = 0.012;
    const steep = Math.abs(d[1]) >= Math.abs(d[0]);
    draw.blob(mix(a, b, 0.5), frameOf, rr, ru, rf, M.belt, (l1, l2, l3) => {
      const x = r[0] * l1 * rr + u[0] * l2 * ru + f[0] * l3 * rf;
      const y = r[1] * l1 * rr + u[1] * l2 * ru + f[1] * l3 * rf;
      if (cut && u[0] * x + u[1] * y > length / 2) return 0;
      const off = steep ? (x - (d[0] / d[1]) * y) / cell : (y - (d[1] / d[0]) * x) / cell;
      if (off < -1.5 || off >= 1.5) return 0;
      return off >= -0.5 && off < 0.5 ? M.ink : M.belt;
    });
  }
  // the jacket's front: the V of the neck edged by two white lapels, each a line one cell wide with a
  // cell of shadow outside it, his left lapel wrapped over the right and running down under the
  // belt; the collar round the back of the neck
  const CHEST = [0.205, 0.23, 0.135];
  let cellM = 0.015;
  const lapels = (l1, l2, l3) => {
    const x = l1 * CHEST[0];
    const y = l2 * CHEST[1];
    if (l3 < 0.2) return y > 0.185 ? M.trim : M.cloth;
    const line = cellM * 0.55;
    const left = -0.072 + (0.205 - y) * 0.3;
    if (Math.abs(x - left) < line) return M.trim;
    if (x < left - line && x > left - line - cellM) return M.ink;
    if (y < -0.035) return M.cloth;
    const right = 0.072 - (0.205 - y) * 0.3;
    if (Math.abs(x - right) < line) return M.trim;
    if (x > right + line && x < right + line + cellM) return M.ink;
    return x > left && x < right ? M.skin : M.cloth;
  };
  // the jacket below the belt flares to its hem, which is a band; it is open at the sides
  const SKIRT = [0.205, 0.44, 0.15];
  const skirtCut = (l1, l2) => {
    const y = l2 * SKIRT[1];
    if (y < 0 || y > BELT_UP + HEM_DOWN) return 0;
    if (y < 0.07 && Math.abs(l1) > 0.9) return 0;
    return y < 0.02 ? M.trim : M.cloth;
  };
  const SAG = [0, -0.034, 0];
  const knot = j => place(j.pelvis, j.P, [0.02, BELT_UP, 0.13]);
  // a loose part's offset from where it hangs at rest
  const late = chain => sub(chain.nodes[1], chain.nodes[0]);
  // a foot: the heel under and behind the ankle, the ball and the toes along the toe direction, the
  // sole square to the shin; up on its ball, the toe tip is over the point the foot turns on
  function footLine(ankle, knee, toe) {
    const shin = unit(sub(ankle, knee));
    const t = unit(toe);
    let down = along(shin, t, -dot(shin, t));
    down = len(down) < 0.2 ? [0, -1, 0] : unit(down);
    return [
      along(along(ankle, down, 0.05), t, -0.04),
      along(along(ankle, down, 0.055), t, SIZE.ball),
      along(along(ankle, down, 0.048), t, 0.18),
    ];
  }
  // the heel and the toe tip of each foot, for the kicks' streaks and smears
  function points(j) {
    for (const side of ['L', 'R']) {
      const [heel, , tip] = footLine(j['ankle' + side], j['knee' + side], j['toe' + side]);
      j['heel' + side] = heel;
      j['tip' + side] = tip;
    }
  }
  function foot(draw, j, side) {
    const ankle = j['ankle' + side];
    const [heel, ball, tip] = footLine(ankle, j['knee' + side], j['toe' + side]);
    // a foot rests on the floor, it does not sink into it
    heel[1] = Math.max(heel[1], 0.034);
    ball[1] = Math.max(ball[1], 0.029);
    tip[1] = Math.max(tip[1], 0.02);
    draw.limb(ankle, heel, 0.038, 0.034, M.feet);
    draw.limb(heel, ball, 0.034, 0.03, M.feet);
    draw.limb(ball, tip, 0.03, 0.02, M.feet);
  }
  function paint(draw, j, loose) {
    const { P, C, H } = j;
    cellM = draw.cell || cellM;
    for (const side of ['L', 'R']) {
      draw.part(side === 'L' ? LEG_L : LEG_R);
      const knee = j['knee' + side];
      const ankle = j['ankle' + side];
      const hip = j['hip' + side];
      const hem = mix(knee, ankle, 0.83);
      const hemLate = add(hem, late(loose['hem' + side]));
      draw.limb(hip, knee, 0.098, 0.08, M.cloth);
      draw.limb(knee, hemLate, 0.078, 0.1, M.cloth);
      // loose cloth hangs under a limb that is not upright
      draw.limb(add(mix(hip, knee, 0.3), SAG), add(knee, SAG), 0.084, 0.072, M.cloth);
      draw.limb(add(knee, SAG), add(hemLate, SAG), 0.07, 0.09, M.cloth);
      draw.limb(hem, ankle, 0.042, 0.038, M.skin);
      foot(draw, j, side);
    }
    draw.part(TRUNK);
    draw.blob(j.pelvis, P, 0.16, 0.13, 0.12, M.cloth);
    draw.blob(along(j.pelvis, P.u, 0.205), P, 0.182, 0.165, 0.124, M.cloth);
    draw.blob(
      add(along(j.pelvis, P.u, -HEM_DOWN), late(loose.skirt)),
      P,
      SKIRT[0],
      SKIRT[1],
      SKIRT[2],
      M.cloth,
      skirtCut,
    );
    draw.blob(along(j.chest, C.u, -0.17), C, CHEST[0], CHEST[1], CHEST[2], M.cloth, lapels);
    draw.part(WAIST);
    belt(draw, j);
    for (const tail of [loose.tailA, loose.tailB]) {
      const n = tail.nodes;
      for (let i = 1; i < n.length; i++) strap(draw, n[i - 1], n[i], i === n.length - 1);
    }
    for (const side of ['L', 'R']) {
      draw.part(side === 'L' ? ARM_L : ARM_R);
      const shoulder = j['shoulder' + side];
      const elbow = j['elbow' + side];
      const hand = j['hand' + side];
      const fore = unit(sub(hand, elbow));
      const cuff = mix(elbow, hand, 0.56);
      const cuffLate = add(cuff, late(loose['cuff' + side]));
      draw.ball(shoulder, 0.066, M.cloth);
      draw.limb(shoulder, elbow, 0.064, 0.056, M.cloth);
      draw.limb(elbow, cuffLate, 0.056, 0.072, M.cloth);
      draw.limb(add(elbow, SAG), add(cuffLate, SAG), 0.048, 0.062, M.cloth);
      draw.limb(cuff, hand, 0.036, 0.032, M.skin);
      draw.ball(along(hand, fore, 0.035), 0.053, M.skin);
    }
    draw.part(HEAD);
    const head = j.head;
    draw.limb(along(j.chest, C.u, 0.005), place(head, H, [0, -0.06, -0.035]), 0.056, 0.046, M.skin);
    draw.blob(place(head, H, [0, 0.012, -0.012]), H, 0.078, 0.11, 0.096, M.skin);
    draw.blob(place(head, H, [0, -0.05, 0.024]), H, 0.066, 0.072, 0.07, M.skin);
    // the brow stands out over the eye, and the outline dips under it before the nose
    draw.blob(place(head, H, [0, 0.03, 0.09]), H, 0.056, 0.012, 0.024, M.skin);
    draw.limb(
      place(head, H, [0, -0.014, 0.094]),
      place(head, H, [0, -0.034, 0.128]),
      0.01,
      0.012,
      M.skin,
    );
    draw.ball(place(head, H, [0, -0.1, 0.082]), 0.026, M.skin);
    // across the stage we see one eye, dark under a lit cell of brow; facing us, both, under the brow
    const lid = [0, cellM, 0];
    if (Math.abs(H.f[2]) < 0.6) {
      const near = H.r[2] > 0 ? 1 : -1;
      for (const f of [0.084, 0.084 - cellM]) {
        const eye = add(place(head, H, [near * 0.044, 0.004, f]), [0, 0, 0.02]);
        mark(draw, eye, M.ink);
        mark(draw, add(eye, lid), M.glint);
      }
    } else if (H.f[2] > 0) {
      for (const side of [-1, 1]) {
        const eye = add(place(head, H, [side * 0.034, 0.004, 0.086]), [0, 0, 0.02]);
        mark(draw, eye, M.ink);
        mark(draw, add(eye, lid), M.glint);
      }
    }
    const hair = late(loose.hair);
    draw.blob(place(head, H, SCALP.at), H, SCALP.r[0], SCALP.r[1], SCALP.r[2], M.scalp, hairline);
    for (const c of curls) draw.ball(along(place(head, H, c.p), hair, c.sway), c.r, M.hair);
    for (const p of strays) mark(draw, along(place(head, H, p), hair, 1), M.hair);
    // the curls toward us that the moon catches, each a stroke of two cells up and to the right
    for (const k of SHINES) {
      const c = curls[k];
      const at = along(place(head, H, c.p), hair, c.sway);
      if (at[2] < head[2]) continue;
      const tip = add(at, [c.r * 0.45, c.r * 0.55, c.r]);
      mark(draw, tip, M.shine);
      mark(draw, add(tip, [-cellM, -cellM, 0]), M.shine);
    }
  }

  // hems, cuffs, the jacket's skirt and the curls are points that follow late; the belt's two
  // tails are chains hung from the knot. Lags in frames, from the report's table
  const point = (anchor, lag, damping, settle, gain, reach) => ({
    anchor,
    links: 1,
    length: 0,
    lag,
    damping,
    settle,
    gain,
    reach,
  });
  const tail = (offset, splay, length) => ({
    anchor: j => place(knot(j), j.P, offset),
    hang: j => unit(add(along(along([0, -1, 0], j.P.f, 0.25), j.P.r, splay), [0, 0, 0.05])),
    links: 4,
    length,
    lag: [2, 3],
    damping: 0.3,
    settle: 12,
    gain: 1.5,
  });
  const LOOSE = {
    hemL: point(j => j.ankleL, [1, 1], 0.5, 5, 1.6, 0.07),
    hemR: point(j => j.ankleR, [1, 1], 0.5, 5, 1.6, 0.07),
    cuffL: point(j => j.handL, [1, 1], 0.5, 5, 1.4, 0.04),
    cuffR: point(j => j.handR, [1, 1], 0.5, 5, 1.4, 0.04),
    skirt: point(j => j.pelvis, [1, 2], 0.5, 5, 1.2, 0.05),
    hair: point(j => j.head, [1, 2], 0.3, 8, 1.2, 0.018),
    tailA: tail([-0.026, -0.03, 0.012], -0.3, 0.068),
    tailB: tail([0.03, -0.03, 0.01], 0.27, 0.066),
  };

  // his fighting stance, the rest pose: side on, left foot forward, chest toward the viewer
  const STANCE = {
    root: [0, 0.8, 0],
    yaw: 64,
    lean: 0,
    tilt: 5,
    twist: -6,
    curl: 3,
    spin: 0,
    look: [8, 0],
    footL: planted([0.34, 0.08, 0.07], [0.93, 0, 0.36]),
    footR: planted([-0.34, 0.102, -0.07], [0.62, -0.22, 0.75]),
    kneeL: [0.85, 0, 0.5],
    kneeR: [0.25, 0, 1],
    handL: [-0.36, 0.0, 0.38],
    handR: [-0.07, 0.07, 0.25],
    elbowL: [-0.5, -1, -0.1],
    elbowR: [0.5, -1, 0.05],
  };
  // the guard drawn in for a turn or a jump: fists by his chin, elbows down his ribs
  const TIGHT = {
    handL: [-0.03, 0.14, 0.1],
    handR: [0.07, 0.1, 0.1],
    elbowL: [-0.2, -1, 0.1],
    elbowR: [0.3, -1, 0.1],
  };

  // the bow: the rear foot steps up beside the lead foot, he turns side on to the board, hands flat
  // at his sides, bends 30 degrees at the hips with his back straight and his head in line, and
  // steps back into his stance
  const ATTENTION = pose(STANCE, {
    root: [0.3, 0.86, 0.1],
    yaw: 30,
    tilt: 0,
    twist: 0,
    curl: 0,
    look: [30, 0],
    footL: pivoted(STANCE.footL, [0.9, 0, 0.44]),
    footR: planted([0.24, 0.08, 0.2], [0.82, 0, 0.57]),
    kneeL: [0.9, 0, 0.44],
    kneeR: [0.82, 0, 0.57],
    handL: [-0.2, -0.58, 0.02],
    handR: [0.2, -0.58, 0.02],
    elbowL: [0, 0, -1],
    elbowR: [0, 0, -1],
  });
  // the rear foot halfway, lifted, stepping in and stepping back
  const STEP_IN = pose(STANCE, {
    root: [0.14, 0.82, 0.05],
    yaw: 46,
    tilt: 3,
    twist: -4,
    curl: 2,
    look: [24, 0],
    footR: carried([-0.12, -0.62, 0.04], [0.7, -0.2, 0.68]),
    kneeR: [0.6, 0, 0.8],
    handL: [-0.33, -0.25, 0.25],
    handR: [0.05, -0.2, 0.18],
  });
  const STEP_OUT = pose(STEP_IN, {
    root: [0.16, 0.83, 0.05],
    look: [26, 0],
    footR: carried([-0.17, -0.64, 0.02], [0.7, -0.2, 0.68]),
    handL: [-0.3, -0.2, 0.3],
    handR: [0.0, -0.1, 0.2],
  });
  // the bend runs along his facing, mostly toward the board and partly toward us
  const BOWED = pose(ATTENTION, {
    root: [0.27, 0.85, 0.09],
    lean: 15,
    tilt: 26,
    look: [30, -15],
  });
  const BOW = {
    frames: 66,
    keys: [
      [0, STANCE],
      [4, STEP_IN, 'in'],
      [10, ATTENTION, 'out'],
      [16, ATTENTION],
      [24, BOWED, 'io'],
      [34, BOWED],
      [42, ATTENTION, 'io'],
      [48, ATTENTION],
      [54, STEP_OUT, 'in'],
      [60, STANCE, 'out'],
      [65, STANCE],
    ],
    // a slow bow on threes: fewer, longer held poses
    steps: [[0, 3]],
  };

  // the jumping back kick, the report's table ended at 70 frames: eyes to the board at 6, the load at
  // 15, the turn led by the head from 20, the last floor contact at 29, the chamber held at the apex,
  // the smear at 36, impact at 37, a 5-frame freeze, touchdown at 46, the kicking foot down toward
  // the board at 48, his stance again from 63
  const TOES_DOWN = [0.1, -1, 0];
  // the hips stop a quarter turn round, his back to the board, from the chamber to the extension
  const BACK = 184;
  // the kicking knee is the far one: high at his chest, in front of it, its heel by the seat; the
  // support leg hangs low and near, so the two legs open a gap the moon shows through
  const CHAMBER_KNEE = [-0.9, 0.45, 0.14];
  const CHAMBERED = carried([-0.045, -0.095, -0.115], [-0.3, -0.95, 0]);
  const HANGING = carried([0.18, -0.74, 0.1], [-0.5, -0.85, 0.1]);
  const HANGING_KNEE = [-1, -0.1, 0.2];
  const EYES_ON = pose(STANCE, { look: [8, -14] });
  const LOAD = pose(EYES_ON, {
    root: [0.15, 0.74, 0.02],
    yaw: 70,
    tilt: 8,
    twist: -8,
    footL: pivoted(STANCE.footL, [0.91, -0.22, 0.35]),
    footR: pivoted(STANCE.footR, [0.6, -0.45, 0.66]),
    handL: [-0.26, -0.04, 0.3],
    handR: [-0.03, 0.06, 0.22],
  });
  const SPOT = pose(LOAD, { look: [42, -12] });
  const SHOULDERS = pose(LOAD, {
    ...TIGHT,
    twist: 16,
    look: [104, -10],
    footR: pivoted(STANCE.footR, [0.5, -0.66, 0.56]),
  });
  const HIPS = pose(SHOULDERS, {
    root: [0.22, 0.75, 0.02],
    yaw: 86,
    twist: 26,
    look: [152, -8],
    footL: pivoted(STANCE.footL, [0.6, -0.35, 0.72]),
    footR: carried([-0.42, -0.5, -0.12], [0.5, -0.55, 0.67]),
    kneeR: [0.2, 0, 1],
  });
  const TURNING = pose(STANCE, {
    ...TIGHT,
    root: [0.33, 0.76, 0.03],
    yaw: 132,
    twist: 24,
    tilt: 0,
    look: [236, -6],
    footL: pivoted(STANCE.footL, [0.0, -0.4, 0.92]),
    footR: carried([-0.15, -0.47, -0.13], [0.3, -0.45, 0.84]),
    kneeL: [0.3, 0, 1],
    kneeR: [-0.4, 0.2, 0.9],
  });
  const BACK_TURNED = pose(STANCE, {
    ...TIGHT,
    root: [0.4, 0.73, 0.04],
    yaw: BACK,
    twist: 12,
    tilt: -6,
    curl: -3,
    look: [286, -6],
    footL: pivoted(STANCE.footL, [-0.7, -0.5, 0.5]),
    footR: carried([-0.04, -0.42, -0.14], [0.3, -0.9, 0.2]),
    kneeL: [-0.9, 0, 0.3],
    kneeR: [-0.9, 0.3, -0.2],
  });
  const TAKE_OFF = pose(BACK_TURNED, {
    root: [0.42, 0.82, 0.04],
    tilt: -10,
    footR: carried([-0.05, -0.3, -0.092], [-0.2, -0.95, 0]),
    kneeR: CHAMBER_KNEE,
  });
  // hunched over the chamber, away from the board
  const CHAMBER = pose(STANCE, {
    ...TIGHT,
    root: [0.42, 0.95, 0.04],
    yaw: BACK,
    twist: 10,
    tilt: -16,
    curl: -3,
    look: [290, -8],
    footL: HANGING,
    footR: CHAMBERED,
    kneeL: HANGING_KNEE,
    kneeR: CHAMBER_KNEE,
  });
  // head, hips and heel on one line, the trunk leaning 38 degrees away from the board
  const EXTENDED = pose(CHAMBER, {
    tilt: -38,
    curl: -6,
    look: [296, -8],
    handL: [-0.06, 0.02, 0.12],
    handR: [0.07, 0.0, 0.1],
    footL: carried([0.07, -0.56, 0.1], [-0.3, -0.95, 0.1]),
    footR: carried([0.87, -0.04, -0.092], TOES_DOWN),
    kneeR: [0, 1, 0],
  });
  // the smear: everything but the kicking leg already where it strikes, and the leg two thirds of
  // the way out along the line it will strike on, its knee bending away from us so it stays on it
  const THRUST = pose(EXTENDED, {
    footR: carried([0.51, -0.033, -0.14], [0.15, -0.35, -0.92]),
    kneeR: [0, 0, -1],
  });
  // the leg snaps back into the chamber in one frame and holds it two; it never drops straight
  // to the floor
  const RECHAMBER = pose(CHAMBER, {
    tilt: -14,
    twist: 6,
    look: [270, -6],
    footL: carried([0.0, -0.6, 0.09], [-0.5, -0.8, 0.3]),
    kneeL: [-0.8, -0.3, 0.5],
  });
  // the support foot lands first, on the ball it took off from, the kicking leg still up, and the
  // turn goes on: the kicking foot is set down toward the board, he faces it with that foot forward,
  // then steps it back into his stance. Yaw runs on past 360 so nothing turns back
  const TOUCHDOWN = pose(STANCE, {
    ...TIGHT,
    root: [0.43, 0.86, 0.03],
    yaw: 204,
    twist: 8,
    tilt: -8,
    curl: -2,
    look: [300, -4],
    footL: pivoted(STANCE.footL, [-0.75, -0.25, -0.6]),
    footR: carried([0.1, -0.32, -0.12], [0.3, -0.9, -0.3]),
    kneeL: [-0.6, 0, -0.8],
    kneeR: [0.4, 0.3, -0.85],
  });
  // the knees take it at the lowest point as the kicking foot comes down toward the board
  const ABSORB = pose(STANCE, {
    ...TIGHT,
    root: [0.47, 0.74, -0.01],
    yaw: 250,
    twist: 10,
    tilt: 4,
    curl: 0,
    look: [330, 0],
    footL: pivoted(STANCE.footL, [-0.2, -0.05, -0.98]),
    footR: planted([0.66, 0.08, -0.1], [0.62, 0, -0.78]),
    kneeL: [-0.2, 0, -0.98],
    kneeR: [0.6, 0, -0.8],
  });
  // facing the board, the kicking foot forward, his guard up
  const SQUARED = pose(STANCE, {
    root: [0.47, 0.77, -0.02],
    yaw: 296,
    twist: 6,
    tilt: 4,
    curl: 1,
    look: [358, 0],
    footL: pivoted(STANCE.footL, [0.5, -0.05, -0.86]),
    footR: planted([0.66, 0.08, -0.1], [0.9, 0, -0.42]),
    kneeL: [0.5, 0, -0.86],
    kneeR: [0.9, 0, -0.42],
  });
  // the kicking foot lifted and carried back past the support foot
  const STEP_BACK = pose(STANCE, {
    root: [0.22, 0.79, 0],
    yaw: 350,
    twist: -4,
    tilt: 5,
    curl: 1,
    look: [366, 0],
    footL: pivoted(STANCE.footL, [0.85, -0.05, -0.52]),
    footR: carried([0.0, -0.6, -0.14], [0.7, -0.3, -0.64]),
    kneeL: [0.85, 0, -0.5],
    kneeR: [0.7, 0, -0.7],
  });
  const STANCE_AGAIN = pose(STANCE, { yaw: STANCE.yaw + 360, look: [STANCE.look[0] + 360, 0] });
  const RISING = pose(STANCE_AGAIN, {
    root: [0.05, 0.78, 0],
    yaw: 410,
    twist: -6,
    tilt: 6,
    look: [368, 0],
    footL: pivoted(STANCE.footL, [0.92, -0.05, 0.3]),
  });
  const JUMPING_BACK_KICK = {
    name: 'Jumping back kick',
    frames: 70,
    keys: [
      [0, STANCE],
      [3, STANCE],
      [6, EYES_ON, 'out'],
      [14, EYES_ON],
      [17, LOAD, 'io'],
      [19, LOAD],
      [20, SPOT, 'lin'],
      [21, SHOULDERS, 'lin'],
      [22, HIPS, 'lin'],
      [24, TURNING, 'lin'],
      [27, BACK_TURNED, 'out'],
      [29, TAKE_OFF, 'lin'],
      [33, CHAMBER, 'out'],
      [35, CHAMBER],
      [36, THRUST, 'lin'],
      [37, EXTENDED, 'lin'],
      [43, RECHAMBER, 'lin'],
      [45, RECHAMBER],
      [46, TOUCHDOWN, 'lin'],
      [48, ABSORB, 'out'],
      [52, SQUARED, 'io'],
      [56, STEP_BACK, 'io'],
      [59, RISING, 'io'],
      [63, STANCE_AGAIN, 'io'],
      [69, STANCE_AGAIN],
    ],
    steps: [
      [0, 3],
      [15, 1],
      [46, 2],
      [60, 3],
    ],
    air: [29, 46],
    hit: 37,
    freeze: [38, 42],
    board: [1.2, 1.04],
    reach: [
      [1.05, 1.22],
      [0.86, 1.24],
    ],
    foot: 'footR',
    aim: [36, 42],
    split: 'level',
    smear: { 36: { part: LEG_R, point: 'heelR' } },
    streak: { point: 'heelR', from: 33, to: 37, speed: 4 },
    still: 39,
  };

  // the roundhouse and the side kick
  // roundhouse, rear leg, a head-high board: weight onto the lead foot 11-14, the knee driven up
  // and across 15-18, the hips over and the rear fist swung down 19-21, the knee turned over at the
  // board with the shin folded level behind it, held to 23; the shin snapped round in that level,
  // smeared at 24, the instep at 25 with the trunk leaning back, a 5-frame freeze, one frame carried
  // through, the knee back to the chamber by 35, the support foot turning back by 38, the foot set
  // down in its place by 41; on twos but for 21-31
  const RH_PIVOTED = pivoted(STANCE.footL, [-0.98, -0.12, -0.15]);
  // the rear foot on its ball: the stance's toe tipped down
  const RH_PEELED = pivoted(STANCE.footR, along(STANCE.footR.toe, [0, -1, 0], 0.35));
  // the guard the kick holds, the lead fist up at the face and the rear one dropping to swing back;
  // the poses on the way there and back mix the stance's guard with it
  const RH_GUARD_L = [-0.15, 0.1, 0.3];
  const RH_DROP_R = [0.12, -0.06, 0.12];
  const LOAD_RH = pose(STANCE, {
    root: [0.1, 0.76, 0.02],
    yaw: 62,
    tilt: 7,
    footR: RH_PEELED,
    kneeR: [0.45, 0, 1],
    handL: mix(STANCE.handL, RH_GUARD_L, 0.35),
    handR: mix(STANCE.handR, RH_DROP_R, 0.1),
  });
  const DRIVE_RH = pose(STANCE, {
    root: [0.22, 0.78, 0.03],
    yaw: 45,
    twist: 6,
    tilt: 5,
    curl: 1,
    look: [7, 1],
    footL: pivoted(STANCE.footL, [1, -0.05, 0]),
    footR: carried([-0.2, -0.39, 0.34], [-0.31, -0.94, -0.11]),
    kneeL: [0.8, 0, 0.1],
    kneeR: [0.81, 0.11, 0.58],
    handL: mix(STANCE.handL, RH_GUARD_L, 0.45),
    handR: mix(STANCE.handR, RH_DROP_R, 0.2),
  });
  const KNEE_UP_RH = pose(STANCE, {
    root: [0.3, 0.8, 0.03],
    yaw: 12,
    twist: 14,
    tilt: 0,
    curl: 0,
    look: [6, 2],
    footL: pivoted(STANCE.footL, [0.17, -0.08, -0.98]),
    footR: carried([0.39, -0.24, 0.23], [-0.15, -0.98, 0.15]),
    kneeL: [0.6, 0, -0.6],
    kneeR: [0.46, 0.88, 0.15],
    handL: mix(STANCE.handL, RH_GUARD_L, 0.65),
    handR: mix(STANCE.handR, RH_DROP_R, 0.35),
  });
  // the hips over: the knee points at the board above his hip, the shin folded level behind it
  // toward us, the rear fist down by his hip
  const CHAMBER_RH = pose(STANCE, {
    root: [0.42, 0.9, 0.04],
    yaw: -60,
    twist: 25,
    tilt: -12,
    curl: -3,
    look: [5, 6],
    footL: RH_PIVOTED,
    footR: carried([0.1, 0.24, 0.46], [-0.6, -0.35, 0.72]),
    kneeL: [0.4, 0, -0.9],
    kneeR: [0.85, 0.44, -0.31],
    handL: RH_GUARD_L,
    handR: [0.03, -0.3, -0.16],
    elbowR: [0.5, -0.6, -1],
  });
  // hands run straight between keys: on the way into the chamber and out of it the rear fist goes
  // round his side, not through him
  const PASS_RH = pose(CHAMBER_RH, {
    root: [0.38, 0.86, 0.04],
    yaw: -25,
    twist: 18,
    tilt: -6,
    footR: carried([0.2, 0.06, 0.4], [-0.3, -0.7, 0.6]),
    kneeR: [0.7, 0.6, 0.2],
    handR: [0.36, -0.3, -0.04],
    elbowR: [0.6, -0.7, -0.5],
  });
  const RECHAMBER_RH = pose(CHAMBER_RH, { handR: [0.36, -0.3, -0.04], elbowR: [0.6, -0.7, -0.5] });
  const GUARDED_RH = pose(CHAMBER_RH, { handR: RH_DROP_R, elbowR: [0.6, -1, -0.5] });
  // the smear: only the leg has moved, the shin two thirds of the way round, nearly out along the
  // line it strikes on
  const SNAP_RH = pose(CHAMBER_RH, {
    footR: carried([0.7, 0.5, 0.32], [0.7, 0.5, 0.5]),
    kneeR: [0.4, 0.8, -0.45],
  });
  // the instep at the board, the leg near level from a trunk leaning back
  const STRUCK_RH = pose(CHAMBER_RH, {
    root: [0.44, 0.94, 0.04],
    yaw: -66,
    tilt: -32,
    curl: -6,
    look: [4, 10],
    footR: carried([0.76, 0.48, 0.16], [0.82, 0.55, 0.15]),
    kneeR: [0.3, 0.8, -0.5],
    handL: [-0.14, 0.13, 0.29],
    handR: [-0.08, -0.38, -0.38],
    elbowR: [0.2, -0.3, -1],
  });
  // carried through: the foot a little further along its line
  const THROUGH_RH = pose(STRUCK_RH, { footR: carried([0.785, 0.5, 0.16], [0.82, 0.55, 0.15]) });
  const TURN_BACK_RH = pose(STANCE, {
    root: [0.36, 0.82, 0.03],
    yaw: 0,
    twist: 12,
    tilt: -4,
    look: [6, 2],
    footL: pivoted(STANCE.footL, [0.34, -0.06, -0.94]),
    footR: carried([-0.25, -0.55, 0.1], [0.2, -0.6, 0.8]),
    kneeL: [0.6, 0, -0.5],
    kneeR: [0.3, 0.2, 1],
    handL: mix(STANCE.handL, RH_GUARD_L, 0.6),
    handR: mix(STANCE.handR, RH_DROP_R, 0.3),
  });
  const SET_DOWN_RH = pose(STANCE, {
    root: [0.14, 0.78, 0.02],
    yaw: 50,
    tilt: 4,
    footL: pivoted(STANCE.footL, [0.98, -0.02, 0.05]),
    footR: RH_PEELED,
    kneeL: [0.8, 0, 0.4],
  });
  const ROUNDHOUSE_KICK = {
    name: 'Roundhouse kick',
    frames: 70,
    keys: [
      [0, STANCE],
      [10, STANCE],
      [13, LOAD_RH, 'io'],
      [14, LOAD_RH],
      [16, DRIVE_RH, 'io'],
      [18, KNEE_UP_RH, 'lin'],
      [20, PASS_RH, 'lin'],
      [21, CHAMBER_RH, 'lin'],
      [23, CHAMBER_RH],
      [24, SNAP_RH],
      [25, STRUCK_RH],
      [30, STRUCK_RH],
      [31, THROUGH_RH],
      [34, RECHAMBER_RH, 'out'],
      [35, GUARDED_RH],
      [38, TURN_BACK_RH, 'lin'],
      [41, SET_DOWN_RH, 'lin'],
      [55, STANCE, 'io'],
      [69, STANCE],
    ],
    steps: [
      [0, 3],
      [11, 2],
      [21, 1],
      [32, 2],
      [56, 3],
    ],
    hit: 25,
    freeze: [26, 30],
    board: [1.23, 1.44],
    reach: [
      [1.21, 1.24],
      [1.4, 1.47],
    ],
    foot: 'footR',
    aim: [24, 31],
    split: 'level',
    smear: { 24: { part: LEG_R, point: 'tipR' } },
    still: 27,
  };

  // side kick, lead leg, a chest-high board: the rear foot slides up 11-12, the lead knee up over
  // the belt beside his trunk with the heel cocked at the board 15-18 and held, the thrust smeared at
  // 21, the heel at 22, a 5-frame freeze, one frame pushed through, the heel back along its line by
  // 31, the lead foot down in its place by 35, the rear foot back by 41; on twos but for 19-28
  const SLID = planted([-0.04, 0.09, -0.05], [-0.42, -0.12, 0.9]);
  const SK_PIVOTED = pivoted(SLID, [-0.98, -0.12, 0.14]);
  // the lead fist drawn up and back, clear of the knee; the rear one keeps the stance's guard
  const SK_GUARD_L = [-0.24, 0.12, 0.12];
  const SLIDE_SK = pose(STANCE, {
    root: [0.1, 0.77, -0.01],
    yaw: 80,
    tilt: 2,
    twist: -4,
    footL: pivoted(STANCE.footL, [0.92, -0.22, 0.32]),
    footR: SLID,
    kneeR: [0.1, 0, 1],
    handL: mix(STANCE.handL, SK_GUARD_L, 0.5),
  });
  const CHAMBER_SK = pose(STANCE, {
    root: [0.04, 0.88, 0],
    yaw: 96,
    twist: 0,
    tilt: -22,
    curl: -6,
    look: [8, 2],
    footL: carried([0.41, 0.12, 0.1], [0.02, -0.16, 0.99]),
    footR: SK_PIVOTED,
    kneeL: [0.1, 0.6, 0.8],
    kneeR: [0.1, 0, 1],
    handL: SK_GUARD_L,
  });
  // the smear: the leg thrusts and the trunk is a frame behind it
  const THRUST_SK = pose(CHAMBER_SK, {
    root: [0.06, 0.9, 0],
    tilt: -30,
    footL: carried([0.7, 0.2, 0.06], [0.02, -0.16, 0.99]),
    kneeL: [0.05, 0.3, 1],
  });
  const STRUCK_SK = pose(CHAMBER_SK, {
    root: [0.11, 0.96, 0],
    yaw: 100,
    twist: -4,
    tilt: -64,
    curl: -12,
    look: [8, 6],
    footL: carried([0.94, 0.17, 0.06], [0.02, -0.16, 0.99]),
    kneeL: [0, 1, 0.3],
    handL: [-0.24, 0.12, 0.24],
    handR: add(STANCE.handR, [-0.01, 0.05, -0.03]),
    elbowL: [-0.4, -1, -0.2],
  });
  const THROUGH_SK = pose(STRUCK_SK, { footL: carried([0.97, 0.17, 0.06], [0.02, -0.16, 0.99]) });
  const SET_DOWN_SK = pose(STANCE, {
    root: [0.1, 0.78, 0],
    yaw: 78,
    tilt: 2,
    footR: SLID,
    kneeR: [0.1, 0, 1],
  });
  const SIDE_KICK = {
    name: 'Side kick',
    frames: 65,
    keys: [
      [0, STANCE],
      [10, STANCE],
      [12, SLIDE_SK, 'out'],
      [14, SLIDE_SK],
      [18, CHAMBER_SK, 'out'],
      [20, CHAMBER_SK],
      [21, THRUST_SK],
      [22, STRUCK_SK],
      [27, STRUCK_SK],
      [28, THROUGH_SK],
      [31, CHAMBER_SK, 'out'],
      [32, CHAMBER_SK],
      [35, SET_DOWN_SK, 'io'],
      [41, pose(STANCE, { root: [0.02, 0.79, 0] }), 'io'],
      [53, STANCE, 'io'],
      [64, STANCE],
    ],
    steps: [
      [0, 3],
      [11, 2],
      [19, 1],
      [29, 2],
      [54, 3],
    ],
    hit: 22,
    freeze: [23, 27],
    board: [1.05, 1.14],
    reach: [
      [1.02, 1.06],
      [1.08, 1.2],
    ],
    foot: 'footL',
    aim: [21, 28],
    split: 'level',
    smear: { 21: { part: LEG_L, point: 'heelL' } },
    streak: { point: 'heelL', from: 19, to: 23, speed: 3 },
    still: 24,
  };

  F.register({
    size: SIZE,
    paint,
    points,
    loose: LOOSE,
    rest: STANCE,
    bow: BOW,
    kicks: {
      'jumping-back-kick': JUMPING_BACK_KICK,
      'roundhouse-kick': ROUNDHOUSE_KICK,
      'side-kick': SIDE_KICK,
    },
  });
})();
