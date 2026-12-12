import { useId, useState } from 'react'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card, PageHeader, SegmentedControl } from '../../ui'
import { useLanguage, useT } from '../../i18n/useT'
import { isAndroid, isIOS, setWaBusiness, useWaBusiness } from '../../hooks/useWaBusiness'
import { useMyScript, useSaveScript, useStandardScript } from '../../hooks/useMyScript'
import { TEXT_SIZES, setTextSize, useTextSize } from '../../hooks/useTextSize'
import { THEMES, setTheme, useTheme } from '../../hooks/useTheme'
import ProfileDialog from '../../shell/ProfileDialog'
import PasswordDialog from '../../shell/PasswordDialog'
import FeedbackDialog from '../../shell/FeedbackDialog'
import ScriptDialog from '../staff/ScriptDialog'

/** One group of settings: a heading, then its card or cards. */
export function SettingsSection({ title, description, children }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="px-1">
        <h2 id={id} className="text-sm font-medium text-fg-muted">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-sm text-fg-subtle">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Row({ title, body, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-4 py-4 last:border-0 sm:px-5">
      <div className="min-w-0 flex-1 basis-40">
        <h3 className="text-sm font-medium text-fg">{title}</h3>
        {body && <p className="mt-0.5 text-sm text-fg-muted">{body}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  )
}

/**
 * SettingsPage — everything about the signed-in person's own account, for
 * every role, in groups: Account, Messages (everyone with a customers page),
 * Display, Help, then Sign out. `children` adds a role's own sections before
 * Sign out (the admin's clean-up jobs). `onStartTour` adds "Show me around"
 * to Help, for a role that has a tour (agents).
 */
export default function SettingsPage({ userEmail, userRole, onLogout, canReport = true, onStartTour, children }) {
  const t = useT()
  const { lang, setLang } = useLanguage()
  const textSize = useTextSize()
  const theme = useTheme()
  const [dialog, setDialog] = useState(null)
  const close = (open) => !open && setDialog(null)
  const action = 'max-sm:h-11'

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t('settings.title')} description={t('user.signedInAs', { email: userEmail })} />

      <SettingsSection title={t('settings.account')}>
        <Card as="div">
          <Row title={t('user.profile')} body={t('settings.profileBody')}>
            <Button variant="secondary" className={action} onClick={() => setDialog('profile')}>
              {t('common.edit')}
            </Button>
          </Row>
          <Row title={t('user.password')} body={t('settings.passwordBody')}>
            <Button variant="secondary" className={action} onClick={() => setDialog('password')}>
              {t('settings.change')}
            </Button>
          </Row>
        </Card>
      </SettingsSection>

      {/* General managers have no customers page, so nothing to send. */}
      {userRole !== 'general_manager' && <MessageSettings userEmail={userEmail} userRole={userRole} action={action} />}

      <SettingsSection title={t('settings.display')}>
        <Card as="div">
          <Row title={t('common.language')} body={t('settings.languageBody')}>
            <SegmentedControl
              label={t('common.language')}
              value={lang}
              onChange={setLang}
              options={[
                { value: 'en', label: t('lang.en') },
                { value: 'ms', label: t('lang.ms') },
              ]}
            />
          </Row>
          <Row title={t('settings.theme')} body={t('settings.themeBody')}>
            <SegmentedControl
              label={t('settings.theme')}
              value={theme}
              onChange={setTheme}
              options={THEMES.map((name) => ({ value: name, label: t(`theme.${name}`) }))}
            />
          </Row>
          <Row title={t('settings.textSize')} body={t('settings.textSizeBody')}>
            <SegmentedControl
              label={t('settings.textSize')}
              value={textSize}
              onChange={setTextSize}
              options={TEXT_SIZES.map((size) => ({ value: size, label: t(`textSize.${size}`) }))}
            />
          </Row>
        </Card>
      </SettingsSection>

      {(canReport || onStartTour) && (
        <SettingsSection title={t('settings.help')}>
          <Card as="div">
            {onStartTour && (
              <Row title={t('tour.replayTitle')} body={t('tour.replayBody')}>
                <Button variant="secondary" className={action} onClick={onStartTour}>
                  {t('tour.replay')}
                </Button>
              </Row>
            )}
            {canReport && (
              <Row title={t('user.report')} body={t('settings.reportBody')}>
                <Button variant="secondary" className={action} onClick={() => setDialog('feedback')}>
                  {t('settings.report')}
                </Button>
              </Row>
            )}
          </Card>
        </SettingsSection>
      )}

      {children}

      <Card as="div">
        <Row title={t('user.signOut')} body={t('settings.signOutBody')}>
          <Button variant="dangerOutline" icon={LogOut} className={action} onClick={onLogout}>
            {t('user.signOut')}
          </Button>
        </Row>
      </Card>

      <ProfileDialog open={dialog === 'profile'} onOpenChange={close} userEmail={userEmail} />
      <PasswordDialog open={dialog === 'password'} onOpenChange={close} userEmail={userEmail} />
      {canReport && <FeedbackDialog open={dialog === 'feedback'} onOpenChange={close} userEmail={userEmail} userRole={userRole} />}
    </div>
  )
}

/**
 * What this person's messages say and which app sends them: the birthday
 * greeting for anyone who can send one, plus an agent's lead scripts. The
 * texts are saved to their account; the WhatsApp choice stays on the device,
 * where the apps are.
 */
function MessageSettings({ userEmail, userRole, action }) {
  const t = useT()
  const business = useWaBusiness(userEmail)
  const scripts = {
    wa: useMyScript('wa', userEmail),
    sms: useMyScript('sms', userEmail),
    birthday: useMyScript('birthday', userEmail),
  }
  const [editing, setEditing] = useState(null)
  const saveScript = useSaveScript()

  // The standard greeting (the company's, or the app's) with {name} still in
  // it, so it can be edited.
  const standardGreeting = useStandardScript('birthday', userEmail)
  const editors = {
    birthday: { title: t('settings.birthday'), body: t('settings.birthdayBody'), hint: t('settings.birthdayHint'), placeholder: standardGreeting },
    // Only agents message leads.
    ...(userRole === 'agent' && {
      wa: { title: t('lead.scriptTitleWa'), body: t('settings.scriptBody'), placeholder: t('lead.scriptPlaceholder') },
      sms: { title: t('lead.scriptTitleSms'), body: t('settings.scriptBody'), placeholder: t('lead.scriptPlaceholder') },
    }),
  }

  async function save(kind, text) {
    // Saving the standard greeting unchanged keeps following the standard one.
    const value = kind === 'birthday' && text.trim() === standardGreeting ? '' : text.trim()
    try {
      await saveScript(userEmail, kind, value)
    } catch (error) {
      toast.error(t('lead.scriptFailed', { error: error.message }))
      throw error
    }
    setEditing(null)
    toast.success(kind === 'birthday' ? t('settings.birthdaySaved') : t('lead.scriptSaved'))
  }

  return (
    <SettingsSection title={t('settings.messages')} description={t('lead.scriptHint')}>
      <Card as="div">
        {/* Only an Android link can name the app. On an iPhone or a computer a
            switch would change nothing, so the row says how to send from
            WhatsApp Business there instead. */}
        {isAndroid() ? (
          <Row title={t('profile.waApp')} body={t('settings.waBody')}>
            <SegmentedControl
              label={t('profile.waApp')}
              value={business ? 'business' : 'personal'}
              onChange={(value) => setWaBusiness(userEmail, value === 'business')}
              options={[
                { value: 'personal', label: t('profile.waPersonal') },
                { value: 'business', label: t('profile.waBusiness') },
              ]}
            />
          </Row>
        ) : (
          <Row title={t('profile.waApp')} body={isIOS() ? t('settings.waIphone') : t('settings.waComputer')} />
        )}
        {Object.entries(editors).map(([kind, editor]) => (
          <Row key={kind} title={editor.title} body={editor.body}>
            <Button variant="secondary" className={action} onClick={() => setEditing(kind)}>
              {t('common.edit')}
            </Button>
          </Row>
        ))}
      </Card>

      <ScriptDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing ? editors[editing].title : ''}
        hint={editing ? editors[editing].hint : undefined}
        placeholder={editing ? editors[editing].placeholder : undefined}
        value={editing ? scripts[editing] || (editing === 'birthday' ? standardGreeting : '') : ''}
        onSave={(text) => save(editing, text)}
      />
    </SettingsSection>
  )
}
