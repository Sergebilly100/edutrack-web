export const PHONE_CI_REGEX = /^225\d{10}$/

/**
 * Numéro ivoirien tel qu'il est stocké : `225` + 10 chiffres. Accepte la saisie courante (`07 00 00 00 01`,
 * `+225 07 00 00 00 01`, `00225…`, espaces, points, tirets) ; renvoie la saisie nettoyée sinon, pour que la
 * validation la refuse. Même règle que l'API (shared/utils/phone.ts).
 */
export const normalizeIvorianPhone = (value: string): string => {
  const digits = value.replace(/\D/g, "").replace(/^00/, "")
  if (digits.length === 13 && digits.startsWith("225")) return digits
  if (digits.length === 10) return `225${digits}`
  return value.trim()
}

export const normalizePhoneInput = (value: string) => value.replace(/\D/g, "").slice(0, 13)

export const isValidOptionalPhone = (value: string) => {
  const clean = value.trim()
  return clean.length === 0 || PHONE_CI_REGEX.test(clean)
}

/** Affiche un numéro stocké (`2250701234567`) tel qu'on le lit sur un téléphone : `07 01 23 45 67`. Toute autre valeur reste telle quelle. */
export const formatIvorianPhone = (value: string): string => {
  const clean = value.trim()
  if (!PHONE_CI_REGEX.test(clean)) return clean
  return clean.slice(3).replace(/(\d{2})(?=\d)/g, "$1 ")
}
