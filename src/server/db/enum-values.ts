export type EnumValues<TValue extends string> = [TValue, ...Array<TValue>]

/**
 * Wartości enuma jako krotka do `text(…, { enum })`: kolumna zostaje tekstem w bazie
 * (bez migracji), a Drizzle typuje ją enumem przy odczycie i zapisie.
 */
export const enumValues = <TValue extends string>(
  values: Record<string, TValue>,
): EnumValues<TValue> => Object.values(values) as EnumValues<TValue>
