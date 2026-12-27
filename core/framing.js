// Before the set: is everything we need in the picture? If not, what should the person do?
import { J, vis } from './pose.js';
import { viewOf } from './analyzer.js';

const PARTS = {
  full: { legs: [[J.lKnee, J.lAnkle], [J.rKnee, J.rAnkle]], arms: [[J.lElbow], [J.rElbow]], body: [[J.lShoulder, J.lHip], [J.rShoulder, J.rHip]] },
  upper: { arms: [[J.lElbow, J.lWrist], [J.rElbow, J.rWrist]], body: [[J.lShoulder], [J.rShoulder]] },
};
const EDGE = 0.015;

export function checkFrame(lift, pose, world, aspect) {
  if (!pose) return { ok: false, say: 'I can\'t see you yet. Step into the picture.' };
  const parts = PARTS[lift.need], out = { top: 0, bottom: 0, left: 0, right: 0 }, unclear = [];
  let any = false;
  for (const [name, sides] of Object.entries(parts)) {
    // One clear side is enough: from the side, the far arm and leg are hidden
    const best = sides.map((ids) => Math.min(...ids.map((i) => {
      const p = pose[i], inside = p.x > EDGE && p.x < 1 - EDGE && p.y > EDGE && p.y < 1 - EDGE;
      return inside ? vis(p) : -1;
    })));
    if (Math.max(...best) >= 0.5) continue;
    any = true;
    let off = false;
    for (const ids of sides) for (const i of ids) {
      const p = pose[i];
      if (p.y <= EDGE) { out.top++; off = true; } if (p.y >= 1 - EDGE) { out.bottom++; off = true; }
      if (p.x <= EDGE) { out.left++; off = true; } if (p.x >= 1 - EDGE) { out.right++; off = true; }
    }
    if (!off) unclear.push(name);
  }
  if (any) {
    if ((out.top && out.bottom) || (out.left && out.right)) return { ok: false, say: 'Move the phone further back.' };
    if (out.bottom) return { ok: false, say: lift.need === 'full' ? 'I can\'t see your feet. Tilt the phone down or move it back.' : 'Tilt the phone down a little.' };
    if (out.top) return { ok: false, say: 'Tilt the phone up a little.' };
    if (out.left || out.right) return { ok: false, say: 'You\'re off to one side. Turn the phone toward you.' };
    return { ok: false, say: `I can't see your ${unclear[0] === 'body' ? 'body' : unclear[0]} clearly. Move the phone or turn on more light.` };
  }
  const pts = [J.nose, J.lShoulder, J.rShoulder, J.lHip, J.rHip, J.lKnee, J.rKnee, J.lAnkle, J.rAnkle].map((i) => pose[i]).filter((p) => vis(p) > 0.5);
  const xs = pts.map((p) => p.x * aspect), ys = pts.map((p) => p.y);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < (lift.need === 'full' ? 0.3 : 0.17)) return { ok: false, say: 'You\'re too far away. Bring the phone closer.' };
  const wristsUp = Math.min(pose[J.lWrist].y, pose[J.rWrist].y) < pose[J.nose].y;
  if (lift.name === 'Overhead press' && !wristsUp && pose[J.nose].y < 0.2) return { ok: false, say: 'Leave room above your head. Move the phone back.' };
  const view = viewOf(pose, aspect, world);
  const hint = lift.view.best === 'side' && view === 'front' ? 'I get a better look from your side.' : lift.view.best === 'front' && view === 'side' ? 'I get a better look from the front.' : null;
  return { ok: true, say: null, hint };
}
