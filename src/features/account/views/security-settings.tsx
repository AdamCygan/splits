import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Copy,
  Download,
  KeyRound,
  LifeBuoy,
  LogOut,
  Monitor,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Badge, Field, BadgeTone } from '#/components/ui/controls'
import { ConfirmDialog, Dialog, DialogContent } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { site } from '#/config/site'
import type { SecurityStatus } from '#/features/account/data/dto'
import type { User } from '#/features/auth/data/dto'
import { useFormat, useI18n, useMessages } from '#/i18n/context'
import { fmt, formatDate } from '#/i18n/format'
import { appMessages } from '#/i18n/messages/app'
import { settingsMessages } from '#/i18n/messages/settings'
import { describeDevice } from '#/lib/user-agent'
import { meQuery, securityQuery } from '../data/client/queries'
import { mutationFieldError } from '#/shared/data/mutations'
import {
  useDevices,
  useTwoFactorActions,
  useTwoFactorSetup,
} from '../controllers/use-security'
import { IdentityFields, PasswordCard } from './index'
import {
  DemoNotice,
  QueryView,
  SectionHeader,
  SettingsCard,
} from '#/features/settings/views/ui'

/** Otwarte potwierdzenie: wyłączenie 2FA albo nowe kody zapasowe. */
export enum SecurityConfirm {
  Disable = 'disable',
  Codes = 'codes',
}

/**
 * Ustawienia → Bezpieczeństwo (jeszcze bez trasy): hasło,
 * logowanie dwuetapowe (TOTP + kody zapasowe), zalogowane urządzenia, Google i pomoc.
 */
export function SecuritySettings() {
  const messages = useMessages({ dictionary: settingsMessages })
  const me = useQuery(meQuery).data

  const demoView = me?.isDemo ? (
    <DemoNotice />
  ) : (
    <QueryView query={securityQuery} skeletonRows={4}>
      {(security) => {
        const securityCards = me ? (
          <>
            <PasswordCard hasPassword={security.hasPassword} />
            <TwoFactorCard security={security} />
            <DevicesCard />
            <GoogleCard user={me} security={security} />
            <HelpCard user={me} />
          </>
        ) : null

        return securityCards
      }}
    </QueryView>
  )

  return (
    <div className="space-y-6">
      <SectionHeader
        title={messages.sections.security.title}
        lead={messages.sections.security.text}
      />
      {demoView}
    </div>
  )
}

interface TwoFactorCardProps {
  security: SecurityStatus
}

function TwoFactorCard(props: TwoFactorCardProps) {
  const { security } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const app = useMessages({ dictionary: appMessages })
  const format = useFormat()
  const [setup, setSetup] = useState(false)
  const [codes, setCodes] = useState<Array<string> | null>(null)
  const [confirm, setConfirm] = useState<
    SecurityConfirm.Disable | SecurityConfirm.Codes | null
  >(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')

  const reset = () => {
    setConfirm(null)
    setPassword('')
    setCode('')
  }

  const { disable, regenerate } = useTwoFactorActions({
    onDone: reset,
    onNewCodes: setCodes,
  })
  const isDisableConfirm = confirm === SecurityConfirm.Disable

  const pending = isDisableConfirm ? disable : regenerate

  const twoFactorView = security.twoFactor ? (
    <div className="flex flex-wrap items-center gap-3">
      <Badge tone={BadgeTone.Success}>
        <ShieldCheck aria-hidden className="size-3.5" />
        {messages.on}
      </Badge>
      <span className="text-sm text-ink-soft">
        {format.plural(messages.codesLeft, security.recoveryCodesLeft)}
      </span>
      <span className="flex flex-wrap gap-2 sm:ml-auto">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConfirm(SecurityConfirm.Codes)}
        >
          <KeyRound aria-hidden className="size-4" />
          {messages.newCodes}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setConfirm(SecurityConfirm.Disable)}
        >
          {messages.turnOff}
        </Button>
      </span>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-3">
      <Badge tone={BadgeTone.Muted}>{messages.off}</Badge>
      <Button onClick={() => setSetup(true)}>
        <ShieldCheck aria-hidden className="size-4" />
        {messages.turnOn}
      </Button>
    </div>
  )
  const confirmDialogTitle = isDisableConfirm
    ? messages.disableTitle
    : messages.newCodesTitle
  const confirmDialogDescription = isDisableConfirm
    ? messages.disableText
    : messages.newCodesText
  const confirmDialogConfirmLabel = isDisableConfirm
    ? messages.turnOff
    : messages.makeCodes

  const isConfirmBlocked = pending.isPending || code.trim().length < 6
  const isDisableConfirmAndHasPassword =
    confirm === SecurityConfirm.Disable && security.hasPassword

  return (
    <SettingsCard title={messages.twoFactorTitle} lead={messages.twoFactorLead}>
      {twoFactorView}

      {setup && (
        <SetupDialog
          security={security}
          onClose={() => setSetup(false)}
          onEnabled={(list) => {
            setSetup(false)
            setCodes(list)
          }}
        />
      )}
      {codes && <CodesDialog codes={codes} onClose={() => setCodes(null)} />}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(next) => !next && reset()}
        title={confirmDialogTitle}
        description={confirmDialogDescription}
        confirmLabel={confirmDialogConfirmLabel}
        cancelLabel={app.actions.cancel}
        destructive={confirm === SecurityConfirm.Disable}
        busy={isConfirmBlocked}
        onConfirm={() => pending.mutate({ password, code })}
      >
        <div className="mt-4 space-y-4">
          <IdentityFields
            needsPassword={isDisableConfirmAndHasPassword}
            needsCode={security.twoFactor}
            password={password}
            code={code}
            onPassword={setPassword}
            onCode={setCode}
            passwordError={mutationFieldError({
              error: pending.error,
              field: 'password',
            })}
            codeError={mutationFieldError({
              error: pending.error,
              field: 'code',
            })}
          />
        </div>
      </ConfirmDialog>
    </SettingsCard>
  )
}

interface SetupDialogProps {
  security: SecurityStatus
  onClose: () => void
  onEnabled: (codes: Array<string>) => void
}

/** Włączanie 2FA: QR i klucz, potem kod z aplikacji (+ hasło); po sukcesie kody zapasowe. */
function SetupDialog(props: SetupDialogProps) {
  const { security, onClose, onEnabled } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const app = useMessages({ dictionary: appMessages })
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const { secret, qrCode, enable } = useTwoFactorSetup({
    hasPassword: security.hasPassword,
    onEnabled,
  })

  const isEnableBlocked = !secret || enable.isPending || code.trim().length < 6

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={messages.setupTitle}
        description={messages.setupScan}
        closeLabel={app.actions.close}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {app.actions.cancel}
            </Button>
            <Button type="submit" form="totp-setup" disabled={isEnableBlocked}>
              {messages.setupConfirm}
            </Button>
          </>
        }
      >
        <form
          id="totp-setup"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            enable.mutate({ code, password })
          }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-start gap-5">
            <div className="size-[200px] shrink-0 overflow-hidden rounded-lg border border-line bg-white p-1">
              {qrCode && (
                <img
                  src={qrCode}
                  alt={messages.setupScan}
                  className="size-full"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-sm text-ink-soft">{messages.setupManual}</p>
              <p className="mt-1 font-mono text-sm break-all select-all">
                {secret?.secret.replace(/(.{4})/g, '$1 ').trim()}
              </p>
            </div>
          </div>
          <Field
            label={messages.setupCode}
            error={mutationFieldError({ error: enable.error, field: 'code' })}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                inputMode="numeric"
                autoComplete="one-time-code"
                className="max-w-48 font-mono tracking-widest"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            )}
          </Field>
          {security.hasPassword && (
            <Field
              label={messages.password}
              error={mutationFieldError({
                error: enable.error,
                field: 'password',
              })}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </Field>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface CodesDialogProps {
  codes: Array<string>
  onClose: () => void
}

function CodesDialog(props: CodesDialogProps) {
  const { codes, onClose } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const app = useMessages({ dictionary: appMessages })
  const text = codes.join('\n')

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={messages.codesTitle}
        description={messages.codesLead}
        closeLabel={app.actions.close}
        footer={<Button onClick={onClose}>{messages.codesDone}</Button>}
      >
        <ul className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-muted/50 p-4 font-mono text-[0.9375rem]">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void navigator.clipboard
                .writeText(text)
                .then(() => toast.success(messages.codesCopied))
            }
          >
            <Copy aria-hidden className="size-4" />
            {messages.copyCodes}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([text], { type: 'text/plain' }),
              )
              const element = document.createElement('a')

              element.href = url
              element.download = 'timeblame-backup-codes.txt'
              element.click()
              URL.revokeObjectURL(url)
            }}
          >
            <Download aria-hidden className="size-4" />
            {messages.downloadCodes}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface WhenProps {
  isoDate: string
}

function DevicesCard() {
  const messages = useMessages({ dictionary: settingsMessages }).security
  const { locale } = useI18n()
  const { sessions, revoke, others } = useDevices()

  const when = (props: WhenProps) => {
    const { isoDate } = props

    return formatDate({
      locale,
      date: new Date(isoDate),
      options: {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      },
    })
  }

  const hasManySessions = sessions.length > 1

  return (
    <SettingsCard title={messages.devicesTitle} lead={messages.devicesLead}>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {sessions.map((session) => {
          const device = describeDevice({ userAgent: session.userAgent })
          const name = device
            ? fmt({ template: messages.deviceOn, variables: { ...device } })
            : messages.unknownDevice

          return (
            <li
              key={session.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <Monitor aria-hidden className="size-5 shrink-0 text-ink-soft" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {name}
                  {session.current && (
                    <Badge tone={BadgeTone.Info}>{messages.thisDevice}</Badge>
                  )}
                </span>
                <span className="block text-sm text-ink-soft">
                  {fmt({
                    template: messages.lastActive,
                    variables: {
                      date: when({ isoDate: session.lastActiveAt }),
                    },
                  })}
                  {session.ip && <>, {session.ip}</>}
                  {', '}
                  {fmt({
                    template: messages.since,
                    variables: { date: when({ isoDate: session.startedAt }) },
                  })}
                </span>
              </span>
              {!session.current && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={revoke.isPending}
                  aria-label={fmt({
                    template: messages.signOutNamed,
                    variables: { name },
                  })}
                  onClick={() => revoke.mutate(session.id)}
                >
                  <LogOut aria-hidden className="size-4" />
                  {messages.signOut}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {hasManySessions && (
        <Button
          className="mt-4"
          variant="outline"
          disabled={others.isPending}
          onClick={() => others.mutate(undefined)}
        >
          {messages.signOutOthers}
        </Button>
      )}
    </SettingsCard>
  )
}

interface GoogleCardProps {
  user: User
  security: SecurityStatus
}

function GoogleCard(props: GoogleCardProps) {
  const { user, security } = props

  const messages = useMessages({ dictionary: settingsMessages }).security

  const googleTemplate = security.google
    ? messages.googleOn
    : messages.googleOff

  return (
    <SettingsCard title={messages.googleTitle}>
      <p className="text-[0.9375rem]">
        {fmt({
          template: googleTemplate,
          variables: {
            email: user.email,
          },
        })}
      </p>
    </SettingsCard>
  )
}

interface HelpCardProps {
  user: User
}

function HelpCard(props: HelpCardProps) {
  const { user } = props

  const messages = useMessages({ dictionary: settingsMessages }).security
  const subject = encodeURIComponent(`Timeblame: ${user.id}`)

  return (
    <SettingsCard title={messages.helpTitle}>
      <p className="text-[0.9375rem]">
        {fmt({ template: messages.helpText, variables: { id: user.id } })}
      </p>
      <a
        href={`mailto:${site.supportEmail}?subject=${subject}`}
        className="mt-3 inline-flex items-center gap-2 font-medium underline underline-offset-4"
      >
        <LifeBuoy aria-hidden className="size-4" />
        {messages.helpButton}
      </a>
    </SettingsCard>
  )
}
