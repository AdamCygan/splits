import type { Dictionary } from '../context'
import { ErrorReason } from '#/shared/domain/error-reason'

/** Tekst dla każdego powodu błędu. */
export type ErrorMessages = Record<ErrorReason, string>

/** Komunikaty dla szczegółowych kodów błędów (ErrorReason, ApiFailure.reason). */
const english: ErrorMessages = {
  [ErrorReason.NetworkUnreachable]:
    'Can’t reach the server. Check your connection and try again.',
  [ErrorReason.AuthInvalidCredentials]:
    'That username or password isn’t right.',
  [ErrorReason.AuthUsernameTaken]: 'This username is already taken.',
  [ErrorReason.AuthEmailTaken]: 'An account with this email already exists.',
  [ErrorReason.AuthNoSession]: 'Your session has ended. Log in again.',
  [ErrorReason.AuthWrongPassword]: 'Your current password isn’t right.',
  [ErrorReason.AuthTooManyAttempts]:
    'Too many attempts. Wait a few minutes and try again.',
  [ErrorReason.AuthResetInvalid]:
    'This reset link has expired or was already used. Ask for a new one.',
  [ErrorReason.AuthInvalidCode]:
    'That code isn’t right. Use the current code from your app or a backup code.',
  [ErrorReason.AuthMfaExpired]: 'This sign-in took too long. Log in again.',
  [ErrorReason.AuthEmailLinkInvalid]:
    'This link has expired or was already used. Ask for a new one in Settings.',
  [ErrorReason.AuthEmailSame]: 'That’s already your email address.',
  [ErrorReason.AuthEmailUnverified]:
    'Confirm your email address first. We’ve sent you a link.',
  [ErrorReason.AuthAlreadyVerified]: 'Your email address is already confirmed.',
  [ErrorReason.AuthInvalidDeleteCode]:
    'That code isn’t right or has expired. Send a new one and try again.',
  [ErrorReason.AdminTwoFactorRequired]:
    'The admin panel needs two-step login. Turn it on for your account first.',
  [ErrorReason.AdminConfirmEmail]:
    'Type the account’s email address exactly to confirm.',
  [ErrorReason.AuthGoogleUnavailable]:
    'Signing in with Google isn’t available right now.',
  [ErrorReason.AuthGoogleFailed]:
    'We couldn’t sign you in with Google. Try again.',
  [ErrorReason.AuthAccountDisabled]:
    'This account has been blocked. Contact support if you think it’s a mistake.',
  [ErrorReason.AuthForbidden]: 'You don’t have access to this page.',
  [ErrorReason.DemoRestricted]:
    'This isn’t available in the demo. Create a free account to use it.',
  [ErrorReason.DemoUnavailable]:
    'The demo is busy right now. Try again in a few minutes or create a free account.',
  [ErrorReason.AdminSelf]: 'You can’t do this to your own account.',
  [ErrorReason.AdminOwner]:
    'This is an owner account (ADMIN_EMAILS). It can’t be blocked, deleted or lose admin rights.',
  [ErrorReason.AdminLastAdmin]:
    'This is the last administrator. Add another one first.',
  [ErrorReason.BillingUnavailable]:
    'Payments aren’t switched on yet. Try again later.',
  [ErrorReason.BillingAlreadySubscribed]:
    'You already have this plan. Manage it in Settings → Plan.',
  [ErrorReason.BillingFailed]:
    'We couldn’t reach the payment provider. Try again in a moment.',
  [ErrorReason.NameTaken]: 'You already have one with this name.',
  [ErrorReason.KeyTaken]: 'Another project already uses this key.',
  [ErrorReason.HotkeyTaken]: 'Another template already uses this shortcut.',
  [ErrorReason.PlanLimitCustomTypes]:
    'The Free plan uses the built-in work types. Upgrade to Pro to add your own.',
  [ErrorReason.PlanLimitHistory]:
    'On the Free plan you can add entries from the last 3 days. Upgrade to Pro to log older work.',
  [ErrorReason.PlanLimitProjects]:
    'The Free plan includes one project. Archive it or upgrade to Pro for more.',
  [ErrorReason.PlanLimitWorkspaces]:
    'The Free plan includes one workspace. Upgrade to Pro to keep separate workspaces for each job or client.',
  [ErrorReason.WorkspaceLast]:
    'You need at least one workspace. Create another one before deleting this one.',
  [ErrorReason.PlanLimitTemplates]:
    'The Free plan includes two quick templates. Delete one or upgrade to Pro for more.',
  [ErrorReason.PlanLimitStatuses]:
    'The Free plan uses the four default statuses. Upgrade to Pro to add your own.',
  [ErrorReason.PlanProFeature]: 'This is a Pro feature. Upgrade to turn it on.',
  [ErrorReason.BreakRunning]: 'A break is already running. End it first.',
  [ErrorReason.WorkSessionRunning]:
    'Your workday is already running. End it before you start or change it.',
  [ErrorReason.StatusDefaultArchive]:
    'The default status can’t be archived. Make another status the default first.',
  [ErrorReason.StatusSystemArchive]:
    'Built-in statuses can be renamed but not archived.',
  [ErrorReason.StatusLastInCategory]:
    'Keep at least one active status in each group.',
  [ErrorReason.TypeSystemArchive]:
    'Built-in work types can be edited but not archived.',
  [ErrorReason.TypeUnknown]: 'Choose an existing work type.',
  [ErrorReason.SprintOverlap]: 'These dates overlap another sprint.',
  [ErrorReason.SprintDates]: 'The end date can’t be before the start date.',
  [ErrorReason.ScaleInvalid]: 'Check the highlighted rows in the scale.',
  [ErrorReason.SprintCadenceDelete]:
    'Sprints from your schedule can’t be deleted. Edit it, or change the schedule instead.',
  [ErrorReason.ValidationInvalid]: 'Check the highlighted fields.',
  [ErrorReason.ValidationTooLarge]: 'This is too much data to send at once.',
  [ErrorReason.FeedbackScreenshotType]: 'Attach a PNG or JPEG screenshot.',
  [ErrorReason.FeedbackScreenshotSize]:
    'The screenshot is too big. Keep it under 1 MB.',
  [ErrorReason.FeedbackScreenshotDimensions]:
    'The image is too large. Use a screenshot up to 8000 px on each side.',
  [ErrorReason.FeedbackScreenshotLimit]: 'You can attach up to 3 screenshots.',
  [ErrorReason.FeedbackScreenshotLate]:
    'Screenshots can be added only right after sending a report.',
  [ErrorReason.NotFound]: 'This item no longer exists. Refresh the page.',
  [ErrorReason.ServerUnexpected]:
    'Something went wrong on our side. Try again.',
  [ErrorReason.ResponseInvalid]:
    'The server sent an unexpected response. Refresh the page and try again.',
}

const polish: ErrorMessages = {
  [ErrorReason.NetworkUnreachable]:
    'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  [ErrorReason.AuthInvalidCredentials]: 'Nieprawidłowy login lub hasło.',
  [ErrorReason.AuthUsernameTaken]: 'Ten login jest już zajęty.',
  [ErrorReason.AuthEmailTaken]: 'Konto z tym adresem e-mail już istnieje.',
  [ErrorReason.AuthNoSession]: 'Sesja wygasła. Zaloguj się ponownie.',
  [ErrorReason.AuthWrongPassword]: 'Obecne hasło jest nieprawidłowe.',
  [ErrorReason.AuthTooManyAttempts]:
    'Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.',
  [ErrorReason.AuthResetInvalid]:
    'Ten link wygasł albo został już użyty. Poproś o nowy.',
  [ErrorReason.AuthInvalidCode]:
    'Ten kod jest nieprawidłowy. Wpisz aktualny kod z aplikacji albo kod zapasowy.',
  [ErrorReason.AuthMfaExpired]:
    'Logowanie trwało zbyt długo. Zaloguj się ponownie.',
  [ErrorReason.AuthEmailLinkInvalid]:
    'Ten link wygasł albo został już użyty. Poproś o nowy w Ustawieniach.',
  [ErrorReason.AuthEmailSame]: 'To już jest Twój adres e-mail.',
  [ErrorReason.AuthEmailUnverified]:
    'Najpierw potwierdź adres e-mail. Wysłaliśmy Ci link.',
  [ErrorReason.AuthAlreadyVerified]: 'Twój adres e-mail jest już potwierdzony.',
  [ErrorReason.AuthInvalidDeleteCode]:
    'Ten kod jest nieprawidłowy albo wygasł. Wyślij nowy i spróbuj ponownie.',
  [ErrorReason.AdminTwoFactorRequired]:
    'Panel admina wymaga logowania dwuetapowego. Najpierw włącz je na swoim koncie.',
  [ErrorReason.AdminConfirmEmail]:
    'Wpisz dokładnie adres e-mail tego konta, żeby potwierdzić.',
  [ErrorReason.AuthGoogleUnavailable]:
    'Logowanie przez Google jest teraz niedostępne.',
  [ErrorReason.AuthGoogleFailed]:
    'Nie udało się zalogować przez Google. Spróbuj ponownie.',
  [ErrorReason.AuthAccountDisabled]:
    'To konto zostało zablokowane. Jeśli to pomyłka, napisz do nas.',
  [ErrorReason.AuthForbidden]: 'Nie masz dostępu do tej strony.',
  [ErrorReason.DemoRestricted]:
    'To nie działa w wersji demo. Załóż darmowe konto, żeby z tego korzystać.',
  [ErrorReason.DemoUnavailable]:
    'Demo jest teraz zajęte. Spróbuj za kilka minut albo załóż darmowe konto.',
  [ErrorReason.AdminSelf]: 'Nie możesz zrobić tego na własnym koncie.',
  [ErrorReason.AdminOwner]:
    'To konto właściciela (ADMIN_EMAILS). Nie da się go zablokować, usunąć ani odebrać mu roli admina.',
  [ErrorReason.AdminLastAdmin]:
    'To ostatni administrator. Najpierw dodaj kolejnego.',
  [ErrorReason.BillingUnavailable]:
    'Płatności nie są jeszcze włączone. Spróbuj później.',
  [ErrorReason.BillingAlreadySubscribed]:
    'Masz już ten plan. Zarządzasz nim w Ustawienia → Plan.',
  [ErrorReason.BillingFailed]:
    'Nie udało się połączyć z operatorem płatności. Spróbuj za chwilę.',
  [ErrorReason.NameTaken]: 'Masz już element o tej nazwie.',
  [ErrorReason.KeyTaken]: 'Ten klucz ma już inny projekt.',
  [ErrorReason.HotkeyTaken]: 'Ten skrót ma już inny szablon.',
  [ErrorReason.PlanLimitCustomTypes]:
    'Plan Free korzysta z wbudowanych typów pracy. Przejdź na Pro, żeby dodać własne.',
  [ErrorReason.PlanLimitHistory]:
    'W planie Free dodasz wpisy z ostatnich 3 dni. Przejdź na Pro, żeby wpisać starszą pracę.',
  [ErrorReason.PlanLimitProjects]:
    'Plan Free obejmuje jeden projekt. Zarchiwizuj go albo przejdź na Pro, żeby mieć więcej.',
  [ErrorReason.PlanLimitWorkspaces]:
    'Plan Free obejmuje jedną przestrzeń. Przejdź na Pro, żeby mieć osobne przestrzenie dla każdej pracy albo klienta.',
  [ErrorReason.WorkspaceLast]:
    'Potrzebujesz co najmniej jednej przestrzeni. Najpierw utwórz inną, potem usuń tę.',
  [ErrorReason.PlanLimitTemplates]:
    'Plan Free obejmuje dwa szybkie szablony. Usuń jeden albo przejdź na Pro, żeby mieć więcej.',
  [ErrorReason.PlanLimitStatuses]:
    'Plan Free korzysta z czterech domyślnych statusów. Przejdź na Pro, żeby dodać własne.',
  [ErrorReason.PlanProFeature]:
    'To funkcja Pro. Przejdź na Pro, żeby ją włączyć.',
  [ErrorReason.BreakRunning]: 'Przerwa już trwa. Najpierw ją zakończ.',
  [ErrorReason.WorkSessionRunning]:
    'Czas pracy już trwa. Najpierw go zakończ, zanim zaczniesz nowy albo go zmienisz.',
  [ErrorReason.StatusDefaultArchive]:
    'Nie można zarchiwizować statusu domyślnego. Najpierw ustaw inny jako domyślny.',
  [ErrorReason.StatusSystemArchive]:
    'Wbudowane statusy można edytować, ale nie archiwizować.',
  [ErrorReason.StatusLastInCategory]:
    'Zostaw przynajmniej jeden aktywny status w każdej grupie.',
  [ErrorReason.TypeSystemArchive]:
    'Wbudowane typy pracy można edytować, ale nie archiwizować.',
  [ErrorReason.TypeUnknown]: 'Wybierz istniejący typ pracy.',
  [ErrorReason.SprintOverlap]: 'Te daty nachodzą na inny sprint.',
  [ErrorReason.SprintDates]:
    'Data końca nie może być wcześniejsza niż data startu.',
  [ErrorReason.ScaleInvalid]: 'Popraw zaznaczone wiersze skali.',
  [ErrorReason.SprintCadenceDelete]:
    'Sprintów z harmonogramu nie można usunąć. Edytuj sprint albo zmień harmonogram.',
  [ErrorReason.ValidationInvalid]: 'Popraw zaznaczone pola.',
  [ErrorReason.ValidationTooLarge]: 'Za dużo danych do wysłania naraz.',
  [ErrorReason.FeedbackScreenshotType]:
    'Dołącz zrzut ekranu w formacie PNG albo JPEG.',
  [ErrorReason.FeedbackScreenshotSize]:
    'Zrzut jest za duży. Zmieść się w 1 MB.',
  [ErrorReason.FeedbackScreenshotDimensions]:
    'Obraz jest za duży. Użyj zrzutu do 8000 px na bok.',
  [ErrorReason.FeedbackScreenshotLimit]: 'Możesz dołączyć najwyżej 3 zrzuty.',
  [ErrorReason.FeedbackScreenshotLate]:
    'Zrzuty można dodać tylko zaraz po wysłaniu zgłoszenia.',
  [ErrorReason.NotFound]: 'Ten element już nie istnieje. Odśwież stronę.',
  [ErrorReason.ServerUnexpected]:
    'Coś poszło nie tak po naszej stronie. Spróbuj ponownie.',
  [ErrorReason.ResponseInvalid]:
    'Serwer zwrócił nieoczekiwaną odpowiedź. Odśwież stronę i spróbuj ponownie.',
}

export const errorMessages: Dictionary<ErrorMessages> = {
  en: english,
  pl: polish,
}
