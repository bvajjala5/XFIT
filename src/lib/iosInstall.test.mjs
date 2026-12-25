import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getIOSInstallContext,
  isIOSDevice,
  isInAppBrowser,
} from './iosInstall.js'

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1'
const IPHONE_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'

test('iPhone, iPad and iPod user agents are recognised', () => {
  assert.equal(isIOSDevice({ userAgent: IPHONE_SAFARI }), true)
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)' }), true)
  assert.equal(isIOSDevice({ userAgent: ANDROID }), false)
})

test('iPadOS desktop-mode user agent is recognised only with touch', () => {
  assert.equal(isIOSDevice({ userAgent: IPAD_DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 5 }), true)
  assert.equal(isIOSDevice({ userAgent: IPAD_DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 0 }), false)
})

test('Safari, other iPhone browsers, in-app browsers and standalone installs are separated', () => {
  const safari = getIOSInstallContext({ userAgent: IPHONE_SAFARI, platform: 'iPhone' })
  assert.deepEqual(safari, { isIOS: true, standalone: false, inAppBrowser: false, isSafari: true })

  const chrome = getIOSInstallContext({ userAgent: IPHONE_CHROME, platform: 'iPhone' })
  assert.equal(chrome.isIOS, true)
  assert.equal(chrome.isSafari, false)
  assert.equal(chrome.inAppBrowser, false)

  const instagram = getIOSInstallContext({ userAgent: IPHONE_INSTAGRAM, platform: 'iPhone' })
  assert.equal(instagram.inAppBrowser, true)
  assert.equal(instagram.isSafari, false)
  assert.equal(isInAppBrowser(IPHONE_INSTAGRAM), true)
  assert.equal(isInAppBrowser('Mozilla/5.0 ... TikTok 35.0'), true)
  assert.equal(isInAppBrowser(IPHONE_SAFARI), false)

  const standalone = getIOSInstallContext({ userAgent: IPHONE_SAFARI, standalone: true })
  assert.equal(standalone.standalone, true)

  const mediaStandalone = getIOSInstallContext({
    userAgent: IPHONE_SAFARI,
    matchMedia: (query) => ({ matches: query === '(display-mode: standalone)' }),
  })
  assert.equal(mediaStandalone.standalone, true)
})

test('non-iOS devices get the neutral context', () => {
  assert.deepEqual(getIOSInstallContext({ userAgent: ANDROID, maxTouchPoints: 5 }), {
    isIOS: false,
    standalone: false,
    inAppBrowser: false,
    isSafari: false,
  })
})
