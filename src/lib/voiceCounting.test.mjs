import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpokenRep } from './voiceCounting.js';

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
  assert.equal(parseSpokenRep('twenty one'), null);
  assert.equal(parseSpokenRep(''), null);
  assert.equal(parseSpokenRep('0'), null);
  assert.equal(parseSpokenRep('1000'), null);
});
