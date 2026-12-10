/** Zmiana w wielu przestrzeniach: Ask = pytaj za każdym razem, This = tylko bieżąca, All = wszystkie. */
export enum ApplyPreference {
  Ask = 'ask',
  This = 'this',
  All = 'all',
}

export const APPLY_PREFERENCES = Object.values(ApplyPreference)

/** Gdzie trafia zmiana: tylko bieżąca przestrzeń albo wszystkie przestrzenie konta. */
export type ApplyTo = Exclude<ApplyPreference, ApplyPreference.Ask>
