// Sets are kept in this browser only.
const KEY = 'spotter.sets', PREF = 'spotter.prefs';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const sets = () => read(KEY, []);
export function addSet(s) { navigator.storage?.persist?.().catch(() => {}); const a = sets(); a.push(s); return write(KEY, a); }
export function editSet(id, patch) { return write(KEY, sets().map((s) => (s.id === id ? { ...s, ...patch } : s))); }
export function removeSet(id) { return write(KEY, sets().filter((s) => s.id !== id)); }
export const prefs = () => ({ facing: 'user', voice: true, ...read(PREF, {}) });
export const setPref = (p) => write(PREF, { ...prefs(), ...p });

const q = (v) => (v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
export function toCSV(list) {
  const head = ['date', 'lift', 'reps_counted', 'reps_corrected', 'clean_reps', 'range_deg', 'most_bent_deg', 'straightest_deg', 'seconds_per_rep', 'lowering_seconds', 'left_vs_right_percent', 'fix', 'next_cue', 'source'];
  const rows = list.map((s) => [s.at, s.lift, s.reps, s.actual, s.clean, s.range, s.bent, s.long, s.repMs && (s.repMs / 1000).toFixed(1), s.lowerMs && (s.lowerMs / 1000).toFixed(1), s.balance, s.fix?.text, s.cue, s.source]);
  return [head, ...rows].map((r) => r.map(q).join(',')).join('\n');
}
export async function exportSets() {
  const day = new Date().toLocaleDateString('en-CA');
  const files = [new File([toCSV(sets())], `spotter-sets-${day}.csv`, { type: 'text/csv' })];
  if (navigator.canShare?.({ files })) { try { await navigator.share({ files }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(files[0]); a.download = files[0].name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000); return 'saved';
}
