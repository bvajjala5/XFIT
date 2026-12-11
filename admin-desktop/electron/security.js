import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.join(__dirname, '..', 'dist')
const devServerUrl = process.env.VITE_DEV_SERVER_URL || ''

function devOrigin() {
  if (!devServerUrl) return null
  try {
    return new URL(devServerUrl).origin
  } catch {
    return null
  }
}

export const appEntryUrl = pathToFileURL(path.join(distDir, 'index.html')).href

/**
 * True only for the packaged app's own files or the Vite dev server origin.
 * Everything else — remote pages, file:// paths outside dist, malformed URLs —
 * is untrusted and must not receive IPC access or replace the app window.
 */
export function isTrustedUrl(value) {
  if (typeof value !== 'string' || !value) return false

  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }

  const dev = devOrigin()
  if (dev && url.origin === dev) return true
  if (url.protocol !== 'file:') return false

  let filePath
  try {
    filePath = fileURLToPath(url)
  } catch {
    return false
  }

  const relative = path.relative(distDir, filePath)
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

/**
 * IPC is accepted only from the top-level frame of a trusted page. A nested
 * frame, a webview, or a navigated window gets no access to admin data.
 */
export function isTrustedSender(event) {
  const frame = event?.senderFrame
  if (!frame || frame.parent !== null) return false
  return isTrustedUrl(frame.url)
}
