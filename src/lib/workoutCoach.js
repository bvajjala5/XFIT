// Prefer installed voices for latency-sensitive cues. Apple often puts
// the voice quality in voiceURI rather than in the display name.
export function pickCoachVoice(voices) {
  let best = null
  let bestScore = -Infinity
  for (const voice of voices) {
    if (!/^en(?:[-_]US)?$/i.test(voice.lang)) continue
    const name = `${voice.name} ${voice.voiceURI || ''}`
    if (/compact|novelty|whisper|bad news|good news|bells|boing|organ|zarvox|trinoids|cellos|albert|fred|junior|ralph|kathy|bubbles|jester|hysterical|bahh|wobble|superstar|grandma|grandpa/i.test(name)) continue
    let score = /US$/i.test(voice.lang) ? 20 : 0
    if (/premium/i.test(name)) score += 80
    else if (/enhanced|natural|neural|online/i.test(name)) score += 60
    if (/ava|samantha|zoe|allison|evan|nicky|aria|jenny|google us english/i.test(name)) score += 10
    if (voice.localService) score += 15
    if (score > bestScore) {
      best = voice
      bestScore = score
    }
  }
  return best
}

function cleanForSpeech(text) {
  return text
    .replace(/\bSpO2\b/gi, 'blood oxygen').replace(/(\d+)\s*x\s*(\d+)/gi, '$1 by $2')
    .replace(/\blbs\b/gi, 'pounds').replace(/\breps\b/gi, 'reps').replace(/\bmin\b/gi, 'minutes').replace(/\bsec\b/gi, 'seconds')
    .replace(/\bHIIT\b/g, 'hit').replace(/\bAMRAP\b/g, 'as many reps as possible')
    .replace(/[—–]/g, ',').replace(/\s+/g, ' ').trim();
}

// Start speech inside the Start/Resume tap before the player loads on iOS.
export function primeCoach() {
  try {
    const synth = window.speechSynthesis
    if (synth && !synth.speaking && !synth.pending) {
      const silent = new SpeechSynthesisUtterance(' ')
      silent.volume = 0
      synth.speak(silent)
    }
  } catch { /* speech is optional */ }
}

export function stopCoach() {
  try { window.speechSynthesis?.cancel() } catch { /* unavailable in some webviews */ }
}

// Never wait for voiceschanged or queue old numbers behind longer lines.
// Re-read the list each time so a later voice load benefits the next cue.
export function speakCoach(text, optional = false) {
  try {
    const synth = window.speechSynthesis
    if (!synth || document.hidden || !text) return false
    if (synth.speaking || synth.pending) {
      if (optional) return false
      stopCoach()
    }
    const utterance = new SpeechSynthesisUtterance(cleanForSpeech(text))
    const voice = pickCoachVoice(synth.getVoices?.() || [])
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang || 'en-US'
    utterance.rate = /^[123]$/.test(text) ? 1 : 0.97
    utterance.pitch = 1
    utterance.volume = 1
    synth.speak(utterance)
    return true
  } catch { return false }
}

export function coachCue({ phase, remaining, exercise, nextName, setIndex, resumed }) {
  if (phase === 'complete') return 'Workout complete. Well done.'
  if ([1, 2, 3].includes(remaining)) return String(remaining)
  if (phase === 'prepare') return null
  if (phase === 'rest') {
    if (remaining < 7) return 'Rest.'
    return `${setIndex % 2 ? 'Nice work.' : 'Set complete.'} Rest for ${remaining} seconds.`
  }
  if (phase === 'transition') return `Up next, ${nextName}.`
  if (phase === 'work' && remaining != null && remaining < 6) return 'Keep going.'
  if (resumed || setIndex > 0) return `${resumed ? exercise.name + '. ' : ''}Set ${setIndex + 1}.`
  return `${exercise.name}. ${exercise.target} ${exercise.mode === 'reps' ? 'reps' : 'seconds'}.`
}

// Called only for accepted camera reps. A reliable count supports
// encouragement, not claims about alignment or injury risk.
export function cameraCue(pose, reps, target, nextAllowed) {
  if (!pose?.reliable || !(pose.confidence >= 0.72) || reps >= target || !(pose.now >= nextAllowed)) return null
  if (reps === Math.ceil(target / 2)) return 'Halfway there.'
  if (pose.count === 2) return 'Nice rep.'
  return pose.count > 0 && pose.count % 5 === 0 ? pose.nextMove || 'Keep it up.' : null
}
