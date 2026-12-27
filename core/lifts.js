// The eight lifts: what to watch, where the camera goes, and the form rules.
// Angles are in degrees. "bent" and "long" are the two ends of a rep (see reps.js).
//
// A rule's check(rep) returns true (problem), false (fine) or null (can't tell from here).
// Rules are listed most important first: that order picks the one thing to fix.
const shallow = (deg) => (r) => r.bent > deg;
const short = (deg) => (r, s) => (r.half ? null : r.long < deg);
const fast = (ms) => (r) => (r.lowerMs == null ? null : r.lowerMs < ms);
const uneven = (r) => (r.balance == null ? null : Math.abs(r.balance) > 30);

const unevenRule = { id: 'even', check: uneven, cue: 'Even both sides', good: 'Both sides moved evenly',
  fix: 'One arm is moving further than the other', next: 'Start with your weaker side and match it.' };
const speedRule = (ms, thing) => ({ id: 'speed', check: fast(ms), cue: 'Slow it down', good: 'You controlled the way down',
  fix: `You ${thing} too fast`, next: 'Count two seconds on the way down.' });

export const LIFTS = {
  pulldown: {
    name: 'Lat pulldown', joint: 'Elbow', lowering: 'straighten',
    withArm: 0.5, count: { minSwing: 45, bentBelow: 100 },
    view: { best: 'back', text: 'Behind you, a little to one side', height: 'Shoulder height', why: 'Both arms stay in view and the machine doesn\'t block them.' },
    need: 'upper',
    rules: [
      { id: 'depth', check: shallow(95), cue: 'Pull lower', good: 'You pulled all the way down', fix: 'The bar isn\'t coming down far enough', next: 'Bring the bar to your upper chest on every rep.' },
      { id: 'long', check: short(140), cue: 'Arms all the way up', good: 'Full stretch at the top', fix: 'You\'re cutting the top of the rep short', next: 'Let your arms go long before you pull again.' },
      { id: 'still', check: (r) => (r.leanMove == null ? null : r.leanMove > 22), cue: 'Stay still', good: 'Your body stayed still', fix: 'You\'re leaning back to move the weight', next: 'Lock your chest in place and pull with your elbows.' },
      speedRule(700, 'let the bar up'), unevenRule,
    ],
  },
  squat: {
    name: 'Squat', joint: 'Knee', lowering: 'bend',
    count: { minSwing: 40, bentBelow: 130, longAbove: 135 },
    view: { best: 'side', text: 'Straight from the side', height: 'Hip height', why: 'Depth and back angle only show clearly from the side.' },
    need: 'full',
    rules: [
      { id: 'depth', check: (r) => (r.view === 'side' && r.hipDepth != null ? r.hipDepth < -0.22 : r.bent > 108), cue: 'Go deeper', good: 'You hit good depth', fix: 'You\'re stopping above parallel', next: 'Sit down until your hips are level with your knees.' },
      { id: 'knees', check: (r) => (r.kneeRatio == null ? null : r.kneeRatio < 0.8), cue: 'Knees out', good: 'Your knees stayed out', fix: 'Your knees are caving in', next: 'Push your knees out over your toes as you stand.' },
      { id: 'lean', check: (r) => (r.view !== 'side' || r.leanMax == null ? null : r.leanMax > 55), cue: 'Chest up', good: 'Your chest stayed up', fix: 'You\'re folding forward at the bottom', next: 'Brace first, then keep your chest up out of the bottom.' },
      { id: 'long', check: short(155), cue: 'Stand all the way up', good: 'You stood up fully', fix: 'You\'re not standing all the way up', next: 'Squeeze your glutes at the top of every rep.' },
      speedRule(700, 'dropped into the squat'),
    ],
  },
  bench: {
    name: 'Bench press', joint: 'Elbow', lowering: 'bend',
    reach: true, spikeMs: 240, tracker: 'full', count: { minSwing: 38, bentBelow: 130, minMs: 350, minBentMs: 200 },
    view: { best: 'angle', text: 'From your feet, off to one side', height: 'Bench height or a little above', why: 'The plates hide your arms from straight on the side.' },
    need: 'upper',
    rules: [
      { id: 'depth', check: shallow(100), cue: 'Bring it to your chest', good: 'Full depth on your reps', fix: 'The bar is stopping short of your chest', next: 'Touch your chest lightly on every rep.' },
      { id: 'long', check: short(142), cue: 'Lock it out', good: 'Strong lockout', fix: 'You\'re not finishing the press', next: 'Straighten your arms fully at the top.' },
      speedRule(700, 'lowered the bar'), unevenRule,
    ],
  },
  deadlift: {
    name: 'Deadlift', joint: 'Hip', lowering: 'bend',
    count: { minSwing: 38, bentBelow: 135, longAbove: 145, startBent: true },
    view: { best: 'side', text: 'Straight from the side', height: 'Hip height', why: 'It shows your hips and back angle through the whole pull.' },
    need: 'full',
    rules: [
      { id: 'long', check: (r) => r.long < (r.view === 'side' ? 160 : 148), cue: 'Stand tall', good: 'You locked out every rep', fix: 'You\'re not finishing the lockout', next: 'Push your hips through and stand tall at the top.' },
      { id: 'hips', check: (r) => (r.hipsFirst == null ? null : r.hipsFirst > 14), cue: 'Chest and hips together', good: 'Hips and chest rose together', fix: 'Your hips shoot up before the bar moves', next: 'Push the floor away and raise your chest with your hips.' },
      speedRule(600, 'dropped the bar'),
    ],
    note: 'Spotter can\'t see whether your lower back is rounding. Check that on video or with a person.',
  },
  ohp: {
    name: 'Overhead press', joint: 'Elbow', lowering: 'bend',
    withArm: 0.5, count: { minSwing: 40, bentBelow: 105, longAbove: 115, startBent: true, halfTop: 150 },
    view: { best: 'front', text: 'Straight in front of you', height: 'Chest height', why: 'Both arms show, so your sides can be compared.' },
    need: 'upper',
    rules: [
      { id: 'long', check: (r) => r.long < 134, cue: 'Lock out overhead', good: 'Full lockout overhead', fix: 'You\'re stopping before your arms are straight', next: 'Finish every rep with straight arms.' },
      { id: 'depth', check: shallow(98), cue: 'Lower it further', good: 'Full depth at the bottom', fix: 'You\'re not lowering the weight far enough', next: 'Bring your hands down to chin height.' },
      { id: 'lean', check: (r) => (r.view !== 'side' || r.leanMax == null ? null : r.leanMax > 20), cue: 'Ribs down', good: 'Your body stayed upright', fix: 'You\'re leaning back to press', next: 'Squeeze your glutes and keep your ribs down.' },
      speedRule(600, 'lowered the weight'), unevenRule,
    ],
  },
  row: {
    name: 'Row', joint: 'Elbow', lowering: 'straighten',
    withArm: 0.35, count: { minSwing: 17, bentBelow: 112, halfTop: 130 },
    view: { best: 'side', text: 'From the side', height: 'Waist height', why: 'It shows how far you pull and whether your body swings.' },
    need: 'upper',
    rules: [
      // The camera can't judge a row's full depth well, so each rep is compared with your own best one
      { id: 'depth', check: (r) => (r.vsBest == null ? null : r.vsBest < 0.72), cue: 'Pull higher', good: 'Every rep was a full pull', fix: 'Some reps were shorter than your best ones', next: 'Drive your elbows back until they pass your body.' },
      { id: 'still', check: (r) => (r.leanMove == null ? null : r.leanMove > 22), cue: 'Keep your body still', good: 'Your body stayed still', fix: 'You\'re swinging your body to move the weight', next: 'Hold your chest in one place and let your arms do the work.' },
      { id: 'long', check: short(122), cue: 'Reach at the bottom', good: 'Full stretch each rep', fix: 'You\'re cutting the stretch short', next: 'Let your arms go straight before the next pull.' },
      speedRule(600, 'let the weight go'),
    ],
  },
  curl: {
    name: 'Curl', joint: 'Elbow', lowering: 'straighten',
    count: { minSwing: 45, bentBelow: 105 },
    view: { best: 'angle', text: 'In front of you, a little to one side', height: 'Chest height', why: 'It shows both arms and whether your elbows drift.' },
    need: 'upper',
    rules: [
      { id: 'drift', check: (r) => (r.armMove == null ? null : r.armMove > 32), cue: 'Pin your elbows', good: 'Your elbows stayed pinned', fix: 'Your elbows are swinging forward', next: 'Keep your elbows at your sides from start to finish.' },
      { id: 'long', check: short(138), cue: 'All the way down', good: 'You straightened your arms each rep', fix: 'You\'re not straightening your arms', next: 'Lower until your arms are straight.' },
      { id: 'depth', check: shallow(72), cue: 'Curl higher', good: 'Full squeeze at the top', fix: 'You\'re stopping before the top', next: 'Bring your hands up toward your shoulders.' },
      { id: 'still', check: (r) => (r.leanMove == null ? null : r.leanMove > 18), cue: 'Stop swinging', good: 'Your body stayed still', fix: 'You\'re swinging to lift the weight', next: 'Drop the weight a little and stand still.' },
      speedRule(600, 'dropped the weight'), unevenRule,
    ],
  },
  pushup: {
    name: 'Pushup', lying: true, joint: 'Elbow', lowering: 'bend',
    spikeMs: 110, count: { minSwing: 28, bentBelow: 132 },
    view: { best: 'side', text: 'Straight from the side', height: 'On the floor', why: 'It shows your depth and whether your hips sag.' },
    need: 'full',
    rules: [
      { id: 'depth', check: shallow(105), cue: 'Go lower', good: 'You went low enough', fix: 'You\'re not going low enough', next: 'Lower until your elbows are bent to 90 degrees.' },
      { id: 'line', check: (r) => (r.bodyLine == null ? null : r.bodyLine < 150), cue: 'Keep your hips in line', good: 'Your body stayed in a straight line', fix: 'Your hips aren\'t in line with your body', next: 'Squeeze your abs and glutes the whole time.' },
      { id: 'long', check: short(142), cue: 'Push all the way up', good: 'You finished every pushup', fix: 'You\'re not finishing at the top', next: 'Straighten your arms at the top.' },
      speedRule(500, 'dropped down'),
    ],
  },
};
export const ORDER = ['pulldown', 'squat', 'bench', 'deadlift', 'ohp', 'row', 'curl', 'pushup'];
