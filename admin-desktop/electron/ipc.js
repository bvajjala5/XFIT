import { ipcMain } from 'electron'
import {
  getConfig,
  getOverview,
  getAnalytics,
  listUsers,
  getUser,
  setRole,
  setSuspended,
  giftUttarPro,
} from './data.js'
import { isTrustedSender } from './security.js'

function ok(data) {
  return { ok: true, data }
}

function fail(error) {
  return { ok: false, error: error?.message || String(error) }
}

/**
 * Every renderer request goes through here. Requests from any frame that is
 * not the trusted top-level admin page are rejected, and handlers never throw
 * across the IPC boundary: they return `{ ok, data }` or `{ ok, error }` so the
 * UI can show a friendly message instead of a serialized stack trace.
 */
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedSender(event)) {
      console.warn(`[ipc] blocked ${channel} from untrusted frame`)
      return fail('Request blocked.')
    }
    try {
      return ok(await fn(...args))
    } catch (error) {
      console.error(`[ipc] ${channel} failed:`, error)
      return fail(error)
    }
  })
}

export function registerIpc() {
  handle('admin:config', () => getConfig())
  handle('admin:overview', () => getOverview())
  handle('admin:analytics', () => getAnalytics())
  handle('admin:listUsers', (params) => listUsers(params || {}))
  handle('admin:getUser', (uid) => getUser(uid))
  handle('admin:setRole', (uid, role) => setRole({ uid, role }))
  handle('admin:setSuspended', (uid, suspended) => setSuspended({ uid, suspended }))
  handle('admin:giftUttarPro', (uid, amount, note) => giftUttarPro({ uid, amount, note }))
}
