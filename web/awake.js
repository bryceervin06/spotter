// Keeps the screen on. Must first be called straight from a tap: iPhones refuse it otherwise.
let lock = null, want = false, clip = null;
async function ask() {
  if (!want || lock || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { /* the clip below is the backup */ }
}
export function stayAwake() {
  want = true;
  const asked = ask();
  if (!clip) {
    clip = document.createElement('video');
    clip.src = new URL('./awake.mp4', import.meta.url).href; clip.loop = true; clip.muted = true; clip.playsInline = true;
    clip.setAttribute('playsinline', ''); clip.style.cssText = 'position:fixed;width:1px;height:1px;opacity:.01;pointer-events:none;left:0;bottom:0';
    document.body.append(clip);
  }
  clip.play().catch(() => {});
  return asked.then(() => !!lock);
}
export function letSleep() { want = false; clip?.pause(); lock?.release().catch(() => {}); lock = null; }
document.addEventListener('visibilitychange', () => { ask(); if (want && document.visibilityState === 'visible') clip?.play().catch(() => {}); });
export async function keepAwake(on) { if (on) return stayAwake(); letSleep(); return false; }
