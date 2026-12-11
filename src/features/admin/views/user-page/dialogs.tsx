import { Button } from '#/components/ui/button'
import { Field, Textarea } from '#/components/ui/controls'
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogSize,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { useMessages } from '#/i18n/context'
import { fmt } from '#/i18n/format'
import { adminMessages } from '#/i18n/messages/admin'
import { appMessages } from '#/i18n/messages/app'
import type { SectionProps } from './account-section'
import { UserDialog } from '#/features/admin/domain/admin'

/** Potwierdzenia: blokada, wyłączenie 2FA (z powodem) i usunięcie (z adresem konta). */
export function UserDialogs(props: SectionProps) {
  const { viewModel } = props

  const messages = useMessages({ dictionary: adminMessages })
  const app = useMessages({ dictionary: appMessages })
  const user = viewModel.user
  if (!user) {
    return null
  }

  const name = user.displayName
  const close = (open: boolean) => !open && viewModel.closeDialog()

  const blocksDelete =
    viewModel.deleting ||
    viewModel.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()

  return (
    <>
      <ConfirmDialog
        open={viewModel.dialog === UserDialog.Block}
        onOpenChange={close}
        title={fmt({
          template: messages.confirmBlock.title,
          variables: { name },
        })}
        description={messages.confirmBlock.text}
        confirmLabel={messages.user.account.block}
        cancelLabel={app.actions.cancel}
        destructive
        busy={viewModel.blocking}
        onConfirm={viewModel.block}
      />

      <Dialog
        open={viewModel.dialog === UserDialog.TwoFactor}
        onOpenChange={close}
      >
        <DialogContent
          size={DialogSize.Sm}
          title={fmt({
            template: messages.user.security.disable2faTitle,
            variables: { name },
          })}
          description={messages.user.security.disable2faText}
          closeLabel={app.actions.close}
          footer={
            <>
              <Button variant="outline" onClick={viewModel.closeDialog}>
                {app.actions.cancel}
              </Button>
              <Button
                type="submit"
                form="disable-2fa-form"
                variant="destructive"
                disabled={viewModel.disabling}
                aria-busy={viewModel.disabling}
              >
                {messages.user.security.disable2fa}
              </Button>
            </>
          }
        >
          <form
            id="disable-2fa-form"
            noValidate
            onSubmit={viewModel.submitTwoFactor}
          >
            <Field
              label={messages.user.security.reason}
              hint={messages.user.security.reasonHint}
              error={viewModel.reasonError}
            >
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  rows={3}
                  maxLength={300}
                  value={viewModel.reason}
                  onChange={(event) => viewModel.setReason(event.target.value)}
                />
              )}
            </Field>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={viewModel.dialog === UserDialog.Delete}
        onOpenChange={close}
      >
        <DialogContent
          size={DialogSize.Sm}
          title={fmt({
            template: messages.user.danger.confirmTitle,
            variables: { name },
          })}
          description={messages.user.danger.confirmText}
          closeLabel={app.actions.close}
          footer={
            <>
              <Button variant="outline" onClick={viewModel.closeDialog}>
                {app.actions.cancel}
              </Button>
              <Button
                type="submit"
                form="delete-user-form"
                variant="destructive"
                disabled={blocksDelete}
                aria-busy={viewModel.deleting}
              >
                {messages.user.danger.button}
              </Button>
            </>
          }
        >
          <form
            id="delete-user-form"
            noValidate
            onSubmit={viewModel.submitDelete}
          >
            <Field
              label={messages.user.danger.confirmLabel}
              hint={user.email}
              error={viewModel.confirmError}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="email"
                  autoComplete="off"
                  value={viewModel.confirmEmail}
                  onChange={(event) =>
                    viewModel.setConfirmEmail(event.target.value)
                  }
                />
              )}
            </Field>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
