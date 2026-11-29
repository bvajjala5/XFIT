// Short, data-grounded Uttar AI snippets used around the app.
// Callers pass counts and aggregates only — never raw health values, prompts,
// food names, or message content. Failures fall back to deterministic copy so
// the UI still works offline or when the coach is busy.

import { callAI } from './ai';
import { cleanInsightText } from './aiInsightText';

export { cleanInsightText };

const BASE_RULES = `You are Uttar Fitness's concise in-app coach.
Return exactly one short sentence, 10-28 words, with no markdown, quotes, labels, or emoji.
Use only the facts supplied. If a period fact is present, treat "this week" facts as that window. Do not invent numbers, injuries, health conditions, or medical advice.
Be warm, specific, and actionable. Never mention paid plans, credits, subscriptions, or upgrades.`;

const SYSTEMS = {
  home: `${BASE_RULES} Suggest one realistic next workout action for today.`,
  focus: `${BASE_RULES} Summarise today's focus using only the supplied workout, fuel, and habit buckets. Keep it practical and non-medical.`,
  whyWorkout: `${BASE_RULES} Explain in one sentence why this workout fits the person's recent training and goals.`,
  debrief: `${BASE_RULES} Reflect on one completed workout and suggest one concrete next step.`,
  insights: `${BASE_RULES} Explain the training trend in one plain-English sentence.`,
  weekly: `${BASE_RULES} Suggest how to handle a missed session. Use only the supplied counts and day offsets. The app will ask before changing anything.`,
  adaptive: `${BASE_RULES} Give one calm in-workout cue using only the supplied set, rep, and timing state. No health data.`,
  goals: `${BASE_RULES} Suggest one realistic goal adjustment from the supplied training history. Use the exact unit supplied. The app will ask before saving.`,
  compare: `${BASE_RULES} Compare this session with the supplied past summary in one sentence. No medical advice.`,
  runImport: `${BASE_RULES} Summarise the supplied import counts and flag any unusual rows in one sentence. Do not invent file details.`,
  readiness: `${BASE_RULES} Suggest today's training intensity from the supplied check-in buckets. Weigh stress, energy, sleep, soreness, nutrition, hydration, and joint pain together; mention the strongest limiting bucket when one is present. Keep it optional, non-medical, and never say you changed a plan.`,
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
