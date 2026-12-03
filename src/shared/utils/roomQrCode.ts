/**
 * Code de secours d'une salle : 8 caractères (ex. `K7M2-9QXP`) imprimés sous le QR, à saisir quand le scan échoue.
 * Le serveur le dérive du jeton du QR (il change quand le QR est régénéré). Le tiret n'est qu'un repère
 * de lecture : la saisie accepte avec ou sans tiret, espaces, majuscules ou minuscules.
 */
const MANUAL_CODE_PATTERN = /^[2-9A-HJKMNP-Z]{8}$/
const FULL_TOKEN_PATTERN = /^[0-9a-f]{64}$/
/** Salles créées par une ancienne reprise en cours d’année : leur jeton est un UUID. */
const UUID_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** `K7M29QXP` → `K7M2-9QXP` (affichage seulement). */
export function formatRoomManualCode(code: string): string {
  const compact = code.replace(/[\s-]+/g, "").toUpperCase()
  return compact.length === 8 ? `${compact.slice(0, 4)}-${compact.slice(4)}` : compact
}

/**
 * Ramène la saisie manuelle à ce que le serveur attend : le code de secours (8 caractères, forme canonique),
 * ou, par tolérance, le jeton complet de 64 caractères (bouton « Copier le token ») ou un lien contenant `token=`.
 * Retourne `null` si la saisie n'est aucun des deux.
 */
export function normalizeRoomQrCodeInput(input: string): string | null {
  const fromLink = /[?&]token=([^&\s]+)/i.exec(input)?.[1]
  // Un UUID se reconnaît avant de retirer les tirets : le serveur le compare tel quel.
  const spaceless = (fromLink ?? input).replace(/[\s\u00a0]+/g, "").toLowerCase()
  if (UUID_TOKEN_PATTERN.test(spaceless)) return spaceless
  const compact = (fromLink ?? input).replace(/[\s\u00a0-]+/g, "")
  if (FULL_TOKEN_PATTERN.test(compact.toLowerCase())) return compact.toLowerCase()
  const short = compact.toUpperCase()
  return MANUAL_CODE_PATTERN.test(short) ? short : null
}
