import { collection, getDocs, limit, query, where } from 'firebase/firestore/lite';
import { db } from './firestore';
import { postSocial } from './socialAward';
import { localTzOffsetMinutes } from './tzOffset';

// Friend groups and consistency challenges (1.6.0). Group creation, joining,
// membership changes and challenge progress all run in the Worker so the
// Firestore rules can keep these collections server-written. Everything the
// client reads is limited to groups/challenges it belongs to.

export const GROUP_MAX_MEMBERS = 20;

export const CHALLENGE_TYPE_OPTIONS = [
  { value: 'workouts', label: 'Workouts', unit: 'workouts', hint: 'Completed sessions (10+ seconds)' },
  { value: 'active_days', label: 'Active days', unit: 'days', hint: 'A workout or 5,000+ synced steps' },
  { value: 'steps', label: 'Steps', unit: 'steps', hint: 'Health-synced steps only' },
];

export function challengeUnit(type) {
  return CHALLENGE_TYPE_OPTIONS.find((option) => option.value === type)?.unit || 'points';
}

export function challengeLabel(type) {
  return CHALLENGE_TYPE_OPTIONS.find((option) => option.value === type)?.label || 'Challenge';
}

export function createGroupViaWorker(name) {
  return postSocial('group-create', { name });
}

export function joinGroupViaWorker(code) {
  return postSocial('group-join', { code });
}

export function leaveGroupViaWorker(groupId) {
  return postSocial('group-leave', { groupId });
}

export function removeGroupMemberViaWorker(groupId, memberUid) {
  return postSocial('group-remove-member', { groupId, memberUid });
}

export function deleteGroupViaWorker(groupId) {
  return postSocial('group-delete', { groupId });
}

export function createChallengeViaWorker({ groupId, type, target, durationDays, title }) {
  return postSocial('challenge-create', { groupId, type, target, durationDays, title });
}

export function syncChallengeViaWorker(challengeId) {
  return postSocial('challenge-sync', { challengeId, tzOffsetMinutes: localTzOffsetMinutes() });
}

export function deleteChallengeViaWorker(challengeId) {
  return postSocial('challenge-delete', { challengeId });
}

export async function fetchMyGroup(uid) {
  if (!uid) return null;
  const snap = await getDocs(query(
    collection(db, 'groups'),
    where('memberUids', 'array-contains', uid),
    limit(1),
  ));
  if (snap.empty) return null;
  const entry = snap.docs[0];
  return { id: entry.id, ...entry.data() };
}

export async function fetchGroupChallenges(groupId, uid) {
  if (!groupId || !uid) return [];
  const snap = await getDocs(query(
    collection(db, 'challenges'),
    // The rules require a provable membership filter. Keeping this the only
    // field filter avoids a composite index; groupId is matched below.
    where('memberUids', 'array-contains', uid),
    limit(100),
  ));
  return snap.docs
    .map((entry) => ({ id: entry.id, ...entry.data() }))
    .filter((entry) => entry.groupId === groupId)
    .sort((a, b) => String(b.endsOn || '').localeCompare(String(a.endsOn || '')))
    .slice(0, 30);
}
