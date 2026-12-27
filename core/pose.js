// Pure pose maths. No screen, camera or browser code in /core, so Phase 2 can reuse it.
// A pose is an array of 33 points {x, y, z, visibility}, x and y as fractions of the frame.
export const J = {
  nose: 0, lEar: 7, rEar: 8,
  lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28,
  lHeel: 29, rHeel: 30, lToe: 31, rToe: 32,
};

export const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];

export const ANGLES = {
  lElbow: [11, 13, 15], rElbow: [12, 14, 16],
  lShoulder: [23, 11, 13], rShoulder: [24, 12, 14],
  lHip: [11, 23, 25], rHip: [12, 24, 26],
  lKnee: [23, 25, 27], rKnee: [24, 26, 28],
};

// Angle at b in degrees (0 to 180). aspect = frame width / height, because
// x and y are fractions of different lengths.
export function angleAt(a, b, c, aspect = 1) {
  const ux = (a.x - b.x) * aspect, uy = a.y - b.y;
  const vx = (c.x - b.x) * aspect, vy = c.y - b.y;
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (d < 1e-9) return null;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180 / Math.PI;
}

export const vis = (p) => (p && p.visibility != null ? p.visibility : 0);

// Every joint angle whose three points can really be seen. Unseen ones are left out, never guessed.
export function jointAngles(pose, aspect, minVis = 0.5) {
  const out = {};
  for (const [name, [a, b, c]] of Object.entries(ANGLES)) {
    if (Math.min(vis(pose[a]), vis(pose[b]), vis(pose[c])) < minVis) continue;
    const deg = angleAt(pose[a], pose[b], pose[c], aspect);
    if (deg != null) out[name] = deg;
  }
  return out;
}

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function angle3(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const d = Math.hypot(...u) * Math.hypot(...v);
  if (d < 1e-9) return null;
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / d))) * 180 / Math.PI;
}

// Picture size of the body, corrected for pose, so walking toward the phone is noticed but bending isn't.
const RODS = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [12, 14], [23, 25], [24, 26]];
export function bodyScale(pose, world, aspect) {
  let a = 0, b = 0;
  for (const [i, j] of RODS) {
    if (Math.min(vis(pose[i]), vis(pose[j])) < 0.5) continue;
    a += Math.hypot((pose[i].x - pose[j].x) * aspect, pose[i].y - pose[j].y);
    b += Math.hypot(world[i].x - world[j].x, world[i].y - world[j].y);
  }
  return b > 0.15 ? a / b : null;
}
