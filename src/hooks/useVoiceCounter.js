import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSpokenRepNear } from '@/lib/voiceCounting';

function getRecognitionClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Opt-in spoken rep counting for exercises the camera counter cannot see.
 *
 * The microphone stays off until toggle() is called. Recognition is stopped on
 * pause, set completion, exercise change and unmount. Only a single spoken
 * number matching the exact next rep advances the count, so coaching phrases
 * and background chatter cannot skip reps.
 */
export default function useVoiceCounter({ active = true, exerciseKey = 'default', expectedRep = 1, onCount }) {
  const Recognition = getRecognitionClass();
  const supported = Boolean(Recognition);
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('idle');
  const [lastHeard, setLastHeard] = useState('');

  const recognitionRef = useRef(null);
  const wantRef = useRef(false);
  const activeRef = useRef(active);
  const expectedRef = useRef(expectedRep);
  const lastCountedRef = useRef(Math.max(0, expectedRep - 1));
  const onCountRef = useRef(onCount);
  const lastAtRef = useRef(0);
  const restartTimerRef = useRef(null);
  const startLaterRef = useRef(() => {});
  const fatalErrorRef = useRef(false);

  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => {
    expectedRef.current = expectedRep;
    lastCountedRef.current = Math.max(0, expectedRep - 1);
  }, [expectedRep]);
  useEffect(() => { onCountRef.current = onCount; }, [onCount]);

  const teardown = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (!recognition) return;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try { recognition.stop(); } catch { /* already stopped */ }
    try { recognition.abort(); } catch { /* already aborted */ }
  }, []);

  const start = useCallback(() => {
    if (!Recognition || !activeRef.current || recognitionRef.current) return;
    clearTimeout(restartTimerRef.current);
    fatalErrorRef.current = false;

    const recognition = new Recognition();
    recognition.continuous = true;
    // Interim results are the difference between reacting on the spoken number
    // and waiting for the recognizer's end-of-sentence silence (~2–3s). We still
    // only advance once per expected number; the ref below rejects repeats.
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    // Number words are English; don't inherit a device locale that would
    // transcribe "one" into a different language.
    try { recognition.lang = 'en-US'; } catch { /* use browser default */ }

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = String(result?.[0]?.transcript || '').trim();
        const spoken = parseSpokenRepNear(transcript, expectedRef.current, lastCountedRef.current);
        if (spoken === null) continue;

        setLastHeard(transcript.replace(/[.!]+$/, ''));
        if (spoken !== expectedRef.current) continue;
        // Small guard for a stale final result arriving right after the
        // interim one that already counted this rep. The expected number has
        // moved on, so a genuine next rep still passes immediately.
        const now = Date.now();
        if (now - lastAtRef.current < 120) continue;
        lastAtRef.current = now;
        lastCountedRef.current = expectedRef.current;
        expectedRef.current += 1;
        setLastHeard('');
        onCountRef.current?.();
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        wantRef.current = false;
        fatalErrorRef.current = true;
        setEnabled(false);
        setStatus('blocked');
        teardown();
        return;
      }
      if (code === 'no-speech' || code === 'aborted') return;
      fatalErrorRef.current = true;
      wantRef.current = false;
      setStatus('error');
      teardown();
    };

    recognition.onend = () => {
      teardown();
      setStatus('idle');
      if (!fatalErrorRef.current && wantRef.current && activeRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (wantRef.current && activeRef.current && !recognitionRef.current) startLaterRef.current();
        }, 120);
      }
    };

    recognitionRef.current = recognition;
    wantRef.current = true;
    setEnabled(true);
    setStatus('listening');

    const fail = () => {
      wantRef.current = false;
      fatalErrorRef.current = true;
      setEnabled(false);
      setStatus('error');
      teardown();
    };

    try {
      recognition.start();
    } catch {
      // Some WebKit builds reject continuous recognition. Retry once as a
      // short utterance recognizer; onend will restart it for the next rep.
      try {
        recognition.continuous = false;
        recognition.start();
      } catch {
        fail();
      }
    }
  }, [Recognition, teardown]);

  useEffect(() => { startLaterRef.current = start; }, [start]);

  const stop = useCallback(() => {
    wantRef.current = false;
    fatalErrorRef.current = true;
    clearTimeout(restartTimerRef.current);
    teardown();
    setEnabled(false);
    setStatus('idle');
    setLastHeard('');
  }, [teardown]);

  const toggle = useCallback(() => {
    if (!supported) return;
    if (wantRef.current) stop();
    else start();
  }, [supported, start, stop]);

  useEffect(() => {
    if (!active && wantRef.current) stop();
  }, [active, stop]);

  // A new exercise gets a fresh count and a fresh mic decision.
  useEffect(() => {
    if (wantRef.current) stop();
  }, [exerciseKey, stop]);

  useEffect(() => () => {
    wantRef.current = false;
    fatalErrorRef.current = true;
    clearTimeout(restartTimerRef.current);
    teardown();
  }, [teardown]);

  return { supported, enabled, status, lastHeard, toggle };
}
