// Counts reps from one joint-angle signal. No camera, screen or browser code.
// Every lift is described the same way: the joint is long (a big angle) at one end of the
// rep and bent (a small angle) at the other. A rep is long, bent, long again.
import { median } from './pose.js';

// Smooths jitter when still, but follows fast movement closely (One Euro filter).
export class Smoother {
  constructor(minCutoff = 1.6, beta = 0.02) { this.mc = minCutoff; this.b = beta; this.x = null; this.dx = 0; this.t = 0; }
  push(v, t) {
    if (this.x == null || t - this.t > 1000) { this.x = v; this.dx = 0; this.t = t; return v; }
    const dt = Math.max(1, t - this.t) / 1000; this.t = t;
    const a = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    const dx = (v - this.x) / dt;
    this.dx += a(1) * (dx - this.dx);
    this.x += a(this.mc + this.b * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}

// Removes jumps that last only a frame or two: the middle value of the last moment.
export class Despiker {
  constructor(ms) { this.ms = ms; this.buf = []; }
  push(v, t) {
    this.buf.push({ v, t });
    while (this.buf[0].t < t - this.ms) this.buf.shift();
    return median(this.buf.map((x) => x.v));
  }
}

export class RepCounter {
  // minSwing: smallest movement that can be a rep, in degrees
  // bentBelow: the joint has to bend at least this far
  // halfTop: what counts as fully long when a set begins bent
  // startBent: the first rep may begin at the bent end (overhead press, deadlift, trimmed videos)
  constructor({ minSwing, bentBelow, longAbove = 0, startBent = false, minMs = 300, minBentMs = 130, halfTop = 165 }) {
    Object.assign(this, { minSwing, bentBelow, longAbove, startBent, minMs, minBentMs, halfTop });
    this.reps = []; this.phase = null; this.hi = null; this.lo = null;
  }
  get swingNeeded() {
    const m = this.reps.length >= 2 ? median(this.reps.slice(-6).map((r) => r.swing)) : 0;
    return Math.max(this.minSwing, 0.5 * m);
  }
  // Forget the half-done movement, keep the reps
  rest() { this.phase = null; }
  // Returns the finished rep, or null.
  push(v, t) {
    if (this.phase == null) {
      this.hi = this.lo = { v, t };
      this.phase = 'start'; this.nearHi = t; return null;
    }
    const D = this.swingNeeded;
    if (this.phase === 'start') {
      if (v > this.hi.v) this.hi = { v, t };
      if (v < this.lo.v) this.lo = { v, t };
      if (this.hi.v - v >= D * 0.5) { this.phase = 'long'; } // began long, now bending
      else if (v - this.lo.v >= D * 0.5) {
        if (this.startBent && this.lo.v < this.bentBelow) { this.phase = 'bent'; this.bentAt = this.lo.t; this.from = { v: null, t: this.lo.t }; this.nearLo = this.lo.t; }
        else { this.phase = 'long'; this.hi = { v, t }; }
      }
      if (this.phase === 'start') return null;
    }
    if (this.phase === 'long') {
      if (v >= this.hi.v) this.hi = { v, t };
      if (v >= this.hi.v - 8) this.nearHi = t;
      if (this.hi.v - v >= D * 0.6 && v < this.bentBelow + 15) {
        this.phase = 'bent'; this.lo = { v, t }; this.bentAt = t; this.from = { v: this.hi.v, t: this.nearHi };
      }
      return null;
    }
    // bent
    if (v < this.lo.v) { this.lo = { v, t }; this.up = null; }
    if (v <= this.lo.v + 8 && !this.up) this.nearLo = t;
    if (v - this.lo.v >= D * 0.75 && (!this.up || v > this.up.v)) this.up = { v, t };
    // A first rep that began bent has no top to compare with, so it must straighten properly
    const top = this.from.v ?? Math.max(this.lo.v + D * 1.35, this.longAbove, this.halfTop);
    const back = v - this.lo.v >= D * 0.75 && v >= this.lo.v + 0.75 * (top - this.lo.v) && v >= this.longAbove;
    // Turned around before getting back to the top: still a rep, just not a finished one
    const cut = !back && this.up && this.up.v - v >= D * 0.5 && this.up.v >= this.longAbove && this.up.v - this.lo.v >= D * 0.95;
    if (!back && !cut) return null;
    const end = cut ? this.up : { v, t };
    const good = this.lo.v < this.bentBelow && Math.max(end.v, this.from.v ?? end.v) - this.lo.v >= D * 0.9 && end.t - this.from.t >= this.minMs
      && end.t - this.bentAt >= this.minBentMs; // a tracking glitch snaps down and back faster than any person
    // Counted on the way up, so the top of this rep isn't known yet. Until it is, use the top before it.
    const long = cut ? end.v : Math.max(end.v, this.from.v ?? end.v);
    const rep = good ? {
      n: this.reps.length + 1, t0: this.from.t, tBent: this.lo.t, tLeave: this.nearLo ?? this.lo.t, t1: end.t, at: end.v,
      bent: this.lo.v, long, swing: long - this.lo.v, half: this.from.v == null,
    } : null;
    this.phase = 'long'; this.hi = end; this.nearHi = end.t; this.up = null;
    if (rep) this.reps.push(rep);
    return rep;
  }
  // How far through the bend we are, 0 (long) to 1 (bent). For live cues.
  get bending() { return this.phase === 'bent'; }
}
