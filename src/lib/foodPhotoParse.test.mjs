// Run: node --test src/lib/foodPhotoParse.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PHOTO_ITEMS, normalizeFoodPhotoParse } from './foodPhotoParse.js';

const FOODS = {
  pizza: { id: 'pizza', name: 'Pizza, cheese', label: 'Cheese pizza', servings: [['1 slice', 107]] },
  chicken: { id: 'chicken', name: 'Chicken breast, cooked', label: 'Chicken breast, cooked', servings: [['1 piece', 120]] },
  rice: { id: 'rice', name: 'Rice, white, cooked', label: 'White rice, cooked', servings: [['1 cup', 158]] },
  salad: { id: 'salad', name: 'Lettuce, romaine', label: 'Romaine lettuce', servings: [['1 cup', 47]] },
};

const engine = {
  top(text) {
    const key = String(text || '').toLowerCase();
    if (key.includes('pizza')) return FOODS.pizza;
    if (key.includes('chicken')) return FOODS.chicken;
    if (key.includes('rice')) return FOODS.rice;
    if (key.includes('salad') || key.includes('lettuce')) return FOODS.salad;
    return null;
  },
};

test('maps verified foods and keeps unmatched names for a manual search', () => {
  const result = normalizeFoodPhotoParse({
    items: [
      { text: 'cheese pizza', grams: 150 },
      { text: 'grilled chicken', grams: 120 },
      { text: 'mystery sauce', grams: 30 },
    ],
  }, engine);

  assert.ok(result);
  assert.deepEqual(result.items.map(({ food, grams }) => [food.id, grams]), [['pizza', 150], ['chicken', 120]]);
  assert.deepEqual(result.unmatched, ['mystery sauce']);
  assert.equal(result.title, 'Cheese pizza + Chicken breast');
});

test('merges duplicate foods instead of logging the same item twice', () => {
  const result = normalizeFoodPhotoParse({
    items: [
      { text: 'rice', grams: 100 },
      { text: 'white rice', grams: 120 },
    ],
  }, engine);

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].food.id, 'rice');
  assert.equal(result.items[0].grams, 220);
});

test('falls back to a normal serving when the model omits grams', () => {
  const result = normalizeFoodPhotoParse({ items: [{ text: 'pizza' }] }, engine);
  assert.equal(result.items[0].grams, 107);
});

test('clamps implausible and unsafe amounts', () => {
  const result = normalizeFoodPhotoParse({
    items: [
      { text: 'pizza', grams: 999999 },
      { text: 'chicken', grams: 0 },
    ],
  }, engine);

  assert.deepEqual(result.items.map(({ food, grams }) => [food.id, grams]), [['pizza', 2000], ['chicken', 120]]);
});

test('never returns a result when nothing can be matched locally', () => {
  assert.equal(normalizeFoodPhotoParse({ items: [{ text: 'mystery sauce', grams: 30 }] }, engine), null);
  assert.equal(normalizeFoodPhotoParse({ items: [] }, engine), null);
  assert.equal(normalizeFoodPhotoParse(null, engine), null);
  assert.equal(normalizeFoodPhotoParse({ items: [{ text: 'pizza', grams: 100 }] }, null), null);
});

test('ignores extra items beyond the cap and drops blank names', () => {
  const items = Array.from({ length: MAX_PHOTO_ITEMS + 3 }, () => ({ text: 'pizza', grams: 10 }));
  items.push({ text: '   ', grams: 50 });

  const result = normalizeFoodPhotoParse({ items }, engine);
  assert.equal(result.items[0].grams, MAX_PHOTO_ITEMS * 10);
});
