import { tourBlocked, feedbackBlocked } from './overlayStacking.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function maxZ(file) {
  const text = fs.readFileSync(path.join(repoRoot, file), 'utf8')
  const values = [...text.matchAll(/z-\[(\d+)\]/g)].map((match) => Number(match[1]))
  assert.ok(values.length > 0, `no z-[n] value found in ${file}`)
  return Math.max(...values)
}

// The Profile page renders inside a full-screen z-[80] sheet. A portal that
// stacks below it is invisible but still locks the page, which looks like a
// freeze and hides confirmation dialogs. Keep portaled UI above the sheet.
test('confirmation dialogs and dropdowns stack above the profile sheet', () => {
  const sheet = maxZ('src/components/layout/ProfileSheet.jsx')
  const dialog = maxZ('src/components/ui/alert-dialog.jsx')
  const select = maxZ('src/components/ui/select.jsx')

  assert.ok(
    dialog > sheet,
    `alert-dialog (z-${dialog}) must stack above ProfileSheet (z-${sheet})`,
  )
  assert.ok(
    select > sheet,
    `select (z-${select}) must stack above ProfileSheet (z-${sheet})`,
  )
})

test('tour can use its host sheet, pauses for other overlays and resumes after closure', () => {
  const sheet = {
    dataset: {}, closest: () => null, querySelector: sel => sel === '#anchor',
    getBoundingClientRect: () => ({ width: 100, height: 100 }),
  }
  const alert = { ...sheet, dataset: {}, querySelector: () => null }
  const dialogs = [sheet]
  const doc = {
    body: { dataset: {} }, querySelectorAll: () => dialogs,
    defaultView: { getComputedStyle: () => ({ display: 'block' }) },
  }
  doc.querySelector = () => null
  assert.equal(feedbackBlocked(doc), true)
  sheet.dataset.state = 'closed'
  assert.equal(feedbackBlocked(doc), false)
  doc.querySelector = () => sheet
  assert.equal(feedbackBlocked(doc), true)
  sheet.dataset.state = 'open'
  assert.equal(tourBlocked(doc, '#anchor'), false)
  assert.equal(tourBlocked(doc, '#next'), true)
  assert.equal(tourBlocked(doc, '#next', sheet), false)
  dialogs.push(alert)
  assert.equal(tourBlocked(doc, '#anchor'), true)
  assert.equal(tourBlocked(doc, '#next', sheet), true)
  alert.dataset.state = 'closed'
  assert.equal(tourBlocked(doc, '#anchor'), false)
  doc.body.dataset.checkinOpen = 'true'
  assert.equal(tourBlocked(doc, '#anchor'), true)
})
