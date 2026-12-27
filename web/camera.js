export async function openCamera(video, facing) {
  closeCamera(video);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await Promise.race([video.play(), new Promise((_, no) => setTimeout(() => no(new DOMException('', 'NoPicture')), 10000))]);
  return stream.getVideoTracks()[0].getSettings();
}
export function closeCamera(video) {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}
export function cameraError(e) {
  if (!navigator.mediaDevices) return 'This browser can\'t open the camera. Use Safari on iPhone or Chrome on Android.';
  if (e.name === 'NotAllowedError') return 'Camera access is off. Allow it for this site in your browser settings, then tap Start again.';
  if (e.name === 'NotFoundError') return 'No camera found on this device.';
  if (e.name === 'NotReadableError') return 'Another app is using the camera. Close it, then tap Start again.';
  return 'The camera didn\'t open (' + e.name + '). Tap Start to try again.';
}

// Calls fn once per new camera frame. Returns a stop function.
export function onFrames(video, fn) {
  let live = true;
  const useV = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let lastT = -1;
  const next = () => (useV ? video.requestVideoFrameCallback(step) : requestAnimationFrame(step));
  function step() {
    if (!live) return;
    if (useV || video.currentTime !== lastT) { lastT = video.currentTime; if (video.readyState >= 2) fn(); }
    next();
  }
  next();
  return () => { live = false; };
}

let lock = null, want = false;
export async function keepAwake(on) {
  want = on;
  try {
    if (on && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) await lock.release();
  } catch { /* not supported: screen follows the phone's own timer */ }
  return !!lock;
}
document.addEventListener('visibilitychange', () => { if (want) keepAwake(true); });
