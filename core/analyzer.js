// Turns poses into reps with form measurements. Feed it one pose per camera frame.
import { J, angleAt, angle3, vis, median, bodyScale } from './pose.js';
import { Smoother, Despiker, RepCounter } from './reps.js';
import { LIFTS } from './lifts.js';

const SIDE = {
  l: { sh: J.lShoulder, el: J.lElbow, wr: J.lWrist, hip: J.lHip, kn: J.lKnee, an: J.lAnkle },
  r: { sh: J.rShoulder, el: J.rElbow, wr: J.rWrist, hip: J.rHip, kn: J.rKnee, an: J.rAnkle },
};
const TRIPLE = { Elbow: ['sh', 'el', 'wr'], Knee: ['hip', 'kn', 'an'], Hip: ['sh', 'hip', 'kn'] };
const MIN_VIS = 0.5, SIDE_POWER = 8;

// The tracker guesses joints that are outside the picture. Treat those as not seen.
const seen = (p) => (p.x < -0.03 || p.x > 1.03 || p.y < -0.03 || p.y > 1.03 ? 0 : vis(p));

// Which way the person faces: 'side', 'angle' or 'front' (front or back).
export function viewOf(pose, aspect, world) {
  if (world) {
    const a = world[J.lShoulder], b = world[J.rShoulder];
    const w = Math.hypot(a.x - b.x, a.y - b.y), all = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) || 1;
    const k = w / all;
    return k > 0.85 ? 'front' : k > 0.5 ? 'angle' : 'side';
  }
  return 'angle';
}

export class Analyzer {
  constructor(liftId, { trimmed = false } = {}) {
    this.lift = LIFTS[liftId]; this.id = liftId;
    const c = { ...this.lift.count }; if (trimmed) c.startBent = true;
    this.main = new RepCounter(c);
    this.smooth = new Smoother(); this.countSmooth = new Smoother();
    this.despike = new Despiker(this.lift.spikeMs || 170); this.despikeCount = new Despiker(this.lift.spikeMs || 170);
    this.sideSmooth = { l: new Smoother(), r: new Smoother() };
    this.w = { l: 0, r: 0 }; this.log = []; this.reps = []; this.lostSince = null; this.lost = false; this.views = {};
  }

  // Joint angle for one side: blends what the picture shows with the tracker's 3D guess.
  sideAngle(pose, world, aspect, s) {
    const [a, b, c] = TRIPLE[this.lift.joint].map((k) => SIDE[s][k]);
    const v = Math.min(seen(pose[a]), seen(pose[b]), seen(pose[c]));
    const deg = this.blend(pose, world, aspect, a, b, c);
    // Rows, pulldowns and presses also swing the upper arm, which is often easier to see than the elbow bend
    if (this.lift.reach) return { v, deg, count: this.reach(pose, world, aspect, a, c) };
    const k = this.lift.withArm;
    const count = k ? deg * (1 - k) + k * this.blend(pose, world, aspect, SIDE[s].hip, SIDE[s].sh, SIDE[s].el) : deg;
    return { v, deg, count };
  }
  // Hand-to-shoulder distance, scaled so a straight arm is about 170. Lying on a bench, the tracker
  // loses the elbow all the time but still knows where the hand is.
  reach(pose, world, aspect, sh, wr) {
    const flat = Math.hypot((pose[sh].x - pose[wr].x) * aspect, pose[sh].y - pose[wr].y);
    if (!world) return flat * 400;
    const deep = Math.hypot(world[sh].x - world[wr].x, world[sh].y - world[wr].y, world[sh].z - world[wr].z);
    return (this.scale ? (flat / this.scale + deep) / 2 : deep) * 340;
  }
  blend(pose, world, aspect, a, b, c) {
    const flat = angleAt(pose[a], pose[b], pose[c], aspect), deep = world ? angle3(world[a], world[b], world[c]) : flat;
    return flat == null ? deep : (flat + deep) / 2;
  }

  push(pose, world, t, aspect) {
    if (!pose) return this.miss(t);
    if (this.lift.reach && world) {
      const k = bodyScale(pose, world, aspect);
      if (k) this.scale = this.scale ? this.scale + 0.03 * (k - this.scale) : k;
    }
    const L = this.sideAngle(pose, world, aspect, 'l'), R = this.sideAngle(pose, world, aspect, 'r');
    this.w.l += 0.08 * (L.v - this.w.l); this.w.r += 0.08 * (R.v - this.w.r);
    if (Math.max(L.v, R.v) < MIN_VIS) return this.miss(t);
    const bothSeen = L.v >= MIN_VIS && R.v >= MIN_VIS;
    // Weight each side by how clearly it has been seen lately, so the answer doesn't jump between arms
    const wl = this.w.l ** SIDE_POWER + 1e-6, wr = this.w.r ** SIDE_POWER + 1e-6;
    const mix = (k) => (L[k] * wl + R[k] * wr) / (wl + wr);
    this.lostSince = null; this.lost = false;
    const deg = this.smooth.push(this.despike.push(mix('deg'), t), t), own = this.lift.withArm || this.lift.reach;
    const signal = own ? this.countSmooth.push(this.despikeCount.push(mix('count'), t), t) : deg;
    const view = viewOf(pose, aspect, world); this.views[view] = (this.views[view] || 0) + 1;
    const extra = this.extras(pose, world, aspect);
    // Pushups only count while the body is near the floor, so standing up afterwards isn't a rep
    if (this.lift.lying && extra.lean != null && view !== 'front') {
      this.tilt = this.tilt == null ? extra.lean : this.tilt + 0.15 * (extra.lean - this.tilt);
      if (this.tilt < 38) { this.upright = true; return { deg, rep: null, lost: false, bending: false }; }
      if (this.upright) { this.upright = false; this.main.rest(); }
    }
    this.log.push({
      t, deg, sig: signal, view, l: L.v >= MIN_VIS ? this.sideSmooth.l.push(L.deg, t) : null, r: R.v >= MIN_VIS ? this.sideSmooth.r.push(R.deg, t) : null, bothSeen,
      ...extra,
    });
    if (this.log.length > 9000) this.log.splice(0, 3000); // about five minutes
    const done = this.main.push(signal, t);
    let rep = null;
    if (done) { rep = this.measure(done); this.reps.push(rep); }
    return { deg, rep, lost: false, bending: this.main.bending };
  }

  miss(t) {
    this.lostSince ??= t;
    if (t - this.lostSince > 700) this.lost = true;
    return { deg: null, rep: null, lost: this.lost, bending: false };
  }

  extras(p, w, aspect) {
    const ok = (...i) => i.every((k) => vis(p[k]) >= MIN_VIS);
    const s = this.w.l >= this.w.r ? SIDE.l : SIDE.r, o = {};
    if (ok(s.sh, s.hip)) o.lean = Math.atan2(Math.abs(p[s.sh].x - p[s.hip].x) * aspect, p[s.hip].y - p[s.sh].y) * 180 / Math.PI;
    if (ok(s.hip, s.sh, s.el)) o.arm = angleAt(p[s.hip], p[s.sh], p[s.el], aspect);
    if (ok(s.sh, s.hip, s.an)) o.line = angleAt(p[s.sh], p[s.hip], p[s.an], aspect);
    if (ok(s.hip, s.kn)) {
      const thigh = Math.hypot((p[s.hip].x - p[s.kn].x) * aspect, p[s.hip].y - p[s.kn].y);
      this.thigh = Math.max((this.thigh || 0) * 0.999, thigh);
      o.hipDepth = (p[s.hip].y - p[s.kn].y) / this.thigh; // -1 standing, 0 hips level with knees
    }
    if (ok(J.lShoulder, J.lWrist, J.rShoulder, J.rWrist)) { o.lHand = p[J.lWrist].y - p[J.lShoulder].y; o.rHand = p[J.rWrist].y - p[J.rShoulder].y; }
    if (ok(J.lKnee, J.rKnee, J.lAnkle, J.rAnkle)) {
      const a = Math.abs(p[J.lAnkle].x - p[J.rAnkle].x);
      if (a * aspect > 0.04) o.kneeRatio = Math.abs(p[J.lKnee].x - p[J.rKnee].x) / a;
    }
    return o;
  }

  // Middle of the time spent at the bent end
  midBent(bottom, rep) { return bottom.length ? (bottom[0].t + bottom.at(-1).t) / 2 : rep.tLeave; }

  // Once the set is over, the end of every rep is known: measure the real top and the real lowering time
  refine() {
    this.reps.forEach((r, i) => {
      const next = this.reps[i + 1], f = this.log.filter((x) => x.t >= r.t0 && x.t <= (next ? next.tBent : r.t1 + 1500));
      const after = f.filter((x) => x.t >= r.t1); if (after.length < 3) return;
      const top = Math.max(...after.map((x) => x.deg)), hit = after.find((x) => x.deg >= top - 8);
      r.long = top; r.swing = top - r.bent; r.half = false;
      if (this.lift.lowering === 'straighten' && hit) r.lowerMs = r.straightMs = hit.t - this.midBent(f.filter((x) => x.t <= r.t1 && x.deg <= r.bent + 8), r);
    });
    const best = Math.max(...this.reps.map((r) => r.swing));
    if (this.reps.length > 2) this.reps.forEach((r) => { r.vsBest = r.swing / best; });
    return this.reps;
  }

  measure(raw) {
    const f = this.log.filter((x) => x.t >= raw.t0 && x.t <= raw.t1), rep = { ...raw };
    if ((this.lift.withArm || this.lift.reach) && f.length) { // report the elbow itself, not the counting signal
      const d = f.map((x) => x.deg); rep.bent = Math.min(...d); rep.long = Math.max(...d); rep.swing = rep.long - rep.bent;
      rep.tLeave = f.findLast((x) => x.deg <= rep.bent + 8)?.t ?? rep.tLeave; rep.at = d.at(-1);
    }
    const vals = (k, g = f) => g.map((x) => x[k]).filter((x) => x != null);
    const range = (a) => { if (a.length < 5) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.95)] - s[Math.floor(s.length * 0.05)]; };
    const bottom = f.filter((x) => x.deg <= rep.bent + 8);
    const count = {}; f.forEach((x) => { count[x.view] = (count[x.view] || 0) + 1; });
    const view = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || 'angle';
    // A rep is counted at about three quarters of the way back, so stretch that part to the full move.
    const share = Math.min(1, Math.max(0.4, (rep.at - rep.bent - 8) / Math.max(1, rep.long - rep.bent - 16)));
    const bendMs = rep.half ? null : (bottom[0]?.t ?? rep.tBent) - rep.t0, 
      straightMs = (rep.t1 - this.midBent(bottom, rep)) / share;
    const prev = this.reps.at(-1), gap = prev ? rep.t1 - prev.t1 : Infinity, own = rep.tLeave - rep.t0 + straightMs;
    const out = {
      ...rep, view, ms: gap < own * 2 ? gap : own, bendMs, straightMs,
      lowerMs: this.lift.lowering === 'bend' ? bendMs : straightMs,
      leanMove: range(vals('lean')), leanMax: vals('lean').length ? Math.max(...vals('lean')) : null,
      armMove: view === 'front' ? null : range(vals('arm')),
      bodyLine: view === 'front' ? null : median(vals('line')),
      hipDepth: vals('hipDepth', bottom).length ? Math.max(...vals('hipDepth', bottom)) : null,
      kneeRatio: view === 'front' ? median(vals('kneeRatio', bottom)) : null,
      balance: null, hipsFirst: null,
    };
    // Left/right: only when both arms were really in view and we're not side-on
    const both = f.filter((x) => x.bothSeen);
    if (view === 'front' && both.length > f.length * 0.85 && both.length > 6 && this.lift.joint === 'Elbow') {
      // How far each hand travelled, as a percent difference. Plus: the left hand moved further.
      const l = range(vals('lHand', both)), r = range(vals('rHand', both));
      if (l && r) out.balance = 200 * (l - r) / (l + r);
    }
    const best = Math.max(...this.reps.map((x) => x.swing), 0);
    if (this.reps.length >= 2) out.vsBest = out.swing / best;
    if (this.id === 'deadlift' && view === 'side') {
      // How much further you fold forward early in the pull: hips rising before the chest
      const pull = f.filter((x) => x.t >= rep.tLeave && x.t <= rep.tLeave + (rep.t1 - rep.tLeave) * 0.5), l = vals('lean', pull);
      if (l.length > 3) out.hipsFirst = Math.max(...l) - l[0];
    }
    return out;
  }
}
