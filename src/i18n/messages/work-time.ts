import type { Dictionary } from '../context'

/** Czas pracy (opcjonalny): start i koniec pracy, czas nieprzypisany do zadań. */
const english = {
  title: 'Work time',
  lead: 'From the start to the end of your workday. Time that landed on no task or break shows up here.',
  start: 'Start work',
  end: 'End work',
  started: 'Workday started',
  ended: 'Workday ended',
  runningSince: 'At work since {time}',
  notStarted: 'Not started yet. Press Start work when you sit down to work.',
  pastEmpty:
    'No work hours on this day. Add them to see what did not land on any entry.',
  stats: {
    work: 'At work',
    covered: 'On tasks and breaks',
    unlogged: 'Unlogged',
    outside: 'Logged outside work hours',
  },
  bar: 'Work time from {from} to {to}, {unlogged} unlogged',
  legendLogged: 'Tasks and breaks',
  legendGap: 'Unlogged',
  gapsTitle: 'Unlogged time',
  gapsHint: 'Gaps of {min} minutes or more between your entries and breaks.',
  noGaps: 'All of your work time landed on a task or a break.',
  fillGap: 'Log it',
  untimed:
    '{time} from entries without times counts toward the total, but has no place on the bar.',
  sessions: 'Work hours',
  dialogTitle: 'Work hours',
  dialogLead:
    'Fix the hours, or add the ones you did not start with the button.',
  empty: 'No work hours on this day yet.',
  add: 'Add hours',
  addLead: 'For example when you forgot to press Start work in the morning.',
  editTitle: 'Change hours',
  editLead: 'Change the start and the end.',
  from: 'From',
  to: 'To',
  timesError: 'Enter a start and an end after it.',
  save: 'Save',
  cancelEdit: 'Cancel',
  now: 'now',
  editLabel: 'Change hours {time}',
  removeLabel: 'Delete hours {time}',
  added: 'Work hours added',
  saved: 'Work hours saved',
  removed: 'Work hours deleted',
}

export type WorkTimeMessages = typeof english

const polish: WorkTimeMessages = {
  title: 'Czas pracy',
  lead: 'Od rozpoczęcia do zakończenia pracy. Tu widać czas, który nie trafił do żadnego zadania ani przerwy.',
  start: 'Zacznij pracę',
  end: 'Zakończ pracę',
  started: 'Praca rozpoczęta',
  ended: 'Praca zakończona',
  runningSince: 'W pracy od {time}',
  notStarted:
    'Praca jeszcze się nie zaczęła. Naciśnij „Zacznij pracę”, gdy siadasz do pracy.',
  pastEmpty:
    'Brak godzin pracy w tym dniu. Dopisz je, żeby zobaczyć, co nie trafiło do wpisów.',
  stats: {
    work: 'W pracy',
    covered: 'Na zadaniach i przerwach',
    unlogged: 'Nieprzypisane',
    outside: 'Wpisy poza godzinami pracy',
  },
  bar: 'Czas pracy od {from} do {to}, nieprzypisane {unlogged}',
  legendLogged: 'Zadania i przerwy',
  legendGap: 'Nieprzypisane',
  gapsTitle: 'Nieprzypisany czas',
  gapsHint: 'Luki od {min} minut między wpisami i przerwami.',
  noGaps: 'Cały czas pracy trafił do zadań albo przerw.',
  fillGap: 'Dopisz wpis',
  untimed:
    '{time} z wpisów bez godzin liczy się do sumy, ale nie ma miejsca na pasku.',
  sessions: 'Godziny pracy',
  dialogTitle: 'Godziny pracy',
  dialogLead:
    'Popraw godziny albo dopisz te, których nie włączyłeś przyciskiem.',
  empty: 'W tym dniu nie ma jeszcze godzin pracy.',
  add: 'Dopisz godziny',
  addLead: 'Na przykład gdy rano zapomnisz nacisnąć „Zacznij pracę”.',
  editTitle: 'Zmień godziny',
  editLead: 'Zmień początek i koniec.',
  from: 'Od',
  to: 'Do',
  timesError: 'Podaj początek i późniejszy koniec.',
  save: 'Zapisz',
  cancelEdit: 'Anuluj',
  now: 'teraz',
  editLabel: 'Zmień godziny {time}',
  removeLabel: 'Usuń godziny {time}',
  added: 'Godziny pracy dopisane',
  saved: 'Godziny pracy zapisane',
  removed: 'Godziny pracy usunięte',
}

export const workTimeMessages: Dictionary<WorkTimeMessages> = {
  en: english,
  pl: polish,
}
