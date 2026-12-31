import assert from 'node:assert/strict'
import test from 'node:test'
import { avatarImageUrl } from './avatarUrl.js'

test('upgrades small Google profile photos', () => {
  const url = 'https://lh3.googleusercontent.com/a/ABC=s96-c'
  assert.equal(avatarImageUrl(url), 'https://lh3.googleusercontent.com/a/ABC=s400-c')
})

test('respects a custom size and preserves extra Google modifiers', () => {
  const url = 'https://lh3.googleusercontent.com/a/ABC=s96-c-rj-mo'
  assert.equal(avatarImageUrl(url, 320), 'https://lh3.googleusercontent.com/a/ABC=s320-c-rj-mo')
})

test('leaves non-Google and empty URLs unchanged', () => {
  const url = 'https://example.com/avatar.jpg'
  assert.equal(avatarImageUrl(url), url)
  assert.equal(avatarImageUrl(''), '')
  assert.equal(avatarImageUrl(null), '')
})

import { profileBackfillPatch, profileInitial, profilePhotoUrl } from './avatarUrl.js'

test('profile photo falls back from stored photo to the Google photo', () => {
  const google = { photoURL: 'https://lh3.googleusercontent.com/a/ABC=s96-c' }
  assert.equal(
    profilePhotoUrl({ profile_picture: 'https://cdn.example.com/me.jpg' }, google),
    'https://cdn.example.com/me.jpg',
  )
  assert.equal(
    profilePhotoUrl({}, google),
    'https://lh3.googleusercontent.com/a/ABC=s400-c',
  )
  assert.equal(profilePhotoUrl({ profile_picture: '  ' }, null), '')
  assert.equal(profilePhotoUrl(null, null), '')
})

test('initial comes from the profile name, then the auth name', () => {
  assert.equal(profileInitial({ full_name: 'bhanu v' }, { displayName: 'Other' }), 'B')
  assert.equal(profileInitial({}, { displayName: 'zoe' }), 'Z')
  assert.equal(profileInitial({}, null), 'U')
  assert.equal(profileInitial({ full_name: '   ' }, null), 'U')
})

test('backfill fills only missing fields', () => {
  const google = { photoURL: 'https://lh3.googleusercontent.com/a/ABC=s96-c', displayName: 'Bhanu' }
  // Name exists, photo does not: the photo is backfilled (the reported bug).
  assert.deepEqual(profileBackfillPatch({ full_name: 'Bhanu' }, google), {
    profile_picture: google.photoURL,
  })
  // A custom photo is never overwritten, even though Google has one.
  assert.equal(
    profileBackfillPatch({ full_name: 'Bhanu', profile_picture: 'https://cdn.example.com/custom.jpg' }, google),
    null,
  )
  assert.deepEqual(profileBackfillPatch({}, google), {
    profile_picture: google.photoURL,
    full_name: 'Bhanu',
  })
  // Nothing to copy from the auth profile.
  assert.equal(profileBackfillPatch({}, {}), null)
  assert.equal(profileBackfillPatch(null, null), null)
})
