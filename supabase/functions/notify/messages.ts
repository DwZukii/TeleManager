// What each notification says, in English and Bahasa Melayu. `lang` is the
// language the person uses the app in on that device.
//
// A notification shows on the lock screen, so never put a customer's name or
// number in one: counts only.

export type Lang = 'en' | 'ms'
export type Role = 'agent' | 'manager' | 'general_manager' | 'super_admin'

export type Message = {
  title: string
  body: string
  path: string // the page a tap opens
  tag?: string // replaces an earlier notification with the same tag
  ttl: number // seconds worth trying for, if the phone is off
}

const HOUR = 60 * 60
const number = (n: number) => n.toLocaleString('en-MY')

/** Numbers were handed to an agent, or moved into a manager's pool. */
export function numbersMessage(lang: Lang, count: number, role: Role): Message {
  const toCall = role === 'agent'
  const n = number(count)
  const one = count === 1
  const body =
    lang === 'ms'
      ? toCall
        ? `${n} nombor baharu untuk anda hubungi.`
        : `${n} nombor baharu dalam kumpulan anda, sedia untuk diagih.`
      : toCall
        ? `${n} new ${one ? 'number' : 'numbers'} for you to call.`
        : `${n} new ${one ? 'number' : 'numbers'} in your pool, ready to assign.`
  return { title: lang === 'ms' ? 'Nombor baharu' : 'New numbers', body, path: '/leads', ttl: 24 * HOUR }
}

/** Once each morning: the reminders due and customer birthdays that day. */
export function morningMessage(lang: Lang, counts: { reminders: number; birthdays: number }, role: Role): Message {
  const { reminders, birthdays } = counts
  const parts =
    lang === 'ms'
      ? [reminders > 0 && `${number(reminders)} peringatan`, birthdays > 0 && `${number(birthdays)} hari jadi pelanggan`]
      : [
          reminders > 0 && `${number(reminders)} ${reminders === 1 ? 'reminder' : 'reminders'} due`,
          birthdays > 0 && `${number(birthdays)} customer ${birthdays === 1 ? 'birthday' : 'birthdays'}`,
        ]
  return {
    title: lang === 'ms' ? 'Untuk hari ini' : 'For today',
    body: `${parts.filter(Boolean).join(lang === 'ms' ? ' dan ' : ' and ')}.`,
    // Only agents have an Alerts page; everyone else sees these on Customers.
    path: role === 'agent' ? '/alerts' : '/customers',
    tag: 'morning',
    ttl: 10 * HOUR,
  }
}

export function testMessage(lang: Lang): Message {
  return {
    title: lang === 'ms' ? 'Pemberitahuan dihidupkan' : 'Notifications are on',
    body: lang === 'ms' ? 'Beginilah rupanya pada peranti ini.' : 'This is how they look on this device.',
    path: '/settings',
    tag: 'test',
    ttl: 5 * 60,
  }
}
