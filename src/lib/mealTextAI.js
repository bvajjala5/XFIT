// Optional Uttar AI parser for messy meal descriptions. It never decides the
// nutrition itself: every suggested food must still match the bundled local
// database, and the app opens an editable preview before anything is saved.

import { callAI } from './ai';
import { normalizeMealAIParse, parseJSONish } from './mealTextParse.js';

export { normalizeMealAIParse };

const SYSTEM = `You turn a meal description into a short shopping-style list.
Reply with JSON only, exactly: {"items":[{"text":"food name","grams":100}]}.
Use only foods the person actually named. Do not invent foods, brands, or nutrition values.
Use grams for amounts. If an amount is unclear, use a normal serving size.
Keep 1 to 6 items. No markdown, prose, or extra keys.`;

export async function parseMealTextWithAI(text, engine) {
  const description = String(text || '').trim().slice(0, 300);
  if (!engine?.top || description.length < 3) return null;
  const response = await callAI({
    system: SYSTEM,
    messages: [{ role: 'user', content: description }],
    maxTokens: 160,
    allowMock: false,
    mode: 'food_parse',
  });
  return normalizeMealAIParse(parseJSONish(response), engine);
}
