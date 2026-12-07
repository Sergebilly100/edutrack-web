/**
 * Règle unique des numéros de téléphone.
 * Stocké et envoyé à l'API : `2250701234567`. Affiché : `+225 07 01 23 45 67`.
 * Saisi : les 10 chiffres `07 01 23 45 67`, derrière le préfixe `+225` du champ.
 */
export const PHONE_CI_REGEX = /^225\d{10}$/

export const PHONE_PREFIX = "+225"
export const PHONE_PLACEHOLDER = "07 01 23 45 67"
export const PHONE_INVALID_MESSAGE = `Saisissez un numéro à 10 chiffres, par exemple ${PHONE_PLACEHOLDER}.`

const PHONE_LIKE = /^\+?[\d\s.()-]+$/
const groupByTwo = (digits: string) => digits.replace(/(\d{2})(?=\d)/g, "$1 ")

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

export const isValidOptionalPhone = (value: string) => {
  const clean = value.trim()
  return clean.length === 0 || PHONE_CI_REGEX.test(clean)
}

/** Affichage : `+225 07 01 23 45 67`. Ce qui n'est pas un numéro ivoirien (e-mail, numéro étranger) reste tel quel. */
export const formatIvorianPhone = (value: string | null | undefined): string => {
  const clean = value?.trim() ?? ""
  if (!PHONE_LIKE.test(clean)) return clean
  const stored = normalizeIvorianPhone(clean)
  return PHONE_CI_REGEX.test(stored) ? `${PHONE_PREFIX} ${groupByTwo(stored.slice(3))}` : clean
}

/** Lien d'appel : l'indicatif doit être précédé de `+`, sinon le téléphone compose un autre numéro. */
export const phoneHref = (value: string): string => {
  const stored = normalizeIvorianPhone(value)
  return `tel:${PHONE_CI_REGEX.test(stored) ? `+${stored}` : stored}`
}

/** Texte montré dans un champ pour la valeur du formulaire (`225…` complète, en cours de saisie ou vide). */
export const toPhoneInputText = (value: string): string => {
  const local = value.startsWith("225") ? value.slice(3) : value
  return /^\d{0,10}$/.test(local) ? groupByTwo(local) : value
}

/** Valeur du formulaire pour un texte tapé ou collé : `225` + 10 chiffres au plus, `""` si vide. */
export const fromPhoneInputText = (text: string): string => {
  let digits = text.replace(/\D/g, "")
  if (digits.length > 10) digits = digits.replace(/^(00)?225/, "")
  digits = digits.slice(0, 10)
  return digits ? `225${digits}` : ""
}

/** Recherche « nom ou téléphone » : `07 01 23` doit trouver le numéro stocké `2250701 23…`. */
export const toPhoneSearchTerm = (term: string): string =>
  PHONE_LIKE.test(term.trim()) ? term.replace(/\D/g, "") : term
