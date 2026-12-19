/**
 * Schemat bazy (PostgreSQL 16+). Każdy rekord domenowy ma user_id, a dane pracy także
 * workspace_id: przestrzeń (np. pracodawca) oddziela projekty, sprinty, ustawienia i wpisy.
 * Migracje SQL generuje drizzle-kit (`pnpm db:generate`) do katalogu drizzle/.
 * Reguły (długości, formaty) są też w src/domain/* i walidacji API.
 */
import { sql } from 'drizzle-orm'
import type { SprintTimeGoal } from '#/features/sprints/data/dto'
import type { TemplateSchedule } from '#/features/templates/data/dto'
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { StatusCategory } from '#/features/task-statuses/data/dto'
import {
  WorkKind,
  FieldRequirement,
} from '#/features/task-types/domain/work-types'
import { TimeInputMode } from '#/features/settings/data/dto'
import { PlanCode } from '#/features/auth/data/dto'
import { BillingInterval } from '#/features/billing/domain/plans'
import type { ApplyPreference } from '#/shared/domain/apply'
import { SubscriptionStatus } from '#/features/billing/domain/stripe-statuses'
import { enumValues } from './enum-values'
import { ExternalLoginProvider } from '#/features/auth/domain/external-login'
import { Locale } from '#/i18n/config'
import { DayOffKind } from '#/features/days-off/data/dto'
import { AdminActionKind } from '#/features/admin/domain/admin'
import {
  FeedbackKind,
  FeedbackStatus,
} from '#/features/feedback/domain/feedback'
import { WorkSessionKind } from '#/features/work-time/data/dto'

interface ByteaColumn {
  data: Buffer
  driverData: Buffer
}

const id = () => uuid('id').primaryKey().defaultRandom()
const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })
/** Przestrzeń (np. pracodawca albo klient): dane w niej są oddzielone od innych przestrzeni konta. */
const workspaceId = () =>
  uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' })
/** Ten sam element w kilku przestrzeniach (kopia albo zmiana „we wszystkich”) ma ten sam sync_id. */
const syncId = () => uuid('sync_id').notNull().defaultRandom()
const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

interface PointsProps {
  name: string
}

/** SP i podobne wartości: numeric(4,1) zwracany jako liczba (0.5, 13). */
const points = (props: PointsProps) => {
  const { name } = props

  return numeric(name, { precision: 4, scale: 1, mode: 'number' })
}

export const planCode = pgEnum('plan_code', PlanCode)
/** Do czego służy jednorazowy token z e-maila. */
export enum AuthTokenPurpose {
  EmailVerification = 'email_verification',
  PasswordReset = 'password_reset',
  EmailChange = 'email_change',
  AccountDeletion = 'account_deletion',
}

export const authTokenPurpose = pgEnum('auth_token_purpose', AuthTokenPurpose)
export const taskKind = pgEnum('task_kind', WorkKind)
export const fieldRequirement = pgEnum('field_requirement', FieldRequirement)
export const timeInputMode = pgEnum('time_input_mode', TimeInputMode)
export const statusCategory = pgEnum('status_category', StatusCategory)

// ---------------------------------------------------------------------------
// Użytkownicy i logowanie
// ---------------------------------------------------------------------------

export const users = pgTable(
  'users',
  {
    id: id(),
    username: text('username').notNull(),
    email: text('email').notNull(),
    /** scrypt; null = konto tylko z Google. */
    passwordHash: text('password_hash'),
    /** Role jako flagi bitowe (src/shared/domain/roles.ts): 1 klient, 2 manager, 4 administrator. */
    roles: integer('roles').notNull().default(1),
    plan: planCode('plan').notNull().default(PlanCode.Free),
    displayName: text('display_name').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    failedLoginCount: smallint('failed_login_count').notNull().default(0),
    lockoutUntil: timestamp('lockout_until', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    /** Sekret TOTP (2FA), zaszyfrowany AES-GCM kluczem z JWT_SECRET; null = 2FA wyłączone. */
    totpSecret: text('totp_secret'),
    totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
    /** Ostatni użyty krok czasu TOTP: ten sam kod nie zadziała drugi raz. */
    totpLastStep: integer('totp_last_step'),
    /** Skróty SHA-256 jednorazowych kodów zapasowych 2FA. */
    recoveryCodes: jsonb('recovery_codes')
      .$type<Array<string>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    /** Klient w Stripe (cus_…), tworzony przy pierwszym przejściu do płatności. */
    stripeCustomerId: text('stripe_customer_id').unique(),
    /** Konto demo (przycisk „Zobacz demo”): przykładowe dane, bez zakupów, usuwane po 24 h. */
    isDemo: boolean('is_demo').notNull().default(false),
    /** Zablokowane przez administratora: logowanie i odświeżanie sesji są odrzucane. */
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (messages) => [
    check(
      'users_roles_valid',
      sql`${messages.roles} between 1 and 7 and ${messages.roles} & 1 = 1`,
    ),
    index('users_created_idx').on(messages.createdAt),
    index('users_demo_idx')
      .on(messages.createdAt)
      .where(sql`${messages.isDemo}`),
    uniqueIndex('users_username_key').on(sql`lower(${messages.username})`),
    uniqueIndex('users_email_key').on(sql`lower(${messages.email})`),
    check(
      'users_display_name_len',
      sql`char_length(${messages.displayName}) between 1 and 80`,
    ),
  ],
)

export const externalLogins = pgTable(
  'external_logins',
  {
    provider: text('provider', {
      enum: enumValues(ExternalLoginProvider),
    }).notNull(),
    /** "sub" z Google. */
    providerUserId: text('provider_user_id').notNull(),
    userId: userId(),
    createdAt: createdAt(),
  },
  (messages) => [
    primaryKey({ columns: [messages.provider, messages.providerUserId] }),
    index('external_logins_user_idx').on(messages.userId),
  ],
)

/**
 * Refresh tokeny z rotacją: trzymamy tylko hash SHA-256. Ponowne użycie unieważnionego
 * tokenu unieważnia całą rodzinę (ktoś skopiował ciasteczko).
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: userId(),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (messages) => [index('refresh_tokens_user_idx').on(messages.userId)],
)

export const authTokens = pgTable('auth_tokens', {
  id: id(),
  userId: userId(),
  purpose: authTokenPurpose('purpose').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  /** Nowy adres przy zmianie e-maila (purpose = email_change). */
  newEmail: text('new_email'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: createdAt(),
})

export const userSettings = pgTable(
  'user_settings',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekStartsOn: smallint('week_starts_on').notNull().default(1),
    timezone: text('timezone').notNull().default('UTC'),
    locale: text('locale', { enum: enumValues(Locale) })
      .notNull()
      .default(Locale.En),
    /** 'HH:MM' albo null = przypomnienie wyłączone. */
    dailyReminderAt: text('daily_reminder_at'),
    /** Dzień (lokalny), w którym poszło ostatnie przypomnienie: najwyżej jedno dziennie. */
    reminderSentOn: date('reminder_sent_on'),
    /**
     * Zmiany w kilku przestrzeniach: dla każdego rodzaju (dni wolne, sprinty…) 'ask' = pytaj,
     * 'this' = tylko bieżąca, 'all' = wszystkie. Brak klucza = pytaj.
     */
    workspaceApply: jsonb('workspace_apply')
      .$type<Partial<Record<string, ApplyPreference>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Ekran „W czym dziś pracujesz?” przy pierwszym wejściu danego dnia (gdy jest kilka przestrzeni). */
    askWorkspaceDaily: boolean('ask_workspace_daily').notNull().default(true),
    updatedAt: updatedAt(),
  },
  (messages) => [
    check(
      'user_settings_week_start',
      sql`${messages.weekStartsOn} between 0 and 6`,
    ),
  ],
)

/**
 * Przestrzeń: osobny zestaw projektów, sprintów, rodzajów pracy, statusów, ustawień dnia i wpisów
 * pod jednym kontem (np. dwóch pracodawców). Konto ma zawsze co najmniej jedną przestrzeń.
 */
export const workspaces = pgTable(
  'workspaces',
  {
    id: id(),
    userId: userId(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (messages) => [
    uniqueIndex('workspaces_name_key').on(
      messages.userId,
      sql`lower(${messages.name})`,
    ),
    check(
      'workspaces_name',
      sql`char_length(${messages.name}) between 1 and 40`,
    ),
  ],
)

/** Ustawienia dnia pracy w przestrzeni (cel godzin, dni robocze, zaokrąglanie, przerwy). */
export const workspaceSettings = pgTable(
  'workspace_settings',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: userId(),
    workdayTargetMinutes: smallint('workday_target_minutes')
      .notNull()
      .default(480),
    /** 0 = niedziela … 6 = sobota. */
    workingDays: smallint('working_days')
      .array()
      .notNull()
      .default(sql`'{1,2,3,4,5}'`),
    timeRoundingMinutes: smallint('time_rounding_minutes').notNull().default(0),
    summaryTemplate: text('summary_template'),
    /** Ile minut przerwy dziennie przysługuje (0 = bez limitu na przerwy). */
    breakMinutes: smallint('break_minutes').notNull().default(30),
    /**
     * Mierzenie czasu pracy (start i koniec pracy obok wpisów na zadania), żeby widzieć
     * czas, który nie trafił do żadnego zadania. Domyślnie wyłączone.
     */
    trackWorkTime: boolean('track_work_time').notNull().default(false),
    /**
     * Stałe godziny pracy 'HH:MM' (oba albo żadne): w dni robocze liczą się jako czas pracy
     * bez klikania, dopóki w danym dniu nie ma zapisanych zwykłych godzin.
     */
    workStart: text('work_start'),
    workEnd: text('work_end'),
    updatedAt: updatedAt(),
  },
  (messages) => [
    check(
      'workspace_settings_break',
      sql`${messages.breakMinutes} between 0 and 240`,
    ),
    check(
      'workspace_settings_target',
      sql`${messages.workdayTargetMinutes} between 0 and 1440`,
    ),
    check(
      'workspace_settings_rounding',
      sql`${messages.timeRoundingMinutes} in (0, 1, 5, 10, 15, 30)`,
    ),
  ],
)

// ---------------------------------------------------------------------------
// Konfiguracja pracy
// ---------------------------------------------------------------------------

export const storyPointScale = pgTable(
  'story_point_scale',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    points: points({ name: 'points' }).notNull(),
    maxMinutes: integer('max_minutes').notNull(),
  },
  (messages) => [
    uniqueIndex('story_point_scale_points_key').on(
      messages.workspaceId,
      messages.points,
    ),
    check(
      'story_point_scale_range',
      sql`${messages.points} > 0 and ${messages.points} <= 100 and ${messages.maxMinutes} between 1 and 100000`,
    ),
  ],
)

export const taskTypes = pgTable(
  'task_types',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    syncId: syncId(),
    kind: taskKind('kind').notNull(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    titleLabel: text('title_label').notNull(),
    /** Tytuł wpisany w formularz po wybraniu tego typu (np. „Code review”); '' = pusty. */
    defaultTitle: text('default_title').notNull().default(''),
    linkRequirement: fieldRequirement('link_requirement')
      .notNull()
      .default(FieldRequirement.Optional),
    linkLabel: text('link_label').notNull().default('Link'),
    descriptionRequirement: fieldRequirement('description_requirement')
      .notNull()
      .default(FieldRequirement.Optional),
    storyPointsRequirement: fieldRequirement('story_points_requirement')
      .notNull()
      .default(FieldRequirement.Optional),
    defaultStoryPoints: points({ name: 'default_story_points' }),
    defaultTimeInput: timeInputMode('default_time_input')
      .notNull()
      .default(TimeInputMode.Duration),
    countsAsFocusWork: boolean('counts_as_focus_work').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (messages) => [
    uniqueIndex('task_types_name_key').on(
      messages.workspaceId,
      sql`lower(${messages.name})`,
    ),
    uniqueIndex('task_types_sync_key').on(
      messages.workspaceId,
      messages.syncId,
    ),
    check(
      'task_types_sp_default',
      sql`(${messages.storyPointsRequirement} <> 'hidden' or ${messages.defaultStoryPoints} is null)
        and (${messages.storyPointsRequirement} <> 'required' or ${messages.defaultStoryPoints} is not null)`,
    ),
  ],
)

export const taskStatuses = pgTable(
  'task_statuses',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    syncId: syncId(),
    name: text('name').notNull(),
    category: statusCategory('category').notNull(),
    color: text('color').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (messages) => [
    uniqueIndex('task_statuses_name_key').on(
      messages.workspaceId,
      sql`lower(${messages.name})`,
    ),
    uniqueIndex('task_statuses_sync_key').on(
      messages.workspaceId,
      messages.syncId,
    ),
    // Najwyżej jeden status domyślny w przestrzeni.
    uniqueIndex('task_statuses_default_key')
      .on(messages.workspaceId)
      .where(sql`${messages.isDefault}`),
  ],
)

export const sprintCadences = pgTable('sprint_cadences', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: userId(),
  lengthDays: smallint('length_days').notNull(),
  anchorDate: date('anchor_date', { mode: 'string' }).notNull(),
  namePattern: text('name_pattern').notNull(),
  autoCreate: boolean('auto_create').notNull().default(true),
})

export const sprints = pgTable(
  'sprints',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    syncId: syncId(),
    number: integer('number'),
    name: text('name').notNull(),
    goal: text('goal'),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    capacityStoryPoints: points({ name: 'capacity_story_points' }),
    fromCadence: boolean('from_cadence').notNull().default(false),
    /** Cele czasowe na rodzaje pracy: [{ taskTypeId, minutes }]. */
    timeGoals: jsonb('time_goals')
      .$type<Array<SprintTimeGoal>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
  },
  (messages) => [
    index('sprints_user_start_idx').on(messages.workspaceId, messages.startsOn),
    uniqueIndex('sprints_sync_key').on(messages.workspaceId, messages.syncId),
    check('sprints_dates', sql`${messages.endsOn} >= ${messages.startsOn}`),
  ],
)

/**
 * Przerwa w pracy (kawa, obiad). Nie jest czasem pracy, więc nie trafia do wpisów ani raportów
 * zadań; liczy się względem dziennego limitu z ustawień. Najwyżej jedna trwająca przerwa naraz.
 */
export const breaks = pgTable(
  'breaks',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    /** 'HH:MM'; null = przerwa dopisana tylko jako czas trwania. */
    startTime: text('start_time'),
    endTime: text('end_time'),
    /** 0, dopóki przerwa trwa. */
    durationMinutes: smallint('duration_minutes').notNull().default(0),
    running: boolean('running').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }),
    /** Zadanie wstrzymane na czas przerwy; „Koniec przerwy” może je wznowić. */
    resumeEntryId: uuid('resume_entry_id').references(() => timeEntries.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (messages) => [
    index('breaks_user_date').on(messages.workspaceId, messages.workDate),
    uniqueIndex('breaks_one_running')
      .on(messages.userId)
      .where(sql`${messages.running}`),
    check(
      'breaks_duration',
      sql`${messages.durationMinutes} between 0 and 1440
        and (${messages.running} or ${messages.durationMinutes} >= 1)`,
    ),
  ],
)

/**
 * Czas pracy (opcjonalny, włączany w ustawieniach): od kiedy do kiedy użytkownik był w pracy.
 * Wpisy na zadania i przerwy pokrywają część tego czasu, a reszta to czas nieprzypisany.
 * Najwyżej jedna trwająca sesja na konto; trwająca nie ma godziny końca.
 */
export const workSessions = pgTable(
  'work_sessions',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    /** Zwykłe godziny (zastępują stałe godziny z ustawień w tym dniu) albo nadgodziny. */
    kind: text('kind', { enum: enumValues(WorkSessionKind) })
      .notNull()
      .default(WorkSessionKind.Regular),
    /** 'HH:MM' w strefie użytkownika. */
    startTime: text('start_time').notNull(),
    /** 'HH:MM'; null, dopóki sesja trwa. */
    endTime: text('end_time'),
    running: boolean('running').notNull().default(false),
    /** Dokładny start sesji z przycisku „Zacznij pracę” (null = dopisana ręcznie). */
    startedAt: timestamp('started_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (messages) => [
    index('work_sessions_workspace_date').on(
      messages.workspaceId,
      messages.workDate,
    ),
    uniqueIndex('work_sessions_one_running')
      .on(messages.userId)
      .where(sql`${messages.running}`),
    check(
      'work_sessions_end',
      sql`${messages.running} = (${messages.endTime} is null)`,
    ),
  ],
)

/**
 * Dzień wolny: urlop, zwolnienie lekarskie, święto albo inne wolne. Jeden wiersz na dzień
 * (zakres urlopu to kilka wierszy), dzięki temu sprint liczy dostępne dni prostym zapytaniem.
 */
export const daysOff = pgTable(
  'days_off',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    date: date('date', { mode: 'string' }).notNull(),
    kind: text('kind', { enum: enumValues(DayOffKind) }).notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (messages) => [
    uniqueIndex('days_off_user_date').on(messages.workspaceId, messages.date),
    check(
      'days_off_kind',
      sql`${messages.kind} in ('vacation', 'sick', 'holiday', 'other')`,
    ),
    check(
      'days_off_note',
      sql`${messages.note} is null or char_length(${messages.note}) between 1 and 200`,
    ),
  ],
)

export const projects = pgTable(
  'projects',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    key: text('key'),
    color: text('color').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (messages) => [
    uniqueIndex('projects_name_key').on(
      messages.workspaceId,
      sql`lower(${messages.name})`,
    ),
    uniqueIndex('projects_key_key')
      .on(messages.workspaceId, messages.key)
      .where(sql`${messages.key} is not null`),
  ],
)

export const tags = pgTable(
  'tags',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    syncId: syncId(),
    name: text('name').notNull(),
    color: text('color').notNull(),
  },
  (messages) => [
    uniqueIndex('tags_name_key').on(
      messages.workspaceId,
      sql`lower(${messages.name})`,
    ),
    uniqueIndex('tags_sync_key').on(messages.workspaceId, messages.syncId),
  ],
)

// ---------------------------------------------------------------------------
// Czas pracy
// ---------------------------------------------------------------------------

/**
 * Wpis czasu. Tytuł, link i SP opisują zadanie (wpisy z tym samym linkiem albo tym samym
 * typem i tytułem to jedno zadanie), a notatka należy do sesji.
 */
export const timeEntries = pgTable(
  'time_entries',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    taskTypeId: uuid('task_type_id')
      .notNull()
      .references(() => taskTypes.id),
    projectId: uuid('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    link: text('link'),
    storyPoints: points({ name: 'story_points' }),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    /** 'HH:MM' albo null, gdy wpis to sam czas trwania. */
    startTime: text('start_time'),
    endTime: text('end_time'),
    durationMinutes: integer('duration_minutes').notNull(),
    note: text('note'),
    /**
     * Nadgodziny: ile minut z czasu wpisu to praca po godzinach (część durationMinutes, nie dodatek)
     * i co wtedy było robione. Oba pola razem albo żadne; tylko dla zakończonych wpisów.
     */
    overtimeMinutes: integer('overtime_minutes'),
    overtimeNote: text('overtime_note'),
    /** Estymata całego zadania przed pracą (minuty); jak SP należy do zadania, null = brak. */
    estimateMinutes: integer('estimate_minutes'),
    /**
     * Przedłużenie (np. spotkanie zaplanowane na 1 h trwało 1 h 20 min): ile minut z czasu wpisu
     * to dogrywka ponad plan i dlaczego. Część durationMinutes; oba pola razem albo żadne.
     */
    extensionMinutes: integer('extension_minutes'),
    extensionNote: text('extension_note'),
    /**
     * Kiedy zadanie oznaczono jako zakończone (wszystkie jego sesje dostają tę samą datę);
     * null = w toku. Nowa sesja zadania otwiera je z powrotem.
     */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    running: boolean('running').notNull().default(false),
    /**
     * Wstrzymane: timer przerwany przełączeniem na inne zadanie albo przyciskiem „Wstrzymaj”.
     * Takie zadanie czeka na pasku z przyciskiem „Wznów” (nowa sesja = nowy odcinek czasu).
     */
    paused: boolean('paused').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (messages) => [
    index('time_entries_user_date_idx').on(
      messages.workspaceId,
      messages.workDate,
    ),
    index('time_entries_user_link_idx').on(messages.workspaceId, messages.link),
    index('time_entries_user_paused_idx')
      .on(messages.workspaceId, messages.workDate)
      .where(sql`${messages.paused}`),
    // Najwyżej jeden działający timer na użytkownika.
    uniqueIndex('time_entries_running_key')
      .on(messages.userId)
      .where(sql`${messages.running}`),
    check(
      'time_entries_limits',
      sql`char_length(${messages.title}) between 1 and 200
        and (${messages.link} is null or char_length(${messages.link}) <= 2048)
        and (${messages.note} is null or char_length(${messages.note}) <= 20000)
        and ${messages.durationMinutes} between 0 and 1440`,
    ),
    check(
      'time_entries_overtime',
      sql`(${messages.overtimeMinutes} is null and ${messages.overtimeNote} is null)
        or (${messages.overtimeMinutes} between 1 and ${messages.durationMinutes}
          and not ${messages.running}
          and char_length(${messages.overtimeNote}) between 1 and 1000)`,
    ),
    check(
      'time_entries_estimate',
      sql`${messages.estimateMinutes} is null or ${messages.estimateMinutes} between 1 and 60000`,
    ),
    check(
      'time_entries_extension',
      sql`(${messages.extensionMinutes} is null and ${messages.extensionNote} is null)
        or (${messages.extensionMinutes} between 1 and ${messages.durationMinutes}
          and not ${messages.running}
          and char_length(${messages.extensionNote}) between 1 and 1000)`,
    ),
  ],
)

export const quickTemplates = pgTable(
  'quick_templates',
  {
    id: id(),
    userId: userId(),
    workspaceId: workspaceId(),
    taskTypeId: uuid('task_type_id')
      .notNull()
      .references(() => taskTypes.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    /** Dowolny projekt: wybierany przy każdym użyciu szablonu (projectId jest wtedy pusty). */
    askProject: boolean('ask_project').notNull().default(false),
    label: text('label').notNull(),
    title: text('title').notNull(),
    storyPoints: points({ name: 'story_points' }),
    defaultDurationMinutes: integer('default_duration_minutes'),
    hotkey: smallint('hotkey'),
    sortOrder: integer('sort_order').notNull().default(0),
    /** Powtarzanie: [{ day: 0–6, time: 'HH:MM' }]; pusta lista = bez harmonogramu. */
    schedule: jsonb('schedule')
      .$type<TemplateSchedule>()
      .notNull()
      .default(sql`'[]'::jsonb`),
  },
  (messages) => [
    uniqueIndex('quick_templates_hotkey_key')
      .on(messages.workspaceId, messages.hotkey)
      .where(sql`${messages.hotkey} is not null`),
  ],
)

// ---------------------------------------------------------------------------
// Płatności (Stripe). Źródłem prawdy jest Stripe; tabela to kopia z webhooków.
// ---------------------------------------------------------------------------

export const subscriptions = pgTable(
  'subscriptions',
  {
    /** Id subskrypcji w Stripe (sub_…). */
    id: text('id').primaryKey(),
    userId: userId(),
    stripeCustomerId: text('stripe_customer_id').notNull(),
    /** Status ze Stripe (SubscriptionStatus): active, past_due, canceled, incomplete, unpaid… */
    status: text('status', { enum: enumValues(SubscriptionStatus) }).notNull(),
    /** Plan wynikający z ceny (lookup key), np. pro. */
    plan: planCode('plan').notNull(),
    priceId: text('price_id').notNull(),
    /** Płatność co miesiąc albo co rok (z ceny); null dla subskrypcji sprzed tej kolumny. */
    interval: text('billing_interval', {
      enum: [BillingInterval.Month, BillingInterval.Year],
    }),
    quantity: integer('quantity').notNull().default(1),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (messages) => [index('subscriptions_user_idx').on(messages.userId)],
)

/** Przetworzone zdarzenia webhooków: każde obsługujemy dokładnie raz. */
export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// ---------------------------------------------------------------------------
// Panel administratora
// ---------------------------------------------------------------------------

/**
 * Dziennik działań administratora (kto, co, na czyim koncie). Wpis zostaje po usunięciu konta,
 * dlatego obok id trzymamy też e-maile z chwili działania.
 */
export const adminActions = pgTable(
  'admin_actions',
  {
    id: id(),
    adminId: uuid('admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    adminEmail: text('admin_email').notNull(),
    targetUserId: uuid('target_user_id'),
    /** Konto, którego dotyczy akcja; null przy akcjach na wielu kontach (np. eksport listy). */
    targetEmail: text('target_email'),
    /** Rodzaj akcji, np. plan.changed, user.blocked, two_factor.disabled (lista w adminActionKinds). */
    action: text('action', { enum: enumValues(AdminActionKind) }).notNull(),
    detail: text('detail'),
    createdAt: createdAt(),
  },
  (messages) => [
    index('admin_actions_created_idx').on(messages.createdAt),
    index('admin_actions_target_idx').on(messages.targetUserId),
  ],
)

/**
 * Wpłaty ze Stripe (obciążenia kart) z webhooków charge.succeeded i charge.refunded.
 * Przychód w panelu admina liczymy z faktycznie zapłaconych kwot minus zwroty,
 * więc uwzględnia rabaty, podatki i zwroty. Kwoty w najmniejszej jednostce waluty.
 */
export const payments = pgTable(
  'payments',
  {
    /** Id obciążenia w Stripe (ch_…). */
    id: text('id').primaryKey(),
    /** Konto płacącego; po usunięciu konta wpłata zostaje w statystykach. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    stripeCustomerId: text('stripe_customer_id'),
    amount: integer('amount').notNull(),
    amountRefunded: integer('amount_refunded').notNull().default(0),
    currency: text('currency').notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (messages) => [index('payments_paid_idx').on(messages.paidAt)],
)

/**
 * Zgłoszenia z aplikacji („Zgłoś problem / pomysł”). Treść pisze użytkownik; strona i przeglądarka
 * pomagają odtworzyć błąd. Odpowiedź administratora widzi użytkownik (i dostaje ją mailem),
 * notatka wewnętrzna jest tylko dla adminów.
 */
export const feedback = pgTable(
  'feedback',
  {
    id: id(),
    userId: userId(),
    kind: text('kind', { enum: enumValues(FeedbackKind) }).notNull(),
    message: text('message').notNull(),
    page: text('page'),
    userAgent: text('user_agent'),
    status: text('status', { enum: enumValues(FeedbackStatus) })
      .notNull()
      .default(FeedbackStatus.New),
    reply: text('reply'),
    note: text('note'),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (messages) => [
    index('feedback_status_created_idx').on(
      messages.status,
      messages.createdAt,
    ),
    index('feedback_user_idx').on(messages.userId, messages.createdAt),
    check(
      'feedback_kind',
      sql`${messages.kind} in ('bug', 'idea', 'question')`,
    ),
    check(
      'feedback_status',
      sql`${messages.status} in ('new', 'in_progress', 'done', 'dismissed')`,
    ),
    check(
      'feedback_message',
      sql`char_length(${messages.message}) between 5 and 4000`,
    ),
    check(
      'feedback_reply',
      sql`${messages.reply} is null or char_length(${messages.reply}) between 1 and 4000`,
    ),
  ],
)

/** Surowe bajty (bytea): zrzuty ekranu w zgłoszeniach. */
const bytea = customType<ByteaColumn>({
  dataType: () => 'bytea',
})

/**
 * Zrzuty ekranu dołączone do zgłoszeń: typ i wymiary sprawdzone z bajtów, bez metadanych.
 * Znikają razem ze zgłoszeniem (a więc i z kontem).
 */
export const feedbackAttachments = pgTable(
  'feedback_attachments',
  {
    id: id(),
    feedbackId: uuid('feedback_id')
      .notNull()
      .references(() => feedback.id, { onDelete: 'cascade' }),
    contentType: text('content_type').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    byteSize: integer('byte_size').notNull(),
    data: bytea('data').notNull(),
    createdAt: createdAt(),
  },
  (attachment) => [
    index('feedback_attachments_feedback_idx').on(attachment.feedbackId),
    check(
      'feedback_attachments_type',
      sql`${attachment.contentType} in ('image/png', 'image/jpeg')`,
    ),
    check(
      'feedback_attachments_size',
      sql`${attachment.byteSize} between 1 and 1048576`,
    ),
  ],
)
