import test from 'node:test';
import assert from 'node:assert/strict';
import { SpeechCooldownTracker } from './speechQueue';
import type { EnrichedDetection, ProximityLevel } from '../types';

function makeDetection(
  spokenName: string,
  direction: EnrichedDetection['direction'],
  proximityLevel: ProximityLevel,
  message?: string,
): EnrichedDetection {
  const closeness: EnrichedDetection['closeness'] =
    proximityLevel === 'danger' || proximityLevel === 'close'
      ? 'very-close'
      : proximityLevel === 'medium'
        ? 'nearby'
        : 'further-away';
  return {
    id: `${spokenName}-${direction}`,
    label: spokenName,
    spokenName,
    score: 0.9,
    confidencePercent: 90,
    bbox: [100, 100, 150, 200],
    direction,
    closeness,
    closenessPhrase: 'appears nearby',
    proximityLevel,
    proximityPhrase: `${proximityLevel} (estimated)`,
    isHazard: spokenName === 'vehicle',
    isApproaching: proximityLevel === 'medium',
    areaRatio: proximityLevel === 'danger' ? 0.5 : 0.15,
    priorityScore: proximityLevel === 'danger' ? 3.0 : 0.8,
    description:
      message ??
      (proximityLevel === 'danger'
        ? 'NOOO! STOP! OBJECT VERY CLOSE!'
        : `${spokenName} ${direction} (${proximityLevel})`),
  };
}

test('SpeechCooldownTracker suppresses repeated identical announcements during cooldown', () => {
  const tracker = new SpeechCooldownTracker(4000, 1500, 2400);
  const chair = makeDetection('chair', 'left', 'medium');

  const first = tracker.evaluate(chair, 1000);
  assert.equal(first.shouldSpeak, true);
  assert.equal(first.playAlertTone, false);

  const repeated = tracker.evaluate(chair, 2500);
  assert.equal(repeated.shouldSpeak, false);

  const afterCooldown = tracker.evaluate(chair, 5100);
  assert.equal(afterCooldown.shouldSpeak, true);
});

test('SpeechCooldownTracker fires danger alert immediately bypassing normal queue and plays chime', () => {
  const tracker = new SpeechCooldownTracker(4000, 2000, 2400);
  const chair = makeDetection('chair', 'left', 'far');
  const dangerObj = makeDetection('person', 'ahead', 'danger');

  assert.equal(tracker.evaluate(chair, 1000).shouldSpeak, true);

  const urgent = tracker.evaluate(dangerObj, 1100);
  assert.equal(urgent.shouldSpeak, true);
  assert.equal(urgent.interrupt, true);
  assert.equal(urgent.priority, 'danger');
  assert.equal(urgent.playAlertTone, true);
  assert.equal(urgent.message, 'NOOO! STOP! OBJECT VERY CLOSE!');

  // Repeated danger within repeat window is throttled to avoid spam
  assert.equal(tracker.evaluate(dangerObj, 1500).shouldSpeak, false);
  // After repeat window, re-warns continuously
  assert.equal(tracker.evaluate(dangerObj, 3600).shouldSpeak, true);
});

test('SpeechCooldownTracker resets warning level when object moves away or danger clears', () => {
  const tracker = new SpeechCooldownTracker(4000, 2000, 2400);
  const closeCar = makeDetection('vehicle', 'ahead', 'danger');
  const farCar = makeDetection('vehicle', 'ahead', 'far');

  assert.equal(tracker.evaluate(closeCar, 1000).shouldSpeak, true);
  // Moves far away -> resets danger cooldown
  tracker.evaluate(farCar, 1200);
  // Immediately rushes back into danger -> must warn immediately again!
  const reDanger = tracker.evaluate(closeCar, 1400);
  assert.equal(reDanger.shouldSpeak, true);
  assert.equal(reDanger.interrupt, true);

  // notifyNoDangerInFrame also clears danger throttle immediately
  tracker.notifyNoDangerInFrame();
  assert.equal(tracker.evaluate(closeCar, 1600).shouldSpeak, true);
});

test('SpeechCooldownTracker interrupts lower-priority speech when a new close object appears', () => {
  const tracker = new SpeechCooldownTracker(4000, 2000, 2400);
  const chair = makeDetection('chair', 'left', 'medium');
  const personClose = makeDetection('person', 'ahead', 'close');

  assert.equal(tracker.evaluate(chair, 1000).shouldSpeak, true);

  const closeAlert = tracker.evaluate(personClose, 1400);
  assert.equal(closeAlert.shouldSpeak, true);
  assert.equal(closeAlert.interrupt, true);
  assert.equal(closeAlert.priority, 'close');
  assert.equal(closeAlert.playAlertTone, true);
});

test('SpeechCooldownTracker ignores null detections and supports reset', () => {
  const tracker = new SpeechCooldownTracker(4000, 1500, 2400);
  assert.equal(tracker.evaluate(null, 1000).shouldSpeak, false);

  const det = makeDetection('bottle', 'ahead', 'medium');
  assert.equal(tracker.evaluate(det, 1000).shouldSpeak, true);
  assert.equal(tracker.evaluate(det, 1200).shouldSpeak, false);

  tracker.reset();
  assert.equal(tracker.evaluate(det, 1300).shouldSpeak, true);
});
