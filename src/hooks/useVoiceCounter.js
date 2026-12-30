import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { spokenCandidate, voiceError } from '@/lib/voiceCounting';

function recognitionClass() {
  if (typeof window === 'undefined' || window.isSecureContext === false) return null;
  return [window.SpeechRecognition, window.webkitSpeechRecognition].find(api => typeof api === 'function');
}

// Voice counting stays on for the rest of the workout session once enabled.
// Pause and camera view release the microphone without forgetting that choice.
// A fresh recognizer discards all prior result slots.
export default function useVoiceCounter({ active, suspended, exerciseKey, resetKey = exerciseKey, expectedRep, onCount }) {
  const Recognition = recognitionClass();
  const [status, setStatus] = useState('idle');
  const [enabled, setEnabled] = useState(false);
  const [previousResetKey, setPreviousResetKey] = useState(resetKey);
  if (resetKey !== previousResetKey) {
    setPreviousResetKey(resetKey);
    setEnabled(false);
    setStatus(prev => prev === 'unsupported' ? prev : 'idle');
  }
  const session = useRef(null);
  const expected = useRef(expectedRep);
  const count = useRef(onCount);
  const lastAt = useRef(-Infinity);
  const lastHeard = useRef(null);
  const supported = !!Recognition && status !== 'unsupported';

  useLayoutEffect(() => {
    count.current = onCount;
    if (expected.current !== expectedRep) {
      // Manual correction invalidates pending speech for the previous number.
      clearTimeout(session.current?.pending);
      lastAt.current = Date.now();
    }
    expected.current = expectedRep;
  }, [onCount, expectedRep]);

  const release = useCallback(() => {
    const current = session.current;
    session.current = null;
    if (!current) return;
    clearTimeout(current.restart);
    clearTimeout(current.pending);
    clearTimeout(current.timeout);
    const mic = current.mic;
    if (mic) {
      mic.onstart = mic.onresult = mic.onend = mic.onerror = null;
      try { mic.abort(); } catch { try { mic.stop(); } catch { /* already stopped */ } }
    }
  }, []);

  const start = useCallback(() => {
    if (!Recognition || session.current) return;
    const current = { emptyStarts: 0 };
    session.current = current;
    const fail = reason => {
      if (session.current !== current) return;
      release();
      setEnabled(false);
      setStatus(reason);
    };

    function listen(continuous = true) {
      if (session.current !== current) return;
      let mic;
      const live = () => session.current === current && current.mic === mic;
      const accepted = new Map();
      let pendingGuess = null;
      const began = Date.now();
      try {
        setStatus('starting');
        mic = new Recognition();
        current.mic = mic;
        mic.lang = 'en-US';
        mic.continuous = continuous;
        mic.interimResults = true;
        mic.onstart = () => {
          if (!live()) return;
          clearTimeout(current.timeout);
          setStatus('listening');
        };
        mic.onresult = event => {
          if (!live()) return;
          clearTimeout(current.timeout);
          clearTimeout(current.pending);
          const priorGuess = pendingGuess;
          pendingGuess = null;
          if (document.hidden || window.speechSynthesis?.speaking) return;
          setStatus('listening');
          const results = event.results;
          for (let i = event.resultIndex ?? 0; i < results.length; i++) {
            const result = results[i];
            const transcript = result?.[0]?.transcript || '';
            const confidence = result?.[0]?.confidence;
            if (confidence > 0 && confidence < 0.35) continue;
            const rep = expected.current;
            if (!spokenCandidate(transcript, rep, accepted.get(i))) continue;
            // Repeated interim updates should not keep restarting the debounce.
            const since = priorGuess?.index === i && priorGuess.rep === rep ? priorGuess.since : Date.now();
            const commit = () => {
              if (!live() || document.hidden || window.speechSynthesis?.speaking ||
                  expected.current !== rep || Date.now() - lastAt.current < 260) return;
              if (lastHeard.current === rep && Date.now() - lastAt.current < 900) return;
              accepted.set(i, rep);
              lastHeard.current = rep;
              lastAt.current = Date.now();
              expected.current++;
              current.emptyStarts = 0;
              count.current?.();
            };
            // Wait briefly for unstable interim guesses to settle. A final
            // result supersedes the timer instead of adding a second rep.
            if (result.isFinal) commit();
            else {
              pendingGuess = { index: i, rep, since };
              current.pending = setTimeout(commit, Math.max(0, since + 220 - Date.now(), lastAt.current + 260 - Date.now()));
            }
            break;
          }
        };
        mic.onerror = event => {
          if (!live()) return;
          clearTimeout(current.pending);
          if (event.error === 'no-speech') {
            // Some engines omit onend after a silence timeout.
            clearTimeout(current.timeout);
            current.timeout = setTimeout(() => fail('error'), 1500);
          } else fail(voiceError(event.error));
        };
        mic.onend = () => {
          if (!live()) return;
          clearTimeout(current.timeout);
          clearTimeout(current.pending);
          current.mic = null;
          current.emptyStarts = Date.now() - began < 1200 ? current.emptyStarts + 1 : 0;
          if (current.emptyStarts >= 3) return fail('unsupported');
          setStatus('starting');
          current.restart = setTimeout(() => listen(continuous), 240);
        };
        current.timeout = setTimeout(() => fail('error'), 12000);
        mic.start();
      } catch (err) {
        clearTimeout(current.timeout);
        current.mic = null;
        try { mic?.abort(); } catch { /* no active recognizer */ }
        const reason = voiceError(err.name);
        if (continuous && mic && (reason === 'error' || err.name === 'NotSupportedError')) {
          listen(false);
        } else {
          fail(mic ? reason : 'unsupported');
        }
      }
    }
    listen();
  }, [Recognition, release]);

  useLayoutEffect(() => {
    lastAt.current = -Infinity;
    lastHeard.current = null;
    return release;
  }, [exerciseKey, active, release]);

  useLayoutEffect(() => {
    if (active && enabled && !suspended && supported) start();
    else release();
  }, [active, enabled, suspended, supported, start, release]);

  function toggle() {
    if (!supported || !active || suspended) return;
    if (enabled) {
      release();
      setEnabled(false);
      setStatus('idle');
    } else {
      setEnabled(true);
      start(); // Keep the first permission request inside the user gesture.
    }
  }
  return { supported, enabled, status: enabled && suspended ? 'paused' : status, toggle };
}
