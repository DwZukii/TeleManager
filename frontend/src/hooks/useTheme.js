import { useSyncExternalStore } from 'react'

// Light or dark for this device, chosen in Settings. Light unless someone
// picks dark: the phone's or computer's own setting is ignored on purpose.
// The dark colours are the `data-theme="dark"` block in index.css.
//
// index.html sets the saved theme before the first paint, with the same key,
// so a dark screen doesn't flash white while the app loads.

const KEY = 'telemanager_theme'
const CHANGE = 'telemanager:theme'
export const THEMES = ['light', 'dark']

export function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme) {
  const dark = theme === 'dark'
  if (dark) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
  // "only light" also tells the browser not to darken the page by itself.
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', dark ? 'dark' : 'only light')
  // The phone's status bar above the app matches its top bar.
  const surface = getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', surface)
  try {
    localStorage.setItem(KEY, dark ? 'dark' : 'light')
  } catch {
    // lasts until the page is reloaded
  }
  window.dispatchEvent(new Event(CHANGE))
}

function subscribe(callback) {
  window.addEventListener(CHANGE, callback)
  return () => window.removeEventListener(CHANGE, callback)
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme)
}
