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

function cleanTokens(transcript) {
  return String(transcript)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

export function parseSpokenRep(transcript = '') {
  const tokens = cleanTokens(transcript);
  if (tokens.length !== 1) return null;

  const token = tokens[0];
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= 1 && value <= 999 ? value : null;
  }
  return Number.isInteger(NUMBER_WORDS[token]) ? NUMBER_WORDS[token] : null;
}

/**
 * Context-aware parse for fast, consecutive numbers. Web Speech sometimes
 * merges "one" then "two" into a single "12" interim result. Only accept that
 * merged form when it ends with the exact next rep and starts with the one just
 * counted, so a stray "12" can never skip ahead.
 */
export function parseSpokenRepNear(transcript = '', expected, lastCounted = 0) {
  const tokens = cleanTokens(transcript);
  if (!tokens.length || !Number.isInteger(expected) || expected < 1) return null;

  const expectedText = String(expected);
  const joined = tokens.join('');
  // A merged run such as "12" is ambiguous. Treat it as the next rep only when
  // the part before it is the rep we just counted; otherwise leave it as the
  // literal number and let the strict expected-value check ignore it.
  if (/^\d+$/.test(joined) && joined.length > expectedText.length && joined.endsWith(expectedText)) {
    const prefix = joined.slice(0, -expectedText.length);
    if (prefix === String(lastCounted) || prefix.endsWith(String(lastCounted))) return expected;
  }

  const wordSequence = parseSpokenRep(tokens[tokens.length - 1]) === expected
    && parseSpokenRep(tokens.slice(0, -1).join(' ')) === lastCounted;
  if (wordSequence && tokens.length > 1) return expected;

  return parseSpokenRep(transcript);
}
