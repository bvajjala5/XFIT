// Pure validation for optional AI meal parsing. No Firebase, no network, no
// environment access, so it can be unit tested directly.

export function parseJSONish(text) {
  const cleaned = String(text || '').replace(/```/g, ' ').trim();
  const starts = [cleaned.indexOf('{'), cleaned.indexOf('[')].filter((n) => n >= 0);
  if (!starts.length) throw new Error('No JSON in response');
  const start = Math.min(...starts);
  const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (end <= start) throw new Error('Incomplete JSON response');
  return JSON.parse(cleaned.slice(start, end + 1));
}

/** Map a model reply onto local foods. Anything unverifiable is rejected. */
export function normalizeMealAIParse(parsed, engine) {
  const raw = Array.isArray(parsed) ? parsed : parsed?.items || parsed?.foods;
  if (!engine?.top || !Array.isArray(raw) || raw.length < 1 || raw.length > 6) return null;

  const items = [];
  for (const candidate of raw.slice(0, 6)) {
    const text = String(candidate?.text || candidate?.food || candidate?.name || '').trim().slice(0, 60);
    const grams = Number(candidate?.grams);
    if (!text || !Number.isFinite(grams) || grams < 1 || grams > 3000) return null;
    const food = engine.top(text);
    if (!food) return null;
    items.push({ food, grams: Math.round(grams) });
  }

  return {
    title: items.map(({ food }) => String(food.label || food.name || '').replace(/,.*$/, '')).join(' + '),
    items,
  };
}
