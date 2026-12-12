import { supabase } from '../supabase'

/**
 * fetchLastActive — when each agent last worked one of their own numbers (a
 * call, a message, a status, a note or a document), as a Map of email to time.
 * An admin gets every agent; managers and general managers get their own.
 *
 * Don't use leads.updated_at for this: handing out numbers or marking an
 * agent's notes as read changes it too.
 *
 * It only orders a list and fills one column, so if it can't be loaded the rest
 * of the dashboard still shows.
 */
export async function fetchLastActive() {
  const { data, error } = await supabase
    .from('agent_activity')
    .select('email, last_active_at')
    .order('last_active_at', { ascending: false })
  if (error) {
    console.error('Could not load when agents were last active:', error)
    return new Map()
  }
  return new Map((data ?? []).map((row) => [row.email, row.last_active_at]))
}
