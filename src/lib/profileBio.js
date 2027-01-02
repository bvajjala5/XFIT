export function ageFromBirthday(birthday, now = new Date()) {
  if (!birthday || typeof birthday !== 'string') return null
  const m = birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2]) - 1
  const day = Number(m[3])
  const dob = new Date(year, month, day)
  if (Number.isNaN(dob.getTime()) || dob.getFullYear() !== year || dob.getMonth() !== month || dob.getDate() !== day) return null
  let age = now.getFullYear() - year
  const beforeBirthday = now.getMonth() < month || (now.getMonth() === month && now.getDate() < day)
  if (beforeBirthday) age -= 1
  return age >= 0 && age <= 120 ? age : null
}

export function isBirthdayToday(birthday, now = new Date()) {
  if (!birthday || typeof birthday !== 'string') return false
  const m = birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return false
  return Number(m[2]) === now.getMonth() + 1 && Number(m[3]) === now.getDate()
}

export function normalizeBirthday(value) {
  if (!value || typeof value !== 'string') return ''
  const trimmed = value.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : ''
}

export function heightCmFromInput(value, unit) {
  const raw = Number(value)
  if (!Number.isFinite(raw) || raw <= 0) return null
  const cm = unit === 'in' ? raw * 2.54 : raw
  if (cm < 120 || cm > 230) return null
  return Math.round(cm * 10) / 10
}

export function heightInputFromCm(cm, unit) {
  const n = Number(cm)
  if (!Number.isFinite(n) || n <= 0) return ''
  const value = unit === 'in' ? n / 2.54 : n
  return String(Math.round(value * 10) / 10)
}
