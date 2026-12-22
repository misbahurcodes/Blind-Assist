import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapNormalizedBoxesToPixels,
  mergeDetections,
} from './enhancedVisionService';

test('mapNormalizedBoxesToPixels converts 0..1000 boxes into frame pixel coordinates', () => {
  const mapped = mapNormalizedBoxesToPixels(
    [
      { label: 'Pen', confidence: 0.91, box_2d: [250, 400, 350, 600] },
      { label: 'Pillow', confidence: 0.88, box_2d: [500, 100, 800, 450] },
      { label: 'tiny', confidence: 0.5, box_2d: [10, 10, 11, 11] }, // degenerate, dropped
    ],
    1000,
    500,
  );

  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].class, 'pen');
  assert.equal(mapped[0].source, 'enhanced');
  assert.deepEqual(mapped[0].bbox, [400, 125, 200, 50]);
  assert.equal(mapped[1].class, 'pillow');
  assert.deepEqual(mapped[1].bbox, [100, 250, 350, 150]);
});

test('mergeDetections keeps unique enhanced everyday objects and deduplicates overlapping same-class items', () => {
  const local = [
    { bbox: [100, 100, 200, 200] as [number, number, number, number], class: 'bed', score: 0.82 },
  ];
  const enhanced = [
    { bbox: [110, 105, 195, 195] as [number, number, number, number], class: 'bed', score: 0.9, source: 'enhanced' as const },
    { bbox: [140, 120, 80, 60] as [number, number, number, number], class: 'pillow', score: 0.91, source: 'enhanced' as const },
    { bbox: [120, 180, 160, 110] as [number, number, number, number], class: 'blanket', score: 0.89, source: 'enhanced' as const },
    { bbox: [420, 220, 70, 20] as [number, number, number, number], class: 'pen', score: 0.85, source: 'enhanced' as const },
  ];

  const merged = mergeDetections(local, enhanced, 0.45);
  const labels = merged.map((d) => d.class).sort();
  assert.deepEqual(labels, ['bed', 'blanket', 'pen', 'pillow']);
  assert.equal(merged.find((d) => d.class === 'bed')?.source, 'local');
  assert.equal(merged.find((d) => d.class === 'pen')?.source, 'enhanced');
});
