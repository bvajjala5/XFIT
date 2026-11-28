import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSpokenRep } from '@/lib/voiceCounting';

function getRecognitionClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Opt-in spoken rep counting for exercises the camera counter cannot see.
 *
 * The microphone stays off until toggle() is called. Recognition is stopped on
 * pause, set completion, exercise change and unmount. Only the exact next rep
 * number advances the count, and spoken coaching cues are ignored while the
 * browser synthesiser is talking.
 */
export default function useVoiceCounter({ active = true, exerciseKey = 'default', expectedRep = 1, onCount }) {
  const Recognition = getRecognitionClass();
  const supported = Boolean(Recognition);
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('idle');

  const recognitionRef = useRef(null);
  const wantRef = useRef(false);
  const activeRef = useRef(active);
  const expectedRef = useRef(expectedRep);
  const onCountRef = useRef(onCount);
  const lastAtRef = useRef(0);
  const restartTimerRef = useRef(null);
  const startLaterRef = useRef(() => {});

  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => { expectedRef.current = expectedRep; }, [expectedRep]);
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

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    try { recognition.lang = navigator.language || 'en-US'; } catch { /* use browser default */ }

    recognition.onresult = (event) => {
      // Never count the app's own "3, 2, 1" or set announcements as reps.
      if (typeof window !== 'undefined' && window.speechSynthesis?.speaking) return;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result?.isFinal) continue;
        const spoken = parseSpokenRep(result[0]?.transcript);
        if (spoken !== expectedRef.current) continue;
        const now = Date.now();
        if (now - lastAtRef.current < 350) continue;
        lastAtRef.current = now;
        expectedRef.current += 1;
        onCountRef.current?.();
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        wantRef.current = false;
        setEnabled(false);
        setStatus('blocked');
        teardown();
        return;
      }
      if (code === 'no-speech' || code === 'aborted') return;
      setStatus('error');
    };

    recognition.onend = () => {
      teardown();
      setStatus('idle');
      if (wantRef.current && activeRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (wantRef.current && activeRef.current && !recognitionRef.current) startLaterRef.current();
        }, 250);
      }
    };

    recognitionRef.current = recognition;
    wantRef.current = true;
    setEnabled(true);
    setStatus('listening');
    try {
      recognition.start();
    } catch {
      wantRef.current = false;
      setEnabled(false);
      setStatus('error');
      teardown();
    }
  }, [Recognition, teardown]);

  useEffect(() => { startLaterRef.current = start; }, [start]);

  const stop = useCallback(() => {
    wantRef.current = false;
    clearTimeout(restartTimerRef.current);
    teardown();
    setEnabled(false);
    setStatus('idle');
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
    clearTimeout(restartTimerRef.current);
    teardown();
  }, [teardown]);

  return { supported, enabled, status, toggle };
}
