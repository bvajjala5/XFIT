import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMealAIParse } from './mealTextParse.js';

const engine = {
  top: (text) => {
    const key = String(text || '').toLowerCase();
    if (key.includes('egg')) return { label: 'Egg, hard-boiled', name: 'Eggs, hard-boiled' };
    if (key.includes('toast')) return { label: 'White bread', name: 'Bread, white' };
    return null;
  },
};

test('AI meal suggestions are mapped to verified local foods', () => {
  const meal = normalizeMealAIParse({ items: [
    { text: '2 eggs', grams: 100 },
    { text: 'toast', grams: 30 },
  ] }, engine);
  assert.deepEqual(meal.items.map((i) => i.food.label), ['Egg, hard-boiled', 'White bread']);
  assert.deepEqual(meal.items.map((i) => i.grams), [100, 30]);
  assert.equal(meal.title, 'Egg + White bread');
});

test('unknown foods, bad amounts, and empty replies are rejected', () => {
  assert.equal(normalizeMealAIParse({ items: [{ text: 'pizza', grams: 100 }] }, engine), null);
  assert.equal(normalizeMealAIParse({ items: [{ text: 'eggs', grams: -1 }] }, engine), null);
  assert.equal(normalizeMealAIParse({ items: [] }, engine), null);
  assert.equal(normalizeMealAIParse(null, engine), null);
});
