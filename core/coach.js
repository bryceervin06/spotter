// Decides what to say, and sums up a set. Text only: the app does the talking.
import { median } from './pose.js';

export class Coach {
  constructor(lift) { this.lift = lift; this.seen = {}; this.said = {}; this.lastCueRep = -9; this.lastCueT = -1e9; }
  // Call after each rep. Returns a cue string or null. A problem has to show up twice in the
  // last three reps before it's mentioned, and there are always reps of quiet between cues.
  onRep(rep, t) {
    const found = this.lift.rules.filter((r) => r.check(rep) === true).map((r) => r.id);
    rep.issues = found;
    for (const r of this.lift.rules) (this.seen[r.id] ??= []).push(found.includes(r.id));
    if (rep.n - this.lastCueRep < 3 || t - this.lastCueT < 5000) return null;
    const due = this.lift.rules.filter((r) => this.seen[r.id].slice(-3).filter(Boolean).length >= 2 && found.includes(r.id) && (this.said[r.id] || 0) < 3)
      .sort((a, b) => (this.said[a.id] || 0) - (this.said[b.id] || 0))[0];
    if (due) {
      this.said[due.id] = (this.said[due.id] || 0) + 1; this.lastCueRep = rep.n; this.lastCueT = t; this.fixing = due.id;
      return { text: due.cue, tone: 'fix' };
    }
    if (this.fixing && this.seen[this.fixing].slice(-2).every((x) => !x)) { // they fixed it: say so once
      this.fixing = null; this.lastCueRep = rep.n; this.lastCueT = t;
      return { text: 'That\'s it', tone: 'good' };
    }
    return null;
  }
}

const r0 = (x) => (x == null ? null : Math.round(x));
export function summarize(liftId, lift, reps) {
  const n = reps.length;
  const base = { lift: liftId, reps: n };
  if (!n) return { ...base, good: [], fix: null, cue: null };
  const stats = lift.rules.map((rule) => {
    const res = reps.map((r) => rule.check(r)).filter((x) => x !== null);
    return { rule, judged: res.length, bad: res.filter(Boolean).length };
  });
  // Worst first: how often it happened, with earlier rules winning close calls
  const bad = stats.filter((s) => s.judged && s.bad >= Math.max(n < 3 ? 1 : 2, s.judged * 0.3))
    .sort((a, b) => (b.bad / b.judged - stats.indexOf(b) * 0.08) - (a.bad / a.judged - stats.indexOf(a) * 0.08));
  const good = stats.filter((s) => s.judged >= Math.max(1, n * 0.6) && s.bad / s.judged <= 0.15).map((s) => s.rule.good).slice(0, 3);
  const clean = reps.filter((r) => lift.rules.every((q) => q.check(r) !== true)).length;
  const top = bad[0];
  const bal = reps.map((r) => r.balance).filter((x) => x != null);
  const m = (k) => median(reps.map((r) => r[k]).filter((x) => x != null));
  const range = r0(m('swing')), early = reps.slice(0, 3), late = reps.slice(-3);
  const fade = n >= 6 ? r0(median(late.map((r) => r.swing)) - median(early.map((r) => r.swing))) : null;
  return {
    ...base, clean, range, bent: r0(m('bent')), long: r0(m('long')), fade,
    repMs: r0(m('ms')), lowerMs: r0(m('lowerMs')),
    balance: bal.length >= Math.max(2, n * 0.6) ? r0(median(bal)) : null,
    view: median(reps.map((r) => ({ side: 0, angle: 1, front: 2 }[r.view]))),
    good, fix: top ? { id: top.rule.id, text: top.rule.fix, count: top.bad, of: top.judged } : null,
    cue: top ? top.rule.next : 'Keep the same form and add a rep or a little weight.',
    perRep: reps.map((r) => ({ range: r0(r.swing), bent: r0(r.bent), long: r0(r.long), ms: r0(r.ms), issues: lift.rules.filter((q) => q.check(r) === true).map((q) => q.id) })),
  };
}
