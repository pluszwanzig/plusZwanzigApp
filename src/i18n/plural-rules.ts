/**
 * i18next picks plural forms (`_one`, `_other`) via Intl.PluralRules. Hermes may not ship it; for the two
 * app languages the rule is the same and simple: exactly 1 is "one", everything else "other".
 */
export function ensurePluralRules(): void {
  if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') return;
  class PluralRules {
    constructor(private readonly locale?: string | string[]) {}
    select(n: number): Intl.LDMLPluralRule {
      return n === 1 ? 'one' : 'other';
    }
    resolvedOptions() {
      return {
        locale: String(this.locale ?? 'en'),
        pluralCategories: ['one', 'other'],
      } as unknown as Intl.ResolvedPluralRulesOptions;
    }
    static supportedLocalesOf(locales: string | string[]) {
      return Array.isArray(locales) ? locales : [locales];
    }
  }
  (Intl as unknown as { PluralRules: unknown }).PluralRules = PluralRules;
}
