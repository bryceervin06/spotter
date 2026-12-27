// Speaks one thing at a time. New words replace old ones, so the count never falls behind.
let on = true, voice = null;
const synth = window.speechSynthesis;
function pick() {
  const v = synth?.getVoices().filter((x) => x.lang?.startsWith('en') && x.localService) || [];
  voice = v.find((x) => /Samantha|Ava|Allison|Aaron|Nicky/.test(x.name)) || v.find((x) => x.lang === 'en-US') || v[0] || null;
}
pick(); synth?.addEventListener?.('voiceschanged', pick);
export function unlockVoice() { // iPhones only allow speech after a tap has used it once
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  if (!synth) return; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u);
}
export function setVoice(v) { on = v; if (!v) synth?.cancel(); }
export function speak(text) {
  if (!on || !synth) return;
  if (synth.speaking || synth.pending) synth.cancel();
  const u = new SpeechSynthesisUtterance(text); if (voice) u.voice = voice; u.lang = 'en-US'; u.rate = 1.08; u.volume = 1; synth.speak(u);
}
export const quiet = () => synth?.cancel();
