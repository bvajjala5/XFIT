import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  USER_DATA_COLLECTIONS,
  NESTED_COLLECTIONS,
  nestedCollectionsFor,
} from './userDataInventory.js'

const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function sourceFiles(dir = srcRoot, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(full, out)
    else if (/\.(js|jsx)$/.test(entry.name) && !entry.name.endsWith('.test.mjs')) out.push(full)
  }
  return out
}

function collect(pattern) {
  const found = new Set()
  for (const file of sourceFiles()) {
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(pattern)) found.add(match.slice(1).join('/'))
  }
  return found
}

// `collection(db, 'users', uid, 'workouts')` and `doc(db, 'users', uid, ...)`
const USER_SUBCOLLECTION = /'users'\s*,\s*[^,\n]+?\s*,\s*'([A-Za-z0-9_]+)'/g
// `collection(db, 'users', uid, 'foodLogs', dateId, 'entries')`
const NESTED_SUBCOLLECTION =
  /'users'\s*,\s*[^,\n]+?\s*,\s*'([A-Za-z0-9_]+)'\s*,\s*[^,\n]+?\s*,\s*'([A-Za-z0-9_]+)'/g

test('user data inventory is a clean list of collection names', () => {
  assert.ok(USER_DATA_COLLECTIONS.length > 0)
  assert.equal(new Set(USER_DATA_COLLECTIONS).size, USER_DATA_COLLECTIONS.length, 'duplicate collection name')
  for (const name of USER_DATA_COLLECTIONS) {
    assert.match(name, /^[A-Za-z][A-Za-z0-9]*$/, `unexpected collection name: ${name}`)
  }
})

test('every user subcollection used in the app is exported and deleted', () => {
  const used = collect(USER_SUBCOLLECTION)
  const missing = [...used].filter((name) => !USER_DATA_COLLECTIONS.includes(name))
  assert.deepEqual(missing, [], 'add these to USER_DATA_COLLECTIONS so export and deletion stay complete')
})

test('every nested subcollection is walked by export and deletion', () => {
  const nested = collect(NESTED_SUBCOLLECTION)
  for (const pair of nested) {
    const [parent, child] = pair.split('/')
    assert.ok(USER_DATA_COLLECTIONS.includes(parent), `${parent} must be in USER_DATA_COLLECTIONS`)
    assert.ok(
      nestedCollectionsFor(parent).includes(child),
      `${parent}/${child} must be listed in NESTED_COLLECTIONS`,
    )
  }
})

test('nested collection parents are part of the main inventory', () => {
  for (const parent of Object.keys(NESTED_COLLECTIONS)) {
    assert.ok(USER_DATA_COLLECTIONS.includes(parent), `${parent} is missing from USER_DATA_COLLECTIONS`)
  }
})

test('unknown collections have no nested children', () => {
  assert.deepEqual(nestedCollectionsFor('workouts'), [])
  assert.deepEqual(nestedCollectionsFor('unknown'), [])
})
