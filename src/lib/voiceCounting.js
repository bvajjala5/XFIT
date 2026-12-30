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
  twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const FILLER = /\b(rep|reps|count|number|okay|ok|please)\b/g;

function cleanTokens(transcript) {
  // Ignore clocks, decimals, prices and negative numbers.
  if (/\d[.:/]\d|[-$]\s*\d|[0-9]%/.test(transcript)) return [];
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
  if (tokens[1] === 'hundred') {
    const hundreds = NUMBER_WORDS[tokens[0]];
    if (!(hundreds >= 1 && hundreds <= 9)) return null;
    if (tokens.length === 2) return hundreds * 100;
    const rest = tokens.slice(tokens[2] === 'and' ? 3 : 2);
    if (!rest.length || rest.length > 2 || rest.includes('hundred')) return null;
    const tail = parseSpokenRep(rest.join(' '));
    return tail && tail < 100 ? hundreds * 100 + tail : null;
  }
  if (tokens.length === 2) {
    const tens = NUMBER_WORDS[tokens[0]], units = NUMBER_WORDS[tokens[1]];
    return tens >= 20 && units > 0 && units < 10 ? tens + units : null;
  }
  if (tokens.length !== 1) return null;

  const token = tokens[0];
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= 1 && value <= 999 ? value : null;
  }
  return NUMBER_WORDS[token] > 0 ? NUMBER_WORDS[token] : null;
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

  const literal = parseSpokenRep(transcript);
  if (literal === expected) return expected;
  if (tokens.length > 1 && tokens.every(word => parseSpokenRep(word) === expected)) return expected;
  if (lastCounted !== expected - 1 || lastCounted < 1) return literal;

  // Browsers can extend one interim result for the entire set. Only accept
  // a contiguous sequence ending in the next rep, never an arbitrary suffix.
  if (tokens.length === 1 && /^\d+$/.test(tokens[0])) {
    let joined = String(expected);
    for (let n = lastCounted; n > 0 && joined.length < tokens[0].length; n--) {
      joined = String(n) + joined;
    }
    return joined === tokens[0] ? expected : literal;
  }
  const sequence = [];
  for (let i = 0; i < tokens.length; i++) {
    const compound = i + 1 < tokens.length ? parseSpokenRep(tokens[i] + ' ' + tokens[i + 1]) : null;
    const number = compound ?? parseSpokenRep(tokens[i]);
    if (!number) return null;
    if (compound) i++;
    if (number !== sequence.at(-1)) sequence.push(number);
  }
  if (sequence.at(-1) === expected &&
      sequence.every((n, i) => n === expected - sequence.length + 1 + i)) return expected;
  return literal;
}

/** A result slot can be revised many times before it becomes final. */
export function spokenCandidate(transcript, expected, previous) {
  if (parseSpokenRepNear(transcript, expected, expected - 1) !== expected) return false;
  // A changed guess for one utterance is not a second rep. Require an
  // extension ("one" -> "one two") before reusing the same result slot.
  if (previous != null) {
    if (expected !== previous + 1) return false;
    const tokens = cleanTokens(transcript);
    if (tokens.length === 1) return tokens[0].endsWith(String(previous) + String(expected));
    return tokens.some((token, i) => parseSpokenRep(token) === previous ||
      parseSpokenRep(tokens.slice(i, i + 2).join(' ')) === previous);
  }
  return true;
}

export function voiceError(code) {
  switch (code) {
    case 'not-allowed': case 'NotAllowedError': case 'SecurityError': return 'blocked';
    case 'service-not-allowed': case 'language-not-supported': case 'NotSupportedError': return 'unsupported';
    case 'audio-capture': case 'NotFoundError': case 'NotReadableError': return 'microphone';
    case 'network': return 'network';
    default: return 'error';
  }
}
