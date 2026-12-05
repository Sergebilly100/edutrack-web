// Règles du mot de passe : miroir exact de celles de l'API (auth.controller `strongPasswordSchema`
// et parent-portal `parentChangePasswordSchema`). Toute évolution se fait des deux côtés.
export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_RULES = [
  {
    id: "length",
    label: `Au moins ${PASSWORD_MIN_LENGTH} caractères`,
    error: `Le nouveau mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
    test: (value: string) => value.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "uppercase",
    label: "Au moins une lettre majuscule (A–Z)",
    error: "Le mot de passe doit contenir au moins une lettre majuscule.",
    test: (value: string) => /[A-Z]/.test(value),
  },
  {
    id: "digit",
    label: "Au moins un chiffre (0–9)",
    error: "Le mot de passe doit contenir au moins un chiffre.",
    test: (value: string) => /[0-9]/.test(value),
  },
] as const

/** Message de la première règle non respectée, ou null si le mot de passe est accepté. */
export const passwordRuleError = (value: string): string | null =>
  PASSWORD_RULES.find((rule) => !rule.test(value))?.error ?? null
