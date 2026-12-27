// One set from start to finish: frame check, countdown, counting, end. Pure logic, driven by push().
import { LIFTS } from './lifts.js';
import { Analyzer } from './analyzer.js';
import { Coach, summarize } from './coach.js';
import { checkFrame } from './framing.js';
import { median, bodyScale } from './pose.js';

const HOLD_MS = 1200, COUNT_FROM = 5, IDLE_MS = 20000, GONE_MS = 5000, REMIND_MS = 6000;

export class Session {
  // on(event) gets {type: 'say'|'status'|'count'|'rep'|'cue'|'done', ...}
  constructor(liftId, { fromVideo = false, on = () => {} } = {}) {
    this.id = liftId; this.lift = LIFTS[liftId]; this.on = on; this.fromVideo = fromVideo;
    this.analyzer = new Analyzer(liftId, { trimmed: fromVideo }); this.coach = new Coach(this.lift);
    this.state = fromVideo ? 'set' : 'frame'; this.scales = []; this.lastSay = {};
  }
  say(text, t, key = text, every = 0) {
    if (every && t - (this.lastSay[key] ?? -1e9) < every) return;
    this.lastSay[key] = t; this.on({ type: 'say', text });
  }
  status(text, tone = 'info') { if (text !== this.statusText) { this.statusText = text; this.on({ type: 'status', text, tone }); } }

  push(pose, world, t, aspect) {
    if (this.state === 'frame' || this.state === 'countdown') return this.before(pose, world, t, aspect);
    if (this.state === 'set') return this.during(pose, world, t, aspect);
    return null;
  }

  before(pose, world, t, aspect) {
    const f = checkFrame(this.lift, pose, world, aspect);
    if (this.state === 'frame') {
      if (!f.ok) {
        this.okSince = null; this.badSince ??= t; this.status(f.say, 'fix');
        if (t - this.badSince > 1500) this.say(f.say, t, 'frame', REMIND_MS);
        return null;
      }
      this.badSince = null; this.okSince ??= t;
      this.status(f.hint || 'Got you. Hold still.', f.hint ? 'info' : 'good');
      if (t - this.okSince < HOLD_MS) return null;
      if (f.hint) this.say(f.hint, t, 'hint', 1e9);
      this.state = 'countdown'; this.goAt = t + COUNT_FROM * 1000 + 800; this.shown = null;
      this.say('Got you. Get ready.', t);
      return null;
    }
    // countdown: brief losses are fine (people turn to grab the bar), a long one starts over
    if (!f.ok) { this.lostAt ??= t; if (t - this.lostAt > 2500) { this.state = 'frame'; this.lostAt = null; this.okSince = null; this.on({ type: 'count', n: null }); return null; } } else this.lostAt = null;
    const left = Math.ceil((this.goAt - t) / 1000);
    if (left <= 0) {
      this.state = 'set'; this.startT = this.lastRepT = t; this.on({ type: 'count', n: 0 });
      this.say('Go', t); this.status('Go', 'good'); return null;
    }
    if (left <= COUNT_FROM && left !== this.shown) { this.shown = left; this.on({ type: 'count', n: left }); if (left <= 3) this.say(String(left), t, 'n' + left); }
    this.status('Get ready', 'good');
    return null;
  }

  during(pose, world, t, aspect) {
    this.startT ??= t; this.lastRepT ??= t;
    // Walking up to the phone would look like reps, so stop counting when the person gets much bigger or smaller
    if (pose && world && !this.fromVideo) {
      const s = bodyScale(pose, world, aspect);
      if (s) {
        if (this.scales.length < 60) this.scales.push(s);
        const base = this.scales.length >= 15 ? median(this.scales) : null;
        this.moved = base && (s > base * 1.45 || s < base / 1.6) ? (this.moved ?? t) : null;
      }
    }
    const away = this.moved && t - this.moved > 400;
    const r = this.analyzer.push(away ? null : pose, world, t, aspect);
    const n = this.analyzer.reps.length;
    if (r.lost || away) {
      this.goneSince ??= t;
      if (!away) {
        this.status('Can\'t see you well enough', 'fix');
        if (t - this.goneSince > 800) this.say('I can\'t see you well enough', t, 'lost', 10000);
      }
      if (!this.fromVideo && n && t - this.goneSince > GONE_MS) this.end(t);
      return r;
    }
    this.goneSince = null;
    if (this.statusText !== 'Counting') this.status('Counting', 'info');
    if (r.rep) {
      this.lastRepT = t;
      const cue = this.coach.onRep(r.rep, t);
      this.on({ type: 'rep', n, rep: r.rep, cue });
      this.say(cue ? `${n}. ${cue.text}` : String(n), t);
    } else if (!this.fromVideo && n && t - this.lastRepT > IDLE_MS) this.end(t);
    return r;
  }

  end(t = 0) {
    if (this.state === 'done') return this.result;
    this.state = 'done';
    this.result = summarize(this.id, this.lift, this.finalReps());
    this.on({ type: 'done', result: this.result });
    return this.result;
  }

  // Leave out a last "rep" that was really standing up after putting the bar down
  finalReps() {
    let reps = [...this.analyzer.refine()];
    // Tiny movements before the real set, like settling in, aren't reps
    if (reps.length >= 4) { const m = median(reps.map((r) => r.swing)); reps = reps.filter((r) => r.swing >= m * 0.5); }
    const last = reps.at(-1);
    if (this.id === 'deadlift' && !this.fromVideo && reps.length >= 2) {
      const pause = last.tLeave - last.t0, usual = median(reps.slice(1, -1).map((r) => r.tLeave - r.t0)) ?? 1500;
      if (pause > Math.max(3500, usual * 2.2)) reps.pop();
    }
    return reps;
  }
}
