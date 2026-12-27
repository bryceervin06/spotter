import { createTracker } from './tracker.js';
import { openCamera, onFrames, cameraError } from './camera.js';
import { keepAwake } from './awake.js';
import { drawPose } from './draw.js';
import { jointAngles, median } from '../core/pose.js';

const $ = (id) => document.getElementById(id);
const video = $('cam'), canvas = $('over'), ctx = canvas.getContext('2d');
const TEST_SECONDS = 12;
let tracker, facing = 'user', stop, run = null, shown = 0, busy = false;

const say = (t) => { $('status').textContent = t; };

function frame() {
  if (!tracker || !video.videoWidth) return;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    $('stage').style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    $('stage').style.setProperty('--ar', canvas.width / canvas.height);
  }
  const t0 = performance.now();
  const pose = tracker.detect(video)?.pose;
  const ms = performance.now() - t0;
  drawPose(ctx, pose, pose ? jointAngles(pose, canvas.width / canvas.height) : {}, facing === 'user');
  if (!run) return;
  run.ms.push(ms); run.at.push(t0); if (pose) run.seen++;
  if (t0 - shown > 400) {
    shown = t0;
    const n = run.at.filter((t) => t > t0 - 1000).length;
    $('fps').textContent = n;
    $('left').textContent = Math.max(0, Math.ceil(TEST_SECONDS - (t0 - run.at[0]) / 1000)) + 's left';
  }
}

async function measure(delegate) {
  say(`Loading ${delegate === 'GPU' ? 'fast' : 'backup'} mode`);
  let t;
  try { t = await createTracker(delegate); } catch (e) { console.warn(delegate, e); return { delegate, failed: true }; }
  tracker?.close(); tracker = t;
  await new Promise((r) => setTimeout(r, 2000)); // first frames are always slow
  run = { ms: [], at: [], seen: 0 };
  say(`Testing ${delegate === 'GPU' ? 'fast' : 'backup'} mode. Step back and move around.`);
  await new Promise((r) => setTimeout(r, TEST_SECONDS * 1000));
  const { ms, at, seen } = run; run = null;
  if (at.length < 2) return { delegate, failed: true };
  const sorted = [...ms].sort((a, b) => a - b);
  return {
    delegate, fps: Math.round((at.length - 1) * 1000 / (at.at(-1) - at[0])),
    ms: Math.round(median(ms)), slow: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
    seen: Math.round(100 * seen / at.length),
  };
}

async function start() {
  if (busy) return;
  busy = true; $('result').hidden = true; $('intro').hidden = true; $('live').hidden = false;
  const awakeP = keepAwake(true); let cam;
  try { cam = await openCamera(video, facing); } catch (e) {
    say(cameraError(e)); $('live').hidden = true; $('intro').hidden = false; $('err').textContent = cameraError(e); busy = false; return;
  }

  stop?.(); stop = onFrames(video, frame);
  const awake = await awakeP;
  const res = [await measure('GPU'), await measure('CPU')];
  const ok = res.filter((r) => !r.failed);
  if (!ok.length) { say('Tracking did not start on this phone. Send me a screenshot of this screen.'); busy = false; return; }
  const best = ok.sort((a, b) => b.fps - a.fps || a.ms - b.ms)[0];
  try { localStorage.setItem('spotter.delegate', best.delegate); } catch {}
  if (tracker.delegate !== best.delegate) { const t = await createTracker(best.delegate); tracker.close(); tracker = t; }
  const word = best.fps >= 20 ? 'Fast enough' : best.fps >= 12 ? 'Usable, a bit slow' : 'Too slow';
  $('verdict').textContent = `${word}: ${best.fps} frames a second`;
  const line = (r) => r.failed ? `${r.delegate}: did not run` : `${r.delegate}: ${r.fps} fps, ${r.ms} ms typical, ${r.slow} ms slowest, saw you ${r.seen}%`;
  $('detail').textContent = [...res.map(line),
    `Camera: ${facing === 'user' ? 'front' : 'back'} ${video.videoWidth}x${video.videoHeight} at ${Math.round(cam.frameRate || 0) || '?'} fps`,
    `Screen stays awake: ${awake ? 'yes' : 'no'}`, navigator.userAgent].join('\n');
  $('result').hidden = false; $('fps').textContent = best.fps; $('left').textContent = 'done';
  say('Skeleton is still live. Check that it follows you.');
  busy = false;
}

$('start').onclick = start;
$('again').onclick = start;
$('flip').onclick = async () => {
  if (busy) return;
  facing = facing === 'user' ? 'environment' : 'user';
  video.classList.toggle('mirror', facing === 'user');
  try { await openCamera(video, facing); stop?.(); stop = onFrames(video, frame); } catch (e) { say(cameraError(e)); }
};
$('copy').onclick = async () => {
  const text = $('verdict').textContent + '\n' + $('detail').textContent;
  try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Take a screenshot instead'; }
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
