// Run with Node 22.18 or later, from the repo's top folder:
//   node --test supabase/functions/notify/webpush.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createVapidKeys, encrypt, fromBase64Url, toBase64Url, vapidHeader } from './webpush.ts'

test('encrypts the example in RFC 8291, section 5, byte for byte', async () => {
  const device = {
    endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }
  const ourPublic = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
  const raw = fromBase64Url(ourPublic)
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    x: toBase64Url(raw.slice(1, 33)),
    y: toBase64Url(raw.slice(33)),
  }
  const curve = { name: 'ECDH', namedCurve: 'P-256' }
  const pair = {
    privateKey: await crypto.subtle.importKey('jwk', jwk, curve, true, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', raw, curve, true, []),
  }
  const sealed = await encrypt(device, 'When I grow up, I want to be a watermelon', fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'), pair)
  assert.equal(
    toBase64Url(sealed),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
  )
})

test('signs a request the push service can check', async () => {
  const keys = await createVapidKeys()
  const header = await vapidHeader('https://web.push.apple.com/abc', keys, 'https://example.com')
  const [, token, publicKey] = header.match(/^vapid t=(\S+), k=(\S+)$/)
  assert.equal(publicKey, keys.publicKey)
  const [head, claims, signature] = token.split('.')
  const { aud, exp, sub } = JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/')))
  assert.equal(aud, 'https://web.push.apple.com')
  assert.equal(sub, 'https://example.com')
  assert.ok(exp * 1000 > Date.now() && exp * 1000 < Date.now() + 24 * 60 * 60 * 1000)
  const key = await crypto.subtle.importKey('raw', fromBase64Url(publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`))
  assert.ok(valid)
})
