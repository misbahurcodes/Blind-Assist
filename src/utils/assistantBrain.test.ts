import test from 'node:test';
import assert from 'node:assert/strict';
import type { EnrichedDetection } from '../types';
import {
  answerLocallyFromContext,
  buildSceneContextSummary,
  buildWakeGreeting,
  describeSurroundings,
  detectWakeWord,
  matchVoiceCommand,
} from './assistantBrain';

function makeDetection(partial: Partial<EnrichedDetection>): EnrichedDetection {
  return {
    id: partial.id ?? 'd1',
    label: partial.label ?? 'chair',
    spokenName: partial.spokenName ?? 'chair',
    score: partial.score ?? 0.9,
    confidencePercent: partial.confidencePercent ?? 90,
    bbox: partial.bbox ?? [100, 100, 120, 150],
    direction: partial.direction ?? 'ahead',
    closeness: partial.closeness ?? 'nearby',
    closenessPhrase: partial.closenessPhrase ?? 'nearby',
    proximityLevel: partial.proximityLevel ?? 'medium',
    proximityPhrase: partial.proximityPhrase ?? 'medium distance',
    isHazard: partial.isHazard ?? false,
    isApproaching: partial.isApproaching ?? false,
    areaRatio: partial.areaRatio ?? 0.14,
    priorityScore: partial.priorityScore ?? 50,
    description: partial.description ?? 'Chair ahead.',
    ageEstimate: partial.ageEstimate,
    source: partial.source ?? 'local',
  };
}

test('detectWakeWord recognizes Hey Eye variants and preserves trailing commands', () => {
  assert.deepEqual(detectWakeWord('Hey Eye'), { matched: true, remainder: '' });
  assert.deepEqual(detectWakeWord('hey eye, what is in front of me?'), {
    matched: true,
    remainder: 'what is in front of me?',
  });
  assert.deepEqual(detectWakeWord('Hey I describe surroundings'), {
    matched: true,
    remainder: 'describe surroundings',
  });
  assert.equal(detectWakeWord('I am walking down the hall').matched, false);
});

test('matchVoiceCommand handles all required voice controls', () => {
  assert.equal(matchVoiceCommand('go to sleep'), 'sleep');
  assert.equal(matchVoiceCommand('describe surroundings'), 'describe');
  assert.equal(matchVoiceCommand('repeat that'), 'repeat');
  assert.equal(matchVoiceCommand('speak louder'), 'louder');
  assert.equal(matchVoiceCommand('speak slower'), 'slower');
  assert.equal(matchVoiceCommand('stop talking'), 'stop');
  assert.equal(matchVoiceCommand('help me'), 'help');
  assert.equal(matchVoiceCommand('sign in'), 'sign-in');
  assert.equal(matchVoiceCommand('continue as guest'), 'guest');
});

test('buildWakeGreeting avoids repeating the long greeting back-to-back', () => {
  assert.match(buildWakeGreeting(false), /how are you doing today/i);
  assert.match(buildWakeGreeting(true), /listening/i);
});

test('answerLocallyFromContext grounds answers strictly in live camera detections', () => {
  const detections = [
    makeDetection({
      label: 'person',
      spokenName: 'person',
      direction: 'ahead',
      proximityLevel: 'close',
      proximityPhrase: 'very close',
      ageEstimate: {
        group: 'young-adult',
        label: 'Young adult',
        spokenPhrase: 'a young adult',
        approxYears: 25,
        estimatedAt: 1000,
      },
    }),
    makeDetection({ id: 'd2', label: 'chair', spokenName: 'chair', direction: 'left', proximityPhrase: 'nearby' }),
  ];

  const personReply = answerLocallyFromContext('Is anyone standing nearby?', detections, true, []);
  assert.ok(personReply);
  assert.match(personReply, /young adult/i);
  assert.match(personReply, /approximate/i);

  const chairReply = answerLocallyFromContext('Is there a chair in front of me?', detections, true, []);
  assert.ok(chairReply);
  assert.match(chairReply, /chair/i);
  assert.match(chairReply, /left/i);

  const bottleReply = answerLocallyFromContext('Do you see a bottle?', detections, true, []);
  assert.ok(bottleReply);
  assert.match(bottleReply, /don't see a bottle/i);

  const distReply = answerLocallyFromContext('How far is that person?', detections, true, []);
  assert.ok(distReply);
  assert.match(distReply, /approximate/i);
  assert.match(distReply, /not an exact measurement/i);

  const weatherReply = answerLocallyFromContext('What is the weather?', detections, true, []);
  assert.ok(weatherReply);
  assert.match(weatherReply, /weather service/i);

  const pwReply = answerLocallyFromContext('My password is 1234', detections, true, []);
  assert.ok(pwReply);
  assert.match(pwReply, /never say your password aloud/i);
});

test('describeSurroundings warns immediately on danger and handles camera-off honestly', () => {
  assert.match(describeSurroundings([], false), /camera isn't active/i);
  const danger = makeDetection({
    spokenName: 'car',
    label: 'car',
    proximityLevel: 'danger',
    direction: 'ahead',
  });
  assert.match(describeSurroundings([danger], true), /dangerously close/i);
  assert.match(buildSceneContextSummary([danger], true), /approximate/i);
});

test('conversational follow-up recognizes positive greeting reply and triggers scene description on yes', () => {
  const afterGood = answerLocallyFromContext("I'm doing good.", [], true, []);
  assert.ok(afterGood);
  assert.match(afterGood, /wonderful/i);

  const afterYes = answerLocallyFromContext(
    'yes',
    [makeDetection({ spokenName: 'pillow', label: 'pillow', direction: 'ahead', proximityPhrase: 'nearby' })],
    true,
    [{ id: '1', role: 'assistant', text: afterGood, timestamp: 1 }],
  );
  assert.ok(afterYes);
  assert.match(afterYes, /pillow/i);
});
