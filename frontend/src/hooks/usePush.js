import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { supabase } from '../supabase'
import { useLanguage } from '../i18n/useT'
import { isInstalled } from './useInstall'
import { isIOS } from './useWaBusiness'

// Notifications on this phone or computer, turned on in Settings.
//
// The browser gives the device an address (a "subscription"). It is saved to
// the person's account (push_devices), supabase/functions/notify sends to it,
// and public/sw.js shows what arrives, whether the app is open or not.
//
// A device has one address, so it gets one person's notifications: whoever
// turned them on here last. Signing out stops them, and the same person signing
// in again starts them again. Anyone else has to turn them on themselves.

const OWNER_KEY = 'telemanager_push_owner'
const CHANGE = 'telemanager:push'
const SIGN_OUT_WAIT_MS = 2000
const announce = () => window.dispatchEvent(new Event(CHANGE))
let memoryOwner = null // private browsing: lasts for this visit

function readOwner() {
  try {
    return localStorage.getItem(OWNER_KEY) ?? memoryOwner
  } catch {
    return memoryOwner
  }
}

function writeOwner(email) {
  memoryOwner = email
  try {
    if (email) localStorage.setItem(OWNER_KEY, email)
    else localStorage.removeItem(OWNER_KEY)
  } catch {
    // kept in memory only
  }
}

/**
 * What this browser can do: 'ok', 'install' (an iPhone that needs the app on
 * its Home Screen first), 'update' (an iPhone older than iOS 16.4) or 'none'.
 */
function pushSupport() {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok'
  if (!isIOS()) return 'none'
  return isInstalled() ? 'update' : 'install'
}

const register = () => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)

async function getSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

async function callNotify(body) {
  const { data, error } = await supabase.functions.invoke('notify', { body })
  if (error) throw error
  return data
}

/** Gets this device a new address. Needs the permission to be given already. */
async function subscribe() {
  const registration = await register()
  // One from before may be someone else's, or tied to a key no longer in use.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const { publicKey } = await callNotify({ action: 'key' })
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
}

async function save(subscription, lang) {
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase.rpc('save_push_device', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_lang: lang })
  if (error) throw error
}

/** Stops them on this device and takes it off the account. */
async function forget() {
  const subscription = await getSubscription()
  if (!subscription) return
  // Either one is enough to stop them, so one failing (no signal) is fine.
  await Promise.allSettled([supabase.rpc('remove_push_device', { p_endpoint: subscription.endpoint }), subscription.unsubscribe()])
}

/**
 * Asks for permission, then signs this device up. Answers the permission
 * ('granted', 'denied', or 'default' when they closed the question) and throws
 * if signing up failed. Call it straight from a tap, or iPhones refuse to ask.
 */
export async function turnOnPush(email, lang) {
  const permission = await Notification.requestPermission()
  try {
    if (permission === 'granted') {
      const subscription = await subscribe()
      try {
        await save(subscription, lang)
      } catch (error) {
        await subscription.unsubscribe()
        throw error
      }
      writeOwner(email)
    }
  } finally {
    announce()
  }
  return permission
}

export async function turnOffPush() {
  writeOwner(null)
  await forget()
  announce()
}

/** For signing out: stops them until the same person signs in here again. */
export async function pausePush() {
  if (pushSupport() !== 'ok') return
  // Signing out must work with no signal too, so don't wait long.
  await Promise.race([forget().catch(() => {}), new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS))])
}

/** Sends a test to this device. Answers whether it was sent. */
export async function sendTestPush() {
  const subscription = await getSubscription()
  if (!subscription) return false
  const { sent } = await callNotify({ action: 'test', endpoint: subscription.endpoint })
  return sent > 0
}

/** Tells an agent or manager they were handed numbers. Never holds up the hand-out. */
export function notifyNumbers(to, count) {
  callNotify({ action: 'numbers', to, count }).catch((error) => console.warn('Notification not sent:', error.message))
}

// On opening the app and on signing in: keep the saved address and language up
// to date, or drop an address left behind by someone else.
async function sync(email, lang) {
  if (pushSupport() !== 'ok') return
  await register()
  const subscription = await getSubscription()
  if (readOwner() !== email) {
    await subscription?.unsubscribe()
  } else if (Notification.permission === 'granted') {
    await save(subscription ?? (await subscribe()), lang)
  }
  announce()
}

/**
 * usePushSync — once, at the top of the app. Keeps this device signed up for
 * whoever is signed in, and goes to the page a tapped notification points at.
 */
export function usePushSync(email) {
  const { lang } = useLanguage()
  const navigate = useNavigate()

  useEffect(() => {
    if (email) sync(email, lang).catch((error) => console.warn('Notifications not refreshed:', error.message))
  }, [email, lang])

  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return undefined
    const open = ({ data }) => data?.type === 'open' && navigate(data.path)
    worker.addEventListener('message', open)
    return () => worker.removeEventListener('message', open)
  }, [navigate])
}

async function readStatus(email) {
  const support = pushSupport()
  if (support !== 'ok') return support
  if (Notification.permission === 'denied') return 'blocked'
  const on = Notification.permission === 'granted' && readOwner() === email && (await getSubscription())
  return on ? 'on' : 'off'
}

/**
 * usePushStatus — where this device stands for this person: 'checking', 'on',
 * 'off', 'blocked' (refused in the browser or phone settings), or why it can't:
 * 'install', 'update', 'none' (see pushSupport).
 */
export function usePushStatus(email) {
  const [status, setStatus] = useState('checking')
  useEffect(() => {
    let current = true
    const look = () =>
      readStatus(email)
        .catch(() => 'none')
        .then((next) => current && setStatus(next))
    look()
    window.addEventListener(CHANGE, look)
    // Back from the phone's settings, where they may have allowed or blocked it.
    document.addEventListener('visibilitychange', look)
    return () => {
      current = false
      window.removeEventListener(CHANGE, look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [email])
  return status
}
