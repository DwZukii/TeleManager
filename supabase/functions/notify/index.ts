// notify: sends notifications to people's phones and computers.
//
// Request (POST, JSON), by `action`:
//
//   key      the public key a browser needs to sign a device up
//   test     { endpoint }   one message to the caller's own device
//   numbers  { to, count }  "you have new numbers", sent by whoever handed them
//                           out: an admin to any agent or manager, a manager to
//                           an agent on their own team
//   flush    sends what the database has queued (push_queue) and empties it.
//            The daily job calls this; see
//            docs/database/2026-12-12-push-notifications.sql
//
// Deploy it with JWT checking off (--no-verify-jwt): the daily job has no login.
// The function checks the caller itself, and everything but flush needs a staff
// member. flush is open because all anyone can do with it is send, once, the
// messages the database had already lined up.
//
// Answers { ok: true, ... } or { error, code }, where code is one of
// unauthorized, forbidden, bad_count, bad_action, method, server.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { createVapidKeys, sendPush, type Device, type VapidKeys } from './webpush.ts'
import { morningMessage, numbersMessage, testMessage, type Lang, type Message, type Role } from './messages.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const AT_ONCE = 50 // messages sent side by side
const PEOPLE = 100 // emails looked up per query, which keeps the address short
const STALE_HOURS = 6 // a morning message is no use in the evening

type SavedDevice = Device & { email: string; lang: Lang }

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

let keys: VapidKeys | null = null

/** Our key pair: made the first time anyone asks, then kept in push_keys. */
async function ourKeys(admin: SupabaseClient): Promise<VapidKeys> {
  if (keys) return keys
  const read = async () => {
    const { data, error } = await admin.from('push_keys').select('public_key, private_key').maybeSingle()
    if (error) throw error
    return data ? { publicKey: data.public_key, privateKey: data.private_key } : null
  }
  keys = await read()
  if (!keys) {
    const made = await createVapidKeys()
    // If two people ask at the same moment, the first one saved is used for both.
    const { error } = await admin
      .from('push_keys')
      .upsert({ id: true, public_key: made.publicKey, private_key: made.privateKey }, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw error
    keys = await read()
  }
  if (!keys) throw new Error('The notification keys could not be saved.')
  return keys
}

async function devicesOf(admin: SupabaseClient, emails: string[]): Promise<SavedDevice[]> {
  const found: SavedDevice[] = []
  for (let i = 0; i < emails.length; i += PEOPLE) {
    const { data, error } = await admin
      .from('push_devices')
      .select('endpoint, p256dh, auth, email, lang')
      .in('email', emails.slice(i, i + PEOPLE))
    if (error) throw error
    found.push(...((data ?? []) as SavedDevice[]))
  }
  return found
}

/** Sends every message, forgets devices that are gone, and counts the accepted ones. */
async function deliver(admin: SupabaseClient, jobs: { device: SavedDevice; message: Message }[]): Promise<number> {
  if (jobs.length === 0) return 0
  const pair = await ourKeys(admin)
  // Where a push service can look us up if something goes wrong.
  const subject = Deno.env.get('SUPABASE_URL') ?? ''
  let sent = 0
  for (let i = 0; i < jobs.length; i += AT_ONCE) {
    await Promise.all(
      jobs.slice(i, i + AT_ONCE).map(async ({ device, message }) => {
        const { title, body, path, tag, ttl } = message
        try {
          const status = await sendPush(device, JSON.stringify({ title, body, path, tag }), { keys: pair, subject, ttl, topic: tag })
          if (status >= 200 && status < 300) sent += 1
          else if (status === 404 || status === 410) await admin.from('push_devices').delete().eq('endpoint', device.endpoint)
          else console.warn(`Refused with ${status} by ${new URL(device.endpoint).host}`)
        } catch (err) {
          // One phone's trouble must not stop the rest.
          console.warn(`Not sent through ${new URL(device.endpoint).host}:`, err instanceof Error ? err.message : err)
        }
      })
    )
  }
  return sent
}

async function flush(admin: SupabaseClient): Promise<number> {
  // Taken off the queue before sending, so nothing can go out twice.
  const { data, error } = await admin.from('push_queue').delete().gt('id', 0).select('email, data, created_at')
  if (error) throw error
  const oldest = Date.now() - STALE_HOURS * 60 * 60 * 1000
  const due = new Map((data ?? []).filter((row) => Date.parse(row.created_at) > oldest).map((row) => [row.email, row.data]))
  const devices = await devicesOf(admin, [...due.keys()])
  return deliver(
    admin,
    devices.map((device) => {
      const { role, ...counts } = due.get(device.email)
      return { device, message: morningMessage(device.lang, counts, role) }
    })
  )
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.', code: 'method' })

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const body = await req.json().catch(() => ({}))

    if (body.action === 'flush') return reply(200, { ok: true, sent: await flush(admin) })

    // Everything else: who is asking?
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: login } = token ? await admin.auth.getUser(token) : { data: { user: null } }
    if (!login.user?.email) return reply(401, { error: 'Not signed in.', code: 'unauthorized' })
    const { data: caller } = await admin.from('profiles').select('email, role').eq('email', login.user.email).maybeSingle()
    if (!caller?.role) return reply(403, { error: 'Not allowed for this account.', code: 'forbidden' })

    if (body.action === 'key') return reply(200, { ok: true, publicKey: (await ourKeys(admin)).publicKey })

    if (body.action === 'test') {
      const mine = await devicesOf(admin, [caller.email])
      const here = mine.filter((device) => device.endpoint === body.endpoint)
      return reply(200, { ok: true, sent: await deliver(admin, here.map((device) => ({ device, message: testMessage(device.lang) }))) })
    }

    if (body.action === 'numbers') {
      const count = Math.floor(Number(body.count))
      if (!(count > 0 && count <= 1_000_000)) return reply(400, { error: 'How many numbers?', code: 'bad_count' })
      const { data: person } = await admin
        .from('profiles')
        .select('email, role, manager_email')
        .eq('email', String(body.to ?? ''))
        .maybeSingle()
      const allowed =
        caller.role === 'super_admin'
          ? person?.role === 'agent' || person?.role === 'manager'
          : caller.role === 'manager' && person?.role === 'agent' && person.manager_email === caller.email
      if (!person || !allowed) return reply(403, { error: 'Not allowed for this account.', code: 'forbidden' })

      const devices = await devicesOf(admin, [person.email])
      const sent = await deliver(admin, devices.map((device) => ({ device, message: numbersMessage(device.lang, count, person.role as Role) })))
      return reply(200, { ok: true, sent })
    }

    return reply(400, { error: 'No such action.', code: 'bad_action' })
  } catch (err) {
    console.error(err)
    return reply(500, { error: err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err), code: 'server' })
  }
})
