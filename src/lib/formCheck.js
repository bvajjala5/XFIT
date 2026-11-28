import { callAI } from './ai'

const SYSTEM = `You are Uttar AI, a strength and mobility coach reviewing ONE still photo the person chose to capture.
Assess only what is visible: body position, joint alignment, range of motion, stance, and any obvious safety risk.
Reply in under 90 words with two or three numbered practical tips. Be specific and calm. If something already looks good, say so first.
If the person is not clearly visible, or the exercise is not clear, say that plainly and ask them to step back and capture again.
Never diagnose injuries or give medical advice. Do not mention frames, images, the camera, or that you are an AI.`

export function buildFormPrompt(exerciseName) {
  return `Exercise: ${exerciseName || 'this exercise'}.\nThis is the still I just captured. Give me two or three practical form tips.`
}

/**
 * Send one compressed camera frame to the AI coach. Mock responses are disabled:
 * a fake "form check" would be worse than an honest error.
 */
export async function analyzeForm(exerciseName, imageDataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(imageDataUrl || ''))
  if (!match) throw new Error('Could not read the camera image.')

  return callAI({
    system: SYSTEM,
    messages: [{ role: 'user', content: buildFormPrompt(exerciseName) }],
    image: { mimeType: match[1], data: match[2] },
    maxTokens: 320,
    allowMock: false,
    mode: 'formcheck',
  })
}
