// Pure formatting for short Uttar AI snippets. Kept separate from ai.js so it
// can be unit tested without Firebase or a browser.

export function cleanInsightText(text, fallback) {
  const cleaned = String(text || '')
    .replace(/```/g, ' ')
    .replace(/^\s*(?:coach|uttar ai|ai|insight)\s*:\s*/i, '')
    .replace(/[*_`>#]/g, '')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  const firstSentence = (cleaned.match(/^[^.!?]+[.!?]?/) || [cleaned])[0].trim();
  const capped = firstSentence.length > 240 ? `${firstSentence.slice(0, 237).trimEnd()}…` : firstSentence;
  return capped.endsWith('.') || capped.endsWith('!') || capped.endsWith('?') ? capped : `${capped}.`;
}
