import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApproachingTracker,
  buildSpokenDescription,
  clampBoundingBox,
  classifyAgeGroup,
  classifyDirection,
  classifyProximity,
  computeIoU,
  DetectionStabilityFilter,
  enrichDetections,
  estimateCloseness,
  formatSpokenObjectName,
  isHazardClass,
  suppressOverlappingDetections,
} from './spatial';

test('classifyDirection splits frame into left, ahead, and right zones', () => {
  assert.equal(classifyDirection([10, 0, 80, 100], 600), 'left');
  assert.equal(classifyDirection([250, 0, 100, 100], 600), 'ahead');
  assert.equal(classifyDirection([480, 0, 100, 100], 600), 'right');
});

test('classifyDirection flips left and right when mirrored for front camera', () => {
  assert.equal(classifyDirection([10, 0, 80, 100], 600, true), 'right');
  assert.equal(classifyDirection([250, 0, 100, 100], 600, true), 'ahead');
  assert.equal(classifyDirection([480, 0, 100, 100], 600, true), 'left');
});

test('classifyDirection handles invalid frame width safely', () => {
  assert.equal(classifyDirection([10, 10, 40, 40], 0), 'ahead');
});

test('clampBoundingBox clamps coordinates to frame and rejects degenerate boxes', () => {
  assert.deepEqual(clampBoundingBox([-20, -10, 120, 100], 640, 480), [0, 0, 100, 90]);
  assert.deepEqual(clampBoundingBox([600, 450, 100, 100], 640, 480), [600, 450, 40, 30]);
  assert.equal(clampBoundingBox([640, 480, 20, 20], 640, 480), null);
  assert.equal(clampBoundingBox([10, 10, 2, 2], 640, 480), null);
});

test('computeIoU and suppressOverlappingDetections remove duplicate same-class boxes', () => {
  const iou = computeIoU([100, 100, 100, 100], [120, 100, 100, 100]);
  assert.ok(iou > 0.65 && iou < 0.7);

  const deduped = suppressOverlappingDetections(
    [
      { bbox: [100, 100, 100, 100], class: 'bottle', score: 0.62 },
      { bbox: [108, 102, 98, 98], class: 'bottle', score: 0.85 },
      { bbox: [108, 102, 98, 98], class: 'cup', score: 0.7 },
    ],
    0.5,
  );
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].class, 'bottle');
  assert.equal(deduped[0].score, 0.85);
  assert.equal(deduped[1].class, 'cup');
});

test('classifyAgeGroup maps rounded numeric estimates into the 5 age groups', () => {
  assert.equal(classifyAgeGroup(7, 1000).group, 'child');
  assert.equal(classifyAgeGroup(7, 1000).spokenPhrase, 'a child');
  assert.equal(classifyAgeGroup(16, 1000).group, 'teenager');
  assert.equal(classifyAgeGroup(26, 1000).group, 'young-adult');
  assert.equal(classifyAgeGroup(45, 1000).group, 'middle-aged');
  assert.equal(classifyAgeGroup(72, 1000).group, 'senior');
  assert.equal(classifyAgeGroup(72, 1000).spokenPhrase, 'an elderly person');
});

test('isHazardClass identifies traffic and animal hazards', () => {
  assert.equal(isHazardClass('car'), true);
  assert.equal(isHazardClass('bicycle'), true);
  assert.equal(isHazardClass('dog'), true);
  assert.equal(isHazardClass('chair'), false);
});

test('estimateCloseness distinguishes very close, nearby, and further away', () => {
  const close = estimateCloseness([0, 0, 400, 400], 640, 480);
  assert.equal(close.closeness, 'very-close');
  assert.match(close.phrase, /very close/i);

  const nearby = estimateCloseness([100, 100, 220, 200], 640, 480);
  assert.equal(nearby.closeness, 'nearby');

  const far = estimateCloseness([300, 200, 50, 60], 640, 480);
  assert.equal(far.closeness, 'further-away');
});

test('classifyProximity supports 4 levels with larger hazard margins and approaching boost', () => {
  assert.equal(classifyProximity(0.03, 0.2, false, false).level, 'far');
  assert.equal(classifyProximity(0.12, 0.35, false, false).level, 'medium');
  assert.equal(classifyProximity(0.26, 0.55, false, false).level, 'close');
  assert.equal(classifyProximity(0.46, 0.85, false, false).level, 'danger');

  // Hazard triggers danger at smaller apparent size than non-hazard
  assert.equal(classifyProximity(0.32, 0.5, true, false).level, 'danger');
  assert.equal(classifyProximity(0.32, 0.5, false, false).level, 'close');

  // Approaching boosts near-danger object directly into danger
  assert.equal(classifyProximity(0.38, 0.7, false, true).level, 'danger');
});

test('ApproachingTracker detects sustained apparent area growth across frames', () => {
  const tracker = new ApproachingTracker();
  assert.equal(tracker.evaluate('person', 'ahead', 0.08, 1000), false);
  assert.equal(tracker.evaluate('person', 'ahead', 0.12, 1300), true);
  // Stable size is not approaching
  assert.equal(tracker.evaluate('person', 'ahead', 0.12, 1600), false);
});

test('formatSpokenObjectName converts technical labels into natural terms', () => {
  assert.equal(formatSpokenObjectName('car'), 'vehicle');
  assert.equal(formatSpokenObjectName('dining table'), 'table');
  assert.equal(formatSpokenObjectName('cell phone'), 'phone');
  assert.equal(formatSpokenObjectName('chair'), 'chair');
});

test('buildSpokenDescription generates urgent danger phrase, warnings, and age-aware descriptions', () => {
  assert.equal(
    buildSpokenDescription('person', 'ahead', 'very-close', 'danger'),
    'NOOO! STOP! OBJECT VERY CLOSE!',
  );
  assert.equal(
    buildSpokenDescription('chair', 'left', 'very-close', 'close'),
    'WARNING! Chair very close on your left!',
  );
  const child = classifyAgeGroup(8, 1000);
  assert.equal(
    buildSpokenDescription('person', 'ahead', 'nearby', 'medium', false, child),
    'A child is standing in front of you.',
  );
  const youngAdult = classifyAgeGroup(24, 1000);
  assert.equal(
    buildSpokenDescription('person', 'ahead', 'nearby', 'medium', true, youngAdult),
    'A young adult is approaching ahead.',
  );
  assert.equal(
    buildSpokenDescription('person', 'ahead', 'further-away', 'far'),
    'Person ahead.',
  );
});

test('enrichDetections filters low confidence, deduplicates, attaches ageEstimate, and prioritizes hazards', () => {
  const ageMap = new Map([['ahead', classifyAgeGroup(70, 2000)]]);
  const enriched = enrichDetections(
    [
      { bbox: [10, 10, 40, 40], class: 'cup', score: 0.3 }, // filtered out
      { bbox: [480, 100, 100, 120], class: 'chair', score: 0.8 }, // right, smaller
      { bbox: [484, 102, 98, 118], class: 'chair', score: 0.65 }, // duplicate suppressed
      { bbox: [200, 40, 240, 380], class: 'person', score: 0.78 }, // ahead, very close
    ],
    640,
    480,
    0.45,
    false,
    undefined,
    2000,
    ageMap,
  );

  assert.equal(enriched.length, 2);
  assert.equal(enriched[0].label, 'person');
  assert.equal(enriched[0].direction, 'ahead');
  assert.equal(enriched[0].ageEstimate?.group, 'senior');
  assert.equal(enriched[1].label, 'chair');
  assert.equal(enriched[1].direction, 'right');
});

test('DetectionStabilityFilter emits danger & high-confidence objects immediately and confirms borderline hits', () => {
  const filter = new DetectionStabilityFilter(0.58, 1300);
  const strong = enrichDetections(
    [{ bbox: [200, 40, 200, 300], class: 'person', score: 0.82 }],
    640,
    480,
    0.48,
  );
  const dangerHazard = enrichDetections(
    [{ bbox: [100, 40, 440, 420], class: 'car', score: 0.49 }],
    640,
    480,
    0.48,
  );
  const borderline = enrichDetections(
    [{ bbox: [10, 100, 80, 120], class: 'bottle', score: 0.51 }],
    640,
    480,
    0.48,
  );

  assert.equal(filter.filter(strong, 1000).length, 1);
  assert.equal(filter.filter(dangerHazard, 1000).length, 1);
  assert.equal(filter.filter(borderline, 1000).length, 0);
  assert.equal(filter.filter(borderline, 1400).length, 1);
});

test('everyday object labels normalize pens, pillows, blankets, and mark stairs as hazards', () => {
  assert.equal(formatSpokenObjectName('ballpoint pen'), 'pen');
  assert.equal(formatSpokenObjectName('throw pillow'), 'pillow');
  assert.equal(formatSpokenObjectName('duvet'), 'blanket');
  assert.equal(formatSpokenObjectName('comforter'), 'blanket');
  assert.equal(formatSpokenObjectName('staircase'), 'stairs');
  assert.equal(isHazardClass('stairs'), true);
});

test('DetectionStabilityFilter emits enhanced everyday objects immediately even at borderline score', () => {
  const filter = new DetectionStabilityFilter(0.58, 1300);
  const pen = enrichDetections(
    [{ bbox: [220, 200, 60, 20], class: 'pen', score: 0.5, source: 'enhanced' }],
    640,
    480,
    0.46,
  );
  assert.equal(filter.filter(pen, 1000).length, 1);
  assert.equal(filter.filter(pen, 1000)[0].source, 'enhanced');
});
