import { BONES, ANGLES, vis } from '../core/pose.js';

// canvas has the video's own pixel size and sits exactly over it
export function drawPose(ctx, pose, angles, mirrored) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!pose) return;
  const u = Math.max(w, h) / 640, X = (p) => (mirrored ? 1 - p.x : p.x) * w, Y = (p) => p.y * h;
  ctx.lineCap = 'round';
  for (const pass of [['rgba(8,20,54,.7)', 10], ['#ffc61a', 5]]) {
    ctx.strokeStyle = pass[0]; ctx.lineWidth = pass[1] * u;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      if (Math.min(vis(pose[a]), vis(pose[b])) < 0.5) continue;
      ctx.moveTo(X(pose[a]), Y(pose[a])); ctx.lineTo(X(pose[b]), Y(pose[b]));
    }
    ctx.stroke();
  }
  ctx.font = `800 ${24 * u}px "Barlow Condensed", sans-serif`;
  ctx.textBaseline = 'middle';
  for (const [name, deg] of Object.entries(angles)) {
    const p = pose[ANGLES[name][1]];
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(p), Y(p), 6 * u, 0, 7); ctx.fill();
    const left = (name[0] === 'l') === mirrored;
    ctx.textAlign = left ? 'right' : 'left';
    const tx = X(p) + (left ? -12 : 12) * u, s = Math.round(deg) + '°';
    ctx.lineWidth = 5 * u; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineJoin = 'round';
    ctx.strokeText(s, tx, Y(p)); ctx.fillText(s, tx, Y(p));
  }
}
