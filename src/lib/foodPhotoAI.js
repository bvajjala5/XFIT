// Optional AI food-photo logging. One photo the person explicitly chose is
// downscaled on the device and sent through the existing AI proxy. The model
// only names visible foods and estimates edible grams; nutrition still comes
// from the bundled food database, and the user reviews the preview before
// anything is logged. The photo is never stored by Uttar Fitness.

import { callAI } from './ai';
import { parseJSONish } from './mealTextParse.js';
import { normalizeFoodPhotoParse } from './foodPhotoParse.js';

const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.82;

const SYSTEM = `You identify foods in one meal photo. Reply with JSON only.
Never estimate calories or macros, never name a restaurant or brand, and never comment on the person, plate, room, or image quality.
Use only foods you can actually see. Prefer the most generic accurate name. If no food is visible, return an empty list.`;

const PROMPT = `List the foods visible in this meal photo.
Return exactly this JSON shape: {"items":[{"text":"generic food name","grams":120}]}
Rules:
- 1 to 6 items, largest component first.
- Use simple, generic names, for example "cheese pizza" (not "margherita pizza"), "grilled chicken", "white rice", "green salad", "french fries".
- grams is the estimated edible weight for the portion shown. Use a normal serving if unsure.
- No nutrition values, brands, recipes, or extra keys.
- If there is no food in the photo, return {"items":[]}.`;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that photo.'));
    };
    image.src = url;
  });
}

/** Downscale to a small JPEG so the upload stays quick on mobile data. */
export async function compressFoodPhoto(file, { maxDimension = MAX_DIMENSION, quality = JPEG_QUALITY } = {}) {
  if (!file) throw new Error('Choose a photo first.');
  if (file.type && !file.type.startsWith('image/')) throw new Error('Choose an image file.');

  const { image, url } = await loadImage(file);
  try {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('Could not read that photo.');

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare that photo.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Identify the foods in one photo and match them to the local database.
 * Returns `{ title, items, unmatched, photo }`; throws when nothing matches.
 */
export async function analyzeFoodPhoto(file, engine) {
  if (!engine) throw new Error('The food database is still loading.');

  const photo = await compressFoodPhoto(file);
  const base64 = photo.split(',')[1];
  if (!base64) throw new Error('Could not read that photo.');

  const response = await callAI({
    system: SYSTEM,
    messages: [{ role: 'user', content: PROMPT }],
    image: { mimeType: 'image/jpeg', data: base64 },
    maxTokens: 260,
    allowMock: false,
    mode: 'food_photo',
    timeoutMs: 25000,
  });

  const parsed = normalizeFoodPhotoParse(parseJSONish(response), engine);
  if (!parsed) throw new Error('No foods in that photo matched the food database.');
  return { ...parsed, photo };
}
