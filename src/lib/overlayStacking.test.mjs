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
