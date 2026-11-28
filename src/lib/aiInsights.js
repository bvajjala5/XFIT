// Short, data-grounded Uttar AI snippets used around the app.
// Callers pass counts and aggregates only — never raw health values, prompts,
// food names, or message content. Failures fall back to deterministic copy so
// the UI still works offline or when the coach is busy.

import { callAI } from './ai';
import { cleanInsightText } from './aiInsightText';

export { cleanInsightText };

const BASE_RULES = `You are Uttar Fitness's concise in-app coach.
Return exactly one short sentence, 10-28 words, with no markdown, quotes, labels, or emoji.
Use only the facts supplied. Do not invent numbers, injuries, health conditions, or medical advice.
Be warm, specific, and actionable. Never mention paid plans, credits, subscriptions, or upgrades.`;

const SYSTEMS = {
  home: `${BASE_RULES} Suggest one realistic next workout action for today.`,
  whyWorkout: `${BASE_RULES} Explain in one sentence why this workout fits the person's recent training and goals.`,
  debrief: `${BASE_RULES} Reflect on one completed workout and suggest one concrete next step.`,
  insights: `${BASE_RULES} Explain the training trend in one plain-English sentence.`,
};

export async function requestInsight({ kind, facts, fallback }) {
  if (!fallback) return '';
  try {
    const text = await callAI({
      system: SYSTEMS[kind] || SYSTEMS.home,
      messages: [{ role: 'user', content: JSON.stringify(facts) }],
      maxTokens: 90,
      allowMock: false,
      mode: `insight_${kind}`,
    });
    return cleanInsightText(text, fallback);
  } catch {
    return fallback;
  }
}
