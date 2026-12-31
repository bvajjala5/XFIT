import { pickCoachVoice, coachCue, cameraCue } from './workoutCoach.js'
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpokenRep, parseSpokenRepNear, spokenCandidate, voiceError } from './voiceCounting.js';

test('spoken rep numbers are recognised', () => {
  assert.equal(parseSpokenRep('one'), 1);
  assert.equal(parseSpokenRep('  TWO. '), 2);
  assert.equal(parseSpokenRep('rep three'), 3);
  assert.equal(parseSpokenRep('number 12'), 12);
  assert.equal(parseSpokenRep('twenty'), 20);
  assert.equal(parseSpokenRep('45'), 45);
});

test('phrases and sequences are ignored', () => {
  assert.equal(parseSpokenRep('one two three'), null);
  assert.equal(parseSpokenRep('nice work'), null);
  assert.equal(parseSpokenRep('zero'), null);
  assert.equal(parseSpokenRep(''), null);
  assert.equal(parseSpokenRep('0'), null);
  assert.equal(parseSpokenRep('1000'), null);
});

test('merged consecutive numbers count only when they end with the next rep', () => {
  assert.equal(parseSpokenRepNear('12', 2, 1), 2);
  assert.equal(parseSpokenRepNear('one two', 2, 1), 2);
  assert.equal(parseSpokenRepNear('123', 3, 2), 3);
  assert.equal(parseSpokenRepNear('12', 1, 0), 12); // literal, not the next rep
  assert.equal(parseSpokenRepNear('13', 2, 1), 13); // literal, not the next rep
  assert.equal(parseSpokenRepNear('12', 3, 2), 12); // literal, not the next rep
  assert.equal(parseSpokenRepNear('12', 12, 11), 12); // genuine twelve still works
  assert.equal(parseSpokenRepNear('nice work', 2, 1), null);
});

test('English compound numbers, repeated phrases and cumulative results', () => {
  assert.equal(parseSpokenRep('twenty one'), 21);
  assert.equal(parseSpokenRep('count ninety-nine reps'), 99);
  assert.equal(parseSpokenRepNear('one, two, three', 3, 2), 3);
  assert.equal(parseSpokenRepNear('rep two, rep two', 2, 1), 2);
  assert.equal(parseSpokenRepNear('twenty-one twenty-two', 22, 21), 22);
  for (const text of ['one three', 'I did two', 'two more reps', '3, 2, 1', '412', '1 point 2']) {
    assert.equal(spokenCandidate(text, 2), false, text);
  }
});

test('revised interim and final guesses cannot count the same utterance twice', () => {
  assert.equal(spokenCandidate('one', 1), true);
  assert.equal(spokenCandidate('one', 2, 1), false);
  assert.equal(spokenCandidate('one', 1, 1), false);
  assert.equal(spokenCandidate('two', 2, 1), false);
  assert.equal(spokenCandidate('two two', 2, 1), false);
  assert.equal(spokenCandidate('one two', 2, 1), true);
  assert.equal(spokenCandidate('12', 2, 1), true);
  assert.equal(spokenCandidate('twenty-one twenty-two', 22, 21), true);
  assert.equal(spokenCandidate('one two', 3, 2), false);
  assert.equal(spokenCandidate('three', 3), true);
});

test('voice failures distinguish support, permission, microphone and network problems', () => {
  assert.equal(voiceError('NotSupportedError'), 'unsupported');
  assert.equal(voiceError('service-not-allowed'), 'unsupported');
  assert.equal(voiceError('not-allowed'), 'blocked');
  assert.equal(voiceError('NotAllowedError'), 'blocked');
  assert.equal(voiceError('audio-capture'), 'microphone');
  assert.equal(voiceError('network'), 'network');
});

test('spoken hundreds, first-rep echoes and numeric background noise', () => {
  assert.equal(parseSpokenRep('one hundred and twenty-three'), 123);
  assert.equal(parseSpokenRep('nine hundred ninety nine'), 999);
  assert.equal(parseSpokenRep('one hundred and'), null);
  assert.ok(spokenCandidate('rep one, one', 1));
  for (const text of ['1.2', '1:2', '1/2', '-2', '$2', '2%', '2 minutes', 'ten hundred']) {
    assert.equal(spokenCandidate(text, 2), false, text);
  }
});

test('coach prefers enhanced local voices and avoids novelty and compact voices', () => {
  const enhanced = { name: 'Samantha', voiceURI: 'com.apple.enhanced.en-US.Samantha', lang: 'en_US', localService: true }
  const premium = { name: 'Ava (Premium)', lang: 'en-US', localService: true }
  const voices = [{ name: 'Bubbles', lang: 'en-US' }, { name: 'Alex', voiceURI: 'apple.compact', lang: 'en-US' },
    { name: 'Ava (Premium)', lang: 'en-AU' }]
  assert.equal(pickCoachVoice(voices), null)
  assert.equal(pickCoachVoice([...voices, { name: 'Google US English', lang: 'en-US' }, enhanced]), enhanced)
  assert.equal(pickCoachVoice([enhanced, premium]), premium)
  assert.equal(pickCoachVoice([]), null)
})

test('each visible countdown second gets a single number and completion wins', () => {
  for (const phase of ['prepare', 'rest', 'transition', 'work']) {
    assert.deepEqual([3, 2, 1].map(remaining => coachCue({ phase, remaining })), ['3', '2', '1'])
  }
  assert.match(coachCue({ phase: 'complete', remaining: 1 }), /Workout complete/)
  assert.equal(coachCue({ phase: 'transition', nextName: 'Squat', remaining: 15 }), 'Up next, Squat.')
  assert.equal(coachCue({ phase: 'work', setIndex: 1 }), 'Set 2.')
  assert.match(coachCue({ phase: 'rest', setIndex: 0, remaining: 30 }), /Rest for 30 seconds/)
})

test('camera coaching requires a confident accepted rep, cooldown and more work left', () => {
  const pose = { reliable: true, confidence: 0.93, count: 2, now: 15000 }
  assert.equal(cameraCue(pose, 2, 10, 12000), 'Nice rep.')
  assert.equal(cameraCue(pose, 5, 10, 12000), 'Halfway there.')
  assert.equal(cameraCue({ ...pose, count: 5, nextMove: 'Lower with control' }, 5, 12, 0), 'Lower with control')
  assert.equal(cameraCue(pose, 2, 10, 16000), null)
  assert.equal(cameraCue(pose, 2, 2, 0), null)
  for (const invalid of [null, { ...pose, reliable: false }, { ...pose, confidence: 0.6 }]) {
    assert.equal(cameraCue(invalid, 2, 10, 0), null)
  }
})
