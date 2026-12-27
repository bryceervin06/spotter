# Spotter

A gym form coach that runs on your phone. It watches a lift through the camera, counts reps out loud and gives short cues. No video leaves the phone.

App: https://bryceervin06.github.io/spotter/

- `core/`: coaching logic only (rep counting, form rules, cues, frame check, set summary). No screen, camera or browser code, so a native app can reuse it.
- `web/`: camera, drawing, voice, storage and screens.
- `vendor/`, `model/`: MediaPipe Tasks Vision 0.10.21 and the pose landmarker lite and full models (Apache 2.0). Full is only used for bench press.
- `sw.js`: offline support. Change `V` on every release.
