// Accent preference: neutral ink or a custom colour chosen by the user.
// The chosen hex is stored on this device only and expanded into the same HSL
// tokens the rest of the app already uses for active states and CTAs.
// This module is imported by Node tests, so never touch the DOM at load time.

export const ACCENT_KEY = 'xfit-accent'
export const CUSTOM_PREFIX = 'custom:'
export const ACCENTS = ['neutral', 'custom']
export const DEFAULT_CUSTOM_COLOR = '#3b82f6'
export const DEFAULT_ACCENT = `${CUSTOM_PREFIX}${DEFAULT_CUSTOM_COLOR}`

/** Accept #RGB or #RRGGBB (with or without the hash) and return #rrggbb. */
export function normalizeHex(value) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  const full = /^#?([0-9a-f]{6})$/i.exec(text)
  if (full) return `#${full[1].toLowerCase()}`
  const short = /^#?([0-9a-f]{3})$/i.exec(text)
  if (short) return `#${short[1].toLowerCase().split('').map((char) => char + char).join('')}`
  return null
}

/** Hex → [hue, saturation%, lightness%], used to feed the CSS colour tokens. */
export function hexToHsl(value) {
  const hex = normalizeHex(value)
  if (!hex) return [217, 91, 60]
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (delta) {
    s = delta / (1 - Math.abs(2 * l - 1))
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)]
}

const clamp = (min, max, value) => Math.min(max, Math.max(min, value))

/** Tokens for a custom colour, tuned for legibility on both wallpapers. */
export function customAccentVars(hex) {
  const color = normalizeHex(hex) || DEFAULT_CUSTOM_COLOR
  const [h, s, l] = hexToHsl(color)
  const r = parseInt(color.slice(1, 3), 16)
  const g = parseInt(color.slice(3, 5), 16)
  const b = parseInt(color.slice(5, 7), 16)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return {
    '--custom-h': String(h),
    '--custom-s': `${s}%`,
    '--custom-l': `${l}%`,
    '--custom-solid-dark': `${clamp(54, 72, l)}%`,
    '--custom-text-dark': `${clamp(68, 86, l + 14)}%`,
    '--custom-solid-light': `${clamp(28, 46, l - 8)}%`,
    '--custom-text-light': `${clamp(24, 42, l - 12)}%`,
    '--custom-foreground': luminance > 0.58 ? '0 0% 9%' : '0 0% 100%',
  }
}

export function isCustomAccent(accent) {
  return typeof accent === 'string' && accent.startsWith(CUSTOM_PREFIX)
}

/** The stored form is `custom:#rrggbb`; return just the hex for colour inputs. */
export function customColor(accent) {
  if (!isCustomAccent(accent)) return DEFAULT_CUSTOM_COLOR
  return normalizeHex(accent.slice(CUSTOM_PREFIX.length)) || DEFAULT_CUSTOM_COLOR
}

export function migrateAccent(saved) {
  if (saved === 'neutral') return 'neutral'
  if (isCustomAccent(saved)) {
    const hex = normalizeHex(saved.slice(CUSTOM_PREFIX.length))
    if (hex) return `${CUSTOM_PREFIX}${hex}`
  }
  // Blueprint was the old second preset: keep those users on the same blue.
  if (saved === 'blueprint') return `${CUSTOM_PREFIX}${DEFAULT_CUSTOM_COLOR}`
  if (saved === DEFAULT_ACCENT) return DEFAULT_ACCENT
  return DEFAULT_ACCENT
}

function readStorage() {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(ACCENT_KEY)
  } catch {
    /* localStorage can be unavailable in private modes. */
  }
  return null
}

function writeStorage(value) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(ACCENT_KEY, value)
  } catch {
    /* The current session can still use the selected accent. */
  }
}

export function getAccent() {
  const saved = readStorage()
  const accent = migrateAccent(saved)
  if (saved !== accent) writeStorage(accent)
  return accent
}

/** Apply the preference to the root element so CSS can swap colour tokens. */
export function applyAccent(accent = getAccent()) {
  const normalized = migrateAccent(accent)
  if (typeof document === 'undefined') return normalized
  const root = document.documentElement
  root.dataset.accent = isCustomAccent(normalized) ? 'custom' : normalized
  if (isCustomAccent(normalized)) {
    const vars = customAccentVars(customColor(normalized))
    Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value))
  } else {
    Object.keys(customAccentVars(DEFAULT_CUSTOM_COLOR))
      .forEach((key) => root.style.removeProperty(key))
  }
  return normalized
}

/** Persist a preset choice and apply it immediately. */
export function setAccent(accent) {
  const normalized = migrateAccent(accent)
  writeStorage(normalized)
  return applyAccent(normalized)
}

/** Persist an arbitrary colour (or null when the input is not a valid hex). */
export function setCustomColor(hex) {
  const color = normalizeHex(hex)
  if (!color) return null
  return setAccent(`${CUSTOM_PREFIX}${color}`)
}
