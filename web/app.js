import { LIFTS, ORDER } from '../core/lifts.js';
import { Session } from '../core/session.js';
import { jointAngles } from '../core/pose.js';
import { openCamera, closeCamera, cameraError, onFrames } from './camera.js';
import { stayAwake, letSleep } from './awake.js';
import { drawPose } from './draw.js';
import { speak, quiet, setVoice, unlockVoice } from './voice.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), live = $('live'), video = $('cam'), canvas = $('over'), ctx = canvas.getContext('2d');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (iso) => {
  const d = new Date(iso), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return days === 0 ? `Today, ${time}` : days === 1 ? `Yesterday, ${time}` : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + `, ${time}`;
};
const repsOf = (s) => s.actual ?? s.reps;

// ---------- tracking ----------
// Bench uses a bigger, slower tracker because lying down is harder to read. If this phone
// can't run it at 20 pictures a second, bench goes back to the lite one for good.
const SLOW = 'spotter.fullTooSlow', keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
let tracker = null, loading = {}, times = [];
const modelFor = (id) => (LIFTS[id].tracker === 'full' && !keep(SLOW) ? 'full' : 'lite');
function loadTracker(id) {
  const model = modelFor(id);
  const job = loading[model] ??= (async () => {
    const { createTracker } = await import('./tracker.js');
    const first = keep('spotter.delegate') || 'CPU';
    try { return await createTracker(first, model); } catch { return createTracker(first === 'CPU' ? 'GPU' : 'CPU', model); }
  })().catch((e) => { delete loading[model]; throw e; });
  return job.catch((e) => { if (model === 'lite') throw e; keep(SLOW, '1'); return loadTracker(id); });
}
async function useTracker(id) { tracker = await loadTracker(id); times = []; }
function checkSpeed(ms, id) {
  if (tracker.model !== 'full' || times.length > 45) return;
  times.push(ms);
  if (times.length === 45 && times.slice(15).sort((a, b) => a - b)[15] > 45) { keep(SLOW, '1'); useTracker(id).catch(() => {}); }
}

// ---------- screens ----------
function screen(html, wire = {}) {
  app.innerHTML = html; app.hidden = false; live.hidden = true; scrollTo(0, 0);
  for (const [sel, fn] of Object.entries(wire)) app.querySelectorAll(sel).forEach((el) => el.addEventListener(el.type === 'file' ? 'change' : 'click', (e) => fn(el, e)));
}

function home() {
  const all = store.sets();
  screen(`<h1>What are you lifting?</h1><ul class="lifts">${ORDER.map((id) => {
    const last = all.filter((s) => s.lift === id).at(-1);
    return `<li><button data-lift="${id}"><span>${LIFTS[id].name}</span>${last ? `<small>${plural(repsOf(last), 'rep')}<br>${when(last.at).split(',')[0]}</small>` : ''}</button></li>`;
  }).join('')}</ul>
  <button class="alt" id="hist" style="margin-top:24px">Your sets</button>
  <p style="margin-top:20px"><a href="privacy.html">Privacy and safety</a></p><p><a href="speed.html">Speed test</a></p>`,
  { '[data-lift]': (el) => setup(el.dataset.lift), '#hist': () => history() });
}

// Seen from above. The person faces the top of the picture.
function placement(lift) {
  const deg = { front: 12, angle: 38, side: 90, back: 155 }[lift.view.best], a = (deg - 90) * Math.PI / 180;
  const x = 74 + 52 * Math.cos(a), y = 74 + 52 * Math.sin(a), lying = ['Pushup', 'Bench press'].includes(lift.name);
  const cone = [-20, 20].map((d) => { const b = a + Math.PI + d * Math.PI / 180; return `${x + 84 * Math.cos(b)},${y + 84 * Math.sin(b)}`; }).join(' ');
  const flip = lift.name === 'Bench press'; // lying with feet at the top
  const body = lying ? `<rect x="63" y="${flip ? 44 : 52}" width="22" height="50" rx="9"/><circle cx="74" cy="${flip ? 106 : 42}" r="9"/>` : '<rect x="50" y="64" width="48" height="20" rx="10"/><circle cx="74" cy="74" r="10" stroke="#17408f" stroke-width="3"/><path d="M68 58l6-8 6 8z"/>';
  return `<svg viewBox="0 0 148 148" role="img" aria-label="Seen from above: phone ${esc(lift.view.text.toLowerCase())}"><polygon points="${x},${y} ${cone}" fill="#ffc61a" opacity=".28"/><g fill="#f7f9fc">${body}</g><rect x="${x - 11}" y="${y - 4}" width="22" height="8" rx="2" fill="#ffc61a" transform="rotate(${deg} ${x} ${y})"/></svg>`;
}

function setup(id, problem) {
  const lift = LIFTS[id], p = store.prefs(), last = store.sets().filter((s) => s.lift === id).at(-1);
  loadTracker(id).catch(() => {});
  const seg = (name, val, opts) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${String(val) === v}">${t}</button>`).join('')}</div>`;
  screen(`<div class="top"><button class="link" id="back">All lifts</button></div><h1>${lift.name}</h1>
  ${problem ? `<p class="err" role="alert">${esc(problem)}</p>` : ''}
  <div class="where">${placement(lift)}<div><b>${lift.view.text}</b><p>${lift.view.height}, 6 to 8 feet away.</p></div></div>
  <p class="soft">${lift.view.why}</p>
  ${last?.fix ? `<p class="note">Last time: ${esc(last.cue)}</p>` : ''}
  ${seg('facing', p.facing, [['user', 'Front camera'], ['environment', 'Back camera']])}
  ${seg('voice', p.voice, [['true', 'Voice on'], ['false', 'Voice off']])}
  <button class="go" id="start">Start set</button>
  <label class="alt file">Use a video instead<input type="file" accept="video/*" id="file"></label>
  ${lift.note ? `<p class="soft">${lift.note}</p>` : ''}`, {
    '#back': home, '#start': () => startCamera(id), '#file': (el) => el.files[0] && startVideo(id, el.files[0]),
    '[data-facing]': (el) => { store.setPref({ facing: el.dataset.facing }); press(el); },
    '[data-voice]': (el) => { store.setPref({ voice: el.dataset.voice === 'true' }); press(el); },
  });
}
const press = (el) => [...el.parentNode.children].forEach((b) => b.setAttribute('aria-pressed', b === el));

// ---------- a set ----------
let session = null, stopFrames = null, cueTimer = 0, clipUrl = null, run = 0;

function event(e) {
  if (e.type === 'say') { if (!session?.fromVideo) speak(e.text); }
  if (e.type === 'status') { $('status').textContent = e.text; $('status').className = e.tone; live.classList.toggle('aim', session?.state === 'frame'); }
  if (e.type === 'count') { live.classList.toggle('aim', session?.state === 'frame'); $('num').textContent = e.n ?? ''; $('num').className = session?.state === 'countdown' ? 'wait' : ''; }
  if (e.type === 'rep') {
    $('num').textContent = e.n; const i = document.createElement('i'); i.className = e.rep.issues.length ? 'r' : 'y'; $('plates').append(i);
    if (e.cue) { const c = $('cue'); c.textContent = e.cue.text; c.className = e.cue.tone; c.hidden = false; clearTimeout(cueTimer); cueTimer = setTimeout(() => { c.hidden = true; }, 4000); }
  }
  if (e.type === 'done') finish(e.result);
}

function openLive(id, fromVideo, mirrored) {
  session = new Session(id, { fromVideo, on: event });
  app.hidden = true; live.hidden = false; live.classList.toggle('aim', !fromVideo); $('plates').textContent = ''; $('cue').hidden = true;
  $('num').textContent = fromVideo ? '0' : ''; $('num').className = '';
  $('status').textContent = 'Getting ready'; $('status').className = 'info'; ctx.clearRect(0, 0, canvas.width, canvas.height);
  video.classList.toggle('mirror', mirrored); $('end').textContent = fromVideo ? 'Stop here' : 'End set';
  setVoice(store.prefs().voice && !fromVideo);
}

function frame(clock, mirrored) {
  if (!session || session.state === 'done' || !tracker || !video.videoWidth) return;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth; canvas.height = video.videoHeight; live.style.setProperty('--ar', canvas.width / canvas.height);
  }
  const ar = canvas.width / canvas.height;
  const began = performance.now(); let r = null;
  try { r = tracker.detect(video); } catch (e) { console.warn(e); return; }
  checkSpeed(performance.now() - began, session.id);
  drawPose(ctx, r?.pose, r ? jointAngles(r.pose, ar) : {}, mirrored);
  session.push(r?.pose ?? null, r?.world, clock(), ar);
}

async function startCamera(id) {
  const me = ++run, p = store.prefs(), mirrored = p.facing === 'user';
  stayAwake(); unlockVoice(); openLive(id, false, mirrored);
  try {
    const [cam] = await Promise.allSettled([openCamera(video, p.facing)]);
    if (cam.status === 'rejected') throw Object.assign(cam.reason, { cam: true });
    if (me !== run) return closeCamera(video);
    $('status').textContent = 'Loading tracking'; await useTracker(id);
  } catch (e) { if (me === run) { leave(); setup(id, e.cam ? cameraError(e) : 'Tracking didn\'t load. Connect to the internet once, then try again.'); } return; }
  if (me !== run) return;
  stopFrames = onFrames(video, () => frame(() => performance.now(), mirrored));
}

async function startVideo(id, file) {
  const me = ++run; stayAwake(); openLive(id, true, false);
  try {
    await useTracker(id); if (me !== run) return;
    clipUrl = URL.createObjectURL(file); video.srcObject = null; video.src = clipUrl; video.loop = false;
    stopFrames = onFrames(video, () => frame(() => video.currentTime * 1000, false));
    await video.play();
    video.onended = () => { if (me === run) session?.end(); };
    $('status').textContent = 'Counting';
  } catch (e) { if (me === run) { leave(); setup(id, 'That video didn\'t open. Try one recorded on this phone.'); } }
}

function leave() {
  run++; stopFrames?.(); stopFrames = null; clearTimeout(cueTimer); video.onended = null; video.pause();
  if (video.srcObject) closeCamera(video);
  if (clipUrl) { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(clipUrl); clipUrl = null; }
  session = null; live.hidden = true; letSleep();
}

function finish(result) {
  const fromVideo = session.fromVideo; leave();
  if (!result.reps) {
    quiet();
    return setup(result.lift, 'I didn\'t count any reps, so nothing was saved. Check the camera spot below and try again.');
  }
  const set = { id: Date.now().toString(36), at: new Date().toISOString(), source: fromVideo ? 'video' : 'live', ...result };
  const saved = store.addSet(set);
  if (!fromVideo) speak(`${plural(set.reps, 'rep')}. ${set.fix ? `Next set: ${set.cue}` : 'Clean set.'}`);
  results(set, saved);
}
$('end').onclick = () => session?.end(); 
$('quit').onclick = () => { const id = session?.id; quiet(); leave(); id ? setup(id) : home(); };
document.addEventListener('visibilitychange', () => { // iPhones cut the camera when you leave the app
  if (document.visibilityState === 'hidden' && session && !session.fromVideo) { const s = session; if (s.analyzer.reps.length) s.end(); else { const id = s.id; leave(); setup(id); } }
});

// ---------- results ----------
function repChart(s) {
  const n = s.perRep.length, w = 340, h = 120, max = Math.max(...s.perRep.map((r) => r.range), 1), step = Math.min(34, w / n), bw = Math.max(4, step - 5);
  return `<svg class="chart" viewBox="0 0 ${w} ${h + 22}" role="img" aria-label="Range of motion for each rep, from ${Math.min(...s.perRep.map((r) => r.range))} to ${max} degrees">${s.perRep.map((r, i) => {
    const y = r.range / max * h; return `<rect x="${i * step}" y="${h - y}" width="${bw}" height="${y}" rx="2" fill="${r.issues.length ? '#ff6a5f' : '#ffc61a'}"/>${n <= 14 || i % 5 === 4 ? `<text x="${i * step + bw / 2}" y="${h + 17}" text-anchor="middle">${i + 1}</text>` : ''}`;
  }).join('')}</svg>`;
}
const sec = (ms) => (ms == null ? null : `${(ms / 1000).toFixed(1)} s`);
const balanceText = (b) => (b == null ? 'Can\'t tell from this angle' : Math.abs(b) <= 20 ? 'Even' : `${b > 0 ? 'Left' : 'Right'} hand moved ${Math.abs(b)}% further`);

function results(s, saved = true) {
  const lift = LIFTS[s.lift];
  screen(`<div class="top"><button class="link" id="back">All lifts</button></div>
  <div class="total"><b>${s.reps}</b><span>${lift.name}<br>${s.clean} of ${s.reps} clean</span></div>
  ${s.fix ? `<div class="fixit"><p>Fix this first</p><strong>${s.fix.text}</strong><p>${s.fix.count} of ${plural(s.fix.of, 'rep')}. Next set: ${s.cue}</p></div>`
    : `<div class="fixit ok"><strong>Nothing to fix</strong><p>${s.cue}</p></div>`}
  ${saved ? '' : '<p class="err">This phone\'s storage is full, so this set wasn\'t saved. Export and delete old sets.</p>'}
  ${s.good.length ? `<h2>What was good</h2><ul class="goods">${s.good.map((g) => `<li>${g}</li>`).join('')}</ul>` : ''}
  <h2>Each rep's range</h2>${repChart(s)}<p class="soft">Red reps had something to fix.${s.fade != null && s.fade < -12 ? ` Your last reps were ${-s.fade}° shorter than your first.` : ''}</p>
  <dl><dt>${lift.joint} range of motion</dt><dd>${s.range}°</dd><dt>Most bent, straightest</dt><dd>${s.bent}°, ${s.long}°</dd>
  <dt>Time per rep</dt><dd>${sec(s.repMs)}</dd>${s.lowerMs != null ? `<dt>Lowering</dt><dd>${sec(s.lowerMs)}</dd>` : ''}<dt>Left and right</dt><dd style="font-size:20px">${balanceText(s.balance)}</dd></dl>
  <h2>Was the count right?</h2><div class="step"><button id="less" aria-label="One fewer rep">−</button><output>${repsOf(s)}</output><button id="more" aria-label="One more rep">+</button><span class="soft">Set it to what you really did</span></div>
  <button class="go" id="again" style="margin-top:24px">Next set</button><button class="alt" id="hist">Your ${lift.name.toLowerCase()} sets</button>`, {
    '#back': home, '#again': () => setup(s.lift), '#hist': () => history(s.lift),
    '#less': () => fixCount(-1), '#more': () => fixCount(1),
  });
  function fixCount(d) { s.actual = Math.max(0, repsOf(s) + d); if (s.actual === s.reps) s.actual = undefined; store.editSet(s.id, { actual: s.actual }); app.querySelector('output').textContent = repsOf(s); }
}

// ---------- history ----------
function trend(list) {
  const pts = list.slice(-20), w = 340, h = 96; if (pts.length < 2) return '<p class="soft">Do one more set to see a trend.</p>';
  const x = (i) => 6 + i * (w - 12) / (pts.length - 1), y = (s) => 8 + (1 - s.clean / s.reps) * (h - 16), pc = (s) => Math.round(100 * s.clean / s.reps);
  return `<svg class="chart" viewBox="0 0 ${w} ${h + 20}" role="img" aria-label="Clean reps per set, from ${pc(pts[0])} percent to ${pc(pts.at(-1))} percent"><path d="M0 8H${w}M0 ${h - 8}H${w}" stroke="#3a62b0" stroke-width="2"/><polyline points="${pts.map((s, i) => `${x(i)},${y(s)}`).join(' ')}" fill="none" stroke="#ffc61a" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(pts.length - 1)}" cy="${y(pts.at(-1))}" r="6" fill="#ffc61a"/><text x="0" y="24">All reps clean</text><text x="0" y="${h + 14}">Oldest</text><text x="${w}" y="${h + 14}" text-anchor="end">Latest: ${pc(pts.at(-1))}% clean</text></svg>`;
}
function history(id) {
  const all = store.sets(), used = ORDER.filter((l) => all.some((s) => s.lift === l)); id = used.includes(id) ? id : all.at(-1)?.lift;
  if (!all.length) return screen('<div class="top"><button class="link" id="back">All lifts</button></div><h1>Your sets</h1><p>Finish a set and it shows up here, with a chart of how your form changes.</p><button class="go" id="b2">Pick a lift</button>', { '#back': home, '#b2': home });
  const list = all.filter((s) => s.lift === id);
  screen(`<div class="top"><button class="link" id="back">All lifts</button><button class="link" id="export">Export sets</button></div><h1>Your sets</h1>
  <div class="seg" style="flex-wrap:wrap" role="group" aria-label="Lift">${used.map((l) => `<button style="flex:1 0 auto;padding:0 12px" data-l="${l}" aria-pressed="${l === id}">${LIFTS[l].name}</button>`).join('')}</div>
  <h2>Clean reps</h2>${trend(list)}
  <ul class="hist">${[...list].reverse().map((s) => `<li><b>${plural(repsOf(s), 'rep')}, ${s.clean} clean</b><button class="link" data-del="${s.id}" aria-label="Delete set from ${esc(when(s.at))}">Delete</button><span class="soft">${when(s.at)}. Range ${s.range}°. ${s.fix ? esc(s.fix.text) + '.' : 'Nothing to fix.'}</span></li>`).join('')}</ul>`, {
    '#back': home, '#export': async (el) => { const r = await store.exportSets(); if (r !== 'cancelled') el.textContent = r === 'shared' ? 'Exported' : 'Saved'; }, '[data-l]': (el) => history(el.dataset.l),
    '[data-del]': (el) => { if (el.dataset.sure) { store.removeSet(el.dataset.del); history(id); } else { el.dataset.sure = 1; el.textContent = 'Tap to confirm'; } },
  });
}

home();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let home0 = true;
  addEventListener('pointerdown', () => { home0 = false; }, { once: true });
  // A new version just arrived: load it now, unless the person has already started using the app
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && home0) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(console.warn);
  // Save the bench tracker for offline use once everything else is ready
  navigator.serviceWorker.ready.then(async () => {
    const big = await caches.open('spotter-tracking-1'), url = new URL('model/pose_landmarker_full.task', location.href).href;
    if (!keep(SLOW) && !(await big.match(url))) await big.add(url);
  }).catch(console.warn);
}
