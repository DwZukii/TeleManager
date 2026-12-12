import { useSyncExternalStore } from 'react'
import { isIOS } from './useWaBusiness'

// Installing the app, so it opens full screen from its own icon. Chrome and
// Edge offer this with an event that comes once, early, so main.jsx loads this
// file before the app itself. iPhones have no such event: there the person adds
// it by hand from Safari's Share menu.

const CHANGE = 'telemanager:install'
const announce = () => window.dispatchEvent(new Event(CHANGE))
let offer = null

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault() // no browser banner over the bottom tabs; Settings has the button
  offer = event
  announce()
})
window.addEventListener('appinstalled', () => {
  offer = null
  announce()
})

/** True when the app was opened from its own icon, not in a browser tab. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

function installWay() {
  if (isInstalled()) return null
  if (offer) return 'button'
  return isIOS() ? 'iphone' : null
}

/** Shows the browser's own "Install app?" question. */
export async function install() {
  const event = offer
  if (!event) return
  offer = null // good for one use; the browser sends another if they say no
  await event.prompt()
  announce()
}

function subscribe(callback) {
  window.addEventListener(CHANGE, callback)
  return () => window.removeEventListener(CHANGE, callback)
}

/**
 * useInstallWay — how this device can install the app: 'button' (call
 * `install`), 'iphone' (by hand, from Safari), or null when it is installed
 * already or the browser can't.
 */
export function useInstallWay() {
  return useSyncExternalStore(subscribe, installWay)
}
