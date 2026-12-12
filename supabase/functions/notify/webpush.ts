// Web push: encrypts a message for one device (RFC 8291) and signs the request
// to that browser's push service (RFC 8292). Only the device can read it;
// Google, Apple, Mozilla and Microsoft just pass it on.
//
// It uses nothing but the built-in Web Crypto, because the usual npm package
// leans on Node's crypto, which the Edge runtime only partly has.
// webpush.test.mjs checks it against the example in RFC 8291.

export type Device = { endpoint: string; p256dh: string; auth: string }

// Ours, made once and kept in push_keys. Browsers tie a device's address to the
// public key, so a new pair would cut off every device already signed up.
export type VapidKeys = { publicKey: string; privateKey: JsonWebKey }

export type PushOptions = {
  keys: VapidKeys
  subject: string // an https: or mailto: address the push services can look up
  ttl: number // seconds to keep trying a phone that is off
  topic?: string // a newer message with the same topic replaces one still waiting
}

const text = new TextEncoder()
const P256 = { name: 'ECDH', namedCurve: 'P-256' }
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' }
const RECORD_SIZE = 4096

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

export async function createVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair
  return {
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, secret: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** `salt` and `pair` are only passed by the test; every real message gets new ones. */
export async function encrypt(
  device: Device,
  message: string,
  salt: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(16)),
  pair?: CryptoKeyPair
): Promise<Uint8Array<ArrayBuffer>> {
  const ours = pair ?? ((await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair)
  const ourPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ours.publicKey))
  const devicePublic = fromBase64Url(device.p256dh)
  const deviceKey = await crypto.subtle.importKey('raw', devicePublic, P256, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, ours.privateKey, 256))

  const secret = await hkdf(fromBase64Url(device.auth), shared, join(text.encode('WebPush: info\0'), devicePublic, ourPublic), 32)
  const contentKey = await hkdf(salt, secret, text.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, secret, text.encode('Content-Encoding: nonce\0'), 12)

  // One record: the message, then 2 to say it is the last one.
  const record = join(text.encode(message), Uint8Array.of(2))
  if (record.length + 16 > RECORD_SIZE) throw new Error('The message is too long for a notification.')
  const key = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, record))

  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, RECORD_SIZE)
  return join(salt, size, Uint8Array.of(ourPublic.length), ourPublic, sealed)
}

/** Proves to the push service that the message comes from us. */
export async function vapidHeader(endpoint: string, keys: VapidKeys, subject: string): Promise<string> {
  const part = (value: unknown) => toBase64Url(text.encode(JSON.stringify(value)))
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, // a day at most is allowed
    sub: subject,
  }
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGN, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(unsigned))
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`
}

/**
 * Hands one message to the device's push service and answers the HTTP status:
 * 2xx accepted, 404 or 410 the device is gone for good.
 */
export async function sendPush(device: Device, message: string, options: PushOptions): Promise<number> {
  const response = await fetch(device.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(device.endpoint, options.keys, options.subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(options.ttl),
      Urgency: 'high', // otherwise a sleeping Android phone may hold it back
      ...(options.topic && { Topic: options.topic }),
    },
    body: await encrypt(device, message),
    signal: AbortSignal.timeout(10_000),
  })
  await response.body?.cancel()
  return response.status
}
