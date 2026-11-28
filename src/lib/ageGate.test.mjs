import test from 'node:test';
import assert from 'node:assert/strict';
import { AGE_KEY, getAgeBracket, hasAgeConfirmation, saveAgeBracket } from './ageGate.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test('an unconfirmed visitor cannot sign in', (t) => {
  globalThis.localStorage = memoryStorage();
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(getAgeBracket(), null);
  assert.equal(hasAgeConfirmation(), false);
});

test('valid age bands are stored and recognised', (t) => {
  globalThis.localStorage = memoryStorage();
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(saveAgeBracket('13-17'), true);
  assert.equal(getAgeBracket(), '13-17');
  assert.equal(hasAgeConfirmation(), true);
  assert.equal(saveAgeBracket('18+'), true);
  assert.equal(getAgeBracket(), '18+');
});

test('under-13 and unknown values never become a confirmation', (t) => {
  globalThis.localStorage = memoryStorage();
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(saveAgeBracket('under-13'), false);
  assert.equal(saveAgeBracket(''), false);
  assert.equal(globalThis.localStorage.getItem(AGE_KEY), null);
  assert.equal(hasAgeConfirmation(), false);
});

test('a tampered stored value is ignored', (t) => {
  globalThis.localStorage = memoryStorage();
  globalThis.localStorage.setItem(AGE_KEY, 'under-13');
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(getAgeBracket(), null);
  assert.equal(hasAgeConfirmation(), false);
});

test('storage failures fail closed', (t) => {
  globalThis.localStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(getAgeBracket(), null);
  assert.equal(saveAgeBracket('18+'), false);
  assert.equal(hasAgeConfirmation(), false);
});
