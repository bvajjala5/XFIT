import { createContext, useContext } from 'react'

// Lets any page inside AppLayout open the Uttar AI coach that lives in the app
// chrome. Keeping the panel in one place means every entry point shares the
// same state, focus trap and preloaded bundle.
const UttarAIContext = createContext(() => {})

const MODES = new Set(['chat', 'workout', 'plan'])

/** Accept a string or { prompt, mode }; ignore React/DOM event objects. */
export function normalizeAIPrefill(value) {
  if (typeof value === 'string') {
    const prompt = value.trim();
    return prompt ? { prompt } : null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if ('nativeEvent' in value || typeof value.preventDefault === 'function' || typeof value.isDefaultPrevented === 'function') return null;

  const raw = typeof value.prompt === 'string' ? value.prompt : typeof value.text === 'string' ? value.text : '';
  const prompt = raw.trim();
  const mode = MODES.has(value.mode) ? value.mode : undefined;
  return prompt || mode ? { prompt, mode, autoSend: value.autoSend === true } : null;
}

export function UttarAIProvider({ onOpen, children }) {
  return <UttarAIContext.Provider value={onOpen}>{children}</UttarAIContext.Provider>
}

export const useUttarAI = () => useContext(UttarAIContext)
