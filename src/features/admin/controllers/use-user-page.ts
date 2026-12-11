import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { adminApi } from '../data/client/api'
import type { AdminUserChange } from '#/features/admin/data/dto'
import { PlanCode } from '#/features/auth/data/dto'
import { useCurrentUser } from '#/features/auth/data/client/session'
import { mutationFieldError, useDataMutation } from '#/shared/data/mutations'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { adminMessages } from '#/i18n/messages/admin'
import { describeDevice } from '#/lib/user-agent'
import { pageCount } from '../domain/filters'
import {
  adminActionsQuery,
  adminInvoicesQuery,
  adminUserQuery,
} from '../data/client/queries'
import { Role, isAdmin, withRole } from '#/shared/domain/roles'
import type { UserDialog } from '#/features/admin/domain/admin'
import { PLAN_NAMES } from '#/features/billing/domain/plans'
import { adminKeys } from '#/features/admin/data/client/query-keys'

/** Okno potwierdzenia na stronie konta (jedno naraz). */
/** Najmniejsza długość powodu wyłączenia 2FA (jak na serwerze). */
const REASON_MIN = 10

export interface UserPageViewModelProps {
  id: string
}

/**
 * ViewModel strony konta w panelu admina: dane, bezpieczeństwo, urządzenia, płatności
 * i historia zmian, z akcjami obsługi klienta. Każda akcja odświeża konto i dziennik.
 */
export function useUserPageViewModel(props: UserPageViewModelProps) {
  const { id } = props

  const messages = useMessages({ dictionary: adminMessages })
  const navigate = useNavigate()
  const me = useCurrentUser()
  const user = useQuery(adminUserQuery({ id }))
  const [historyPage, setHistoryPage] = useState(1)
  const history = useQuery(
    adminActionsQuery({ filter: { targetId: id, page: historyPage } }),
  )
  const [showInvoices, setShowInvoices] = useState(false)
  const invoices = useQuery({
    ...adminInvoicesQuery({ id }),
    enabled: showInvoices,
  })
  const [plan, setPlan] = useState<PlanCode | null>(null)
  const [dialog, setDialog] = useState<UserDialog | null>(null)
  const [reason, setReason] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const data = user.data
  const name = data?.displayName ?? ''
  const refresh = [adminKeys.user(id), adminKeys.all]

  const closeDialog = () => {
    setDialog(null)
    setReason('')
    setConfirmEmail('')
    setSubmitted(false)
  }

  const update = useDataMutation({
    callback: (change: AdminUserChange) => adminApi.updateUser(id, change),
    options: {
      invalidate: refresh,
      success: (_unused, change) => {
        const roles = change.roles
        const hasRoles = roles !== undefined
        const grantsAdmin = hasRoles && isAdmin({ roles })

        const roleTemplate = grantsAdmin
          ? messages.toast.roleOn
          : messages.toast.roleOff
        const blockTemplate = change.disabled
          ? messages.toast.blocked
          : messages.toast.unblocked

        const successMessage = change.plan
          ? fmt({
              template: messages.toast.plan,
              variables: { plan: PLAN_NAMES[change.plan] },
            })
          : hasRoles
            ? fmt({
                template: roleTemplate,
                variables: {
                  name,
                },
              })
            : fmt({
                template: blockTemplate,
                variables: {
                  name,
                },
              })

        return successMessage
      },
      onSuccess: () => {
        setPlan(null)
        closeDialog()
      },
    },
  })
  const revokeAll = useDataMutation({
    callback: () => adminApi.revokeSessions(id),
    options: {
      invalidate: refresh,
      success: fmt({ template: messages.toast.revoked, variables: { name } }),
    },
  })
  const revokeOne = useDataMutation({
    callback: (props: SessionTarget) => {
      const { sessionId } = props

      return adminApi.revokeSession(id, sessionId)
    },
    options: {
      invalidate: refresh,
      success: (_unused, sessionTarget) =>
        fmt({
          template: messages.user.security.signedOut,
          variables: { device: sessionTarget.label },
        }),
    },
  })
  const resend = useDataMutation({
    callback: () => adminApi.resendVerification(id),
    options: {
      invalidate: refresh,
      success: fmt({
        template: messages.user.security.resent,
        variables: { email: data?.email ?? '' },
      }),
    },
  })
  const cancelPending = useDataMutation({
    callback: () => adminApi.cancelEmailChange(id),
    options: {
      invalidate: refresh,
      success: messages.user.security.pendingCanceled,
    },
  })
  const disable2fa = useDataMutation({
    callback: (value: string) => adminApi.disableTwoFactor(id, value),
    options: {
      invalidate: refresh,
      success: fmt({
        template: messages.user.security.disabled2fa,
        variables: { name },
      }),
      onSuccess: closeDialog,
    },
  })
  const remove = useDataMutation({
    callback: (value: string) => adminApi.deleteUser(id, value),
    options: {
      invalidate: [adminKeys.all],
      success: fmt({ template: messages.toast.deleted, variables: { name } }),
      onSuccess: () => void navigate({ to: '/app/admin' }),
    },
  })

  const self = data?.id === me?.id
  const reasonValid = reason.trim().length >= REASON_MIN
  const busy =
    update.isPending ||
    revokeAll.isPending ||
    revokeOne.isPending ||
    remove.isPending ||
    disable2fa.isPending

  const locked = self || Boolean(data?.isOwner)
  const planValue = plan ?? data?.plan ?? PlanCode.Free
  const planChanged = plan !== null && plan !== data?.plan
  const showsNoReasonValid = submitted && !reasonValid

  const reasonError = showsNoReasonValid
    ? messages.user.security.reasonError
    : null
  const confirmError = mutationFieldError({
    error: remove.error,
    field: 'confirmEmail',
  })
  const sessions = (data?.sessions ?? []).map((session) => {
    const device = describeDevice({ userAgent: session.userAgent })

    const label = device
      ? `${device.browser}, ${device.operatingSystem}`
      : messages.user.security.unknownDevice

    return {
      ...session,
      label,
    }
  })
  const invoicesValue = invoices.data ?? []
  const invoicesPending = showInvoices && invoices.isPending
  const historyValue = history.data?.items ?? []
  const historyPages = history.data
    ? pageCount({
        total: history.data.total,
        pageSize: history.data.pageSize,
      })
    : 1
  const savePlan = () => plan && update.mutate({ plan })
  const setRole = (admin: boolean) =>
    update.mutate({
      roles: withRole({
        roles: data?.roles ?? Role.Client,
        role: Role.Admin,
        enabled: admin,
      }),
    })
  const unblock = () => update.mutate({ disabled: false })
  const block = () => update.mutate({ disabled: true })
  const revokeAllValue = () => revokeAll.mutate(undefined)
  const revokeSession = (session: SessionTarget) => revokeOne.mutate(session)
  const resendValue = () => resend.mutate(undefined)
  const cancelPendingValue = () => cancelPending.mutate(undefined)
  const loadInvoices = () => setShowInvoices(true)

  const submitTwoFactor = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    setSubmitted(true)

    if (reasonValid) {
      disable2fa.mutate(reason.trim())
    }
  }

  const submitDelete = (formEvent: FormEvent) => {
    formEvent.preventDefault()
    remove.mutate(confirmEmail.trim())
  }

  return {
    user: data,
    pending: user.isPending,
    missing: user.isError,
    self,
    // Własne konto i konto właściciela: bez zmiany roli, blokady, 2FA i usuwania.
    locked,
    plan: planValue,
    planChanged,
    busy,
    dialog,
    reason,
    confirmEmail,
    reasonError,
    confirmError,
    blocking: update.isPending,
    deleting: remove.isPending,
    disabling: disable2fa.isPending,
    resending: resend.isPending,
    canceling: cancelPending.isPending,
    sessions,
    showInvoices,
    invoices: invoicesValue,
    invoicesPending,
    history: historyValue,
    historyPage,
    historyPages,
    // akcje
    setPlan,
    savePlan,
    setRole,
    unblock,
    block,
    revokeAll: revokeAllValue,
    revokeSession,
    resend: resendValue,
    cancelPending: cancelPendingValue,
    loadInvoices,
    setHistoryPage,
    openDialog: setDialog,
    closeDialog,
    setReason,
    setConfirmEmail,
    submitTwoFactor,
    submitDelete,
  }
}

export interface SessionTarget {
  sessionId: string
  label: string
}

export type UserPageViewModel = ReturnType<typeof useUserPageViewModel>
