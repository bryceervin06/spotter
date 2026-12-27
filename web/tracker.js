import { FilesetResolver, PoseLandmarker } from '../vendor/vision_bundle.mjs';

let files;
export async function createTracker(delegate) {
  files ??= await FilesetResolver.forVisionTasks(new URL('../vendor/wasm', import.meta.url).href);
  const lm = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL('../model/pose_landmarker_lite.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO', numPoses: 1,
  });
  let last = 0;
  return {
    delegate,
    detect(video) {
      const t = Math.max(performance.now(), last + 1); // the tracker needs ever-rising times
      last = t;
      const r = lm.detectForVideo(video, t);
      return r.landmarks[0] || null;
    },
    close: () => lm.close(),
  };
}
