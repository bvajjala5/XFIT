// Parses a spoken rep number into an integer. Deliberately conservative: the
// voice counter only advances when the user says the exact next number, so
// coaching cues and background noise cannot skip reps.

const NUMBER_WORDS = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

const FILLER = /\b(rep|reps|count|number|okay|ok|please)\b/g;

export function parseSpokenRep(transcript = '') {
  const cleaned = String(transcript)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length !== 1) return null;

  const token = tokens[0];
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= 1 && value <= 999 ? value : null;
  }
  return Number.isInteger(NUMBER_WORDS[token]) ? NUMBER_WORDS[token] : null;
}
