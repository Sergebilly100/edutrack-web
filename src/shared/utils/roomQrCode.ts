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

const MANUAL_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
const MANUAL_CODE_LENGTH = 8

/**
 * Code de secours d'un jeton de QR : MÊME calcul que `deriveRoomManualCode` de l'API
 * (edutrack-api/src/shared/utils/room-manual-code.ts), à garder identique.
 * `null` hors contexte sécurisé (HTTP sur une IP du réseau) : `crypto.subtle` n'y existe pas.
 */
export async function deriveRoomManualCode(qrToken: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return null
  try {
    const bytes = new TextEncoder().encode(`ivoiredu-room-manual-code:${qrToken}`)
    const digest = new Uint8Array(await subtle.digest("SHA-256", bytes))
    let code = ""
    for (let index = 0; index < MANUAL_CODE_LENGTH; index += 1) {
      code += MANUAL_CODE_ALPHABET[digest[index]! % MANUAL_CODE_ALPHABET.length]
    }
    return code
  } catch {
    return null
  }
}

/** Ramène un scan caméra (jeton du QR) ou une saisie (code de secours) au code de secours de la salle. */
async function toRoomManualCode(scanned: string): Promise<string | null> {
  const value = normalizeRoomQrCodeInput(scanned) ?? scanned.trim()
  return MANUAL_CODE_PATTERN.test(value) ? value : deriveRoomManualCode(value)
}

/**
 * Deux scans désignent-ils la même salle ? Le début peut avoir été fait au code de secours et la fin
 * à la caméra (ou l'inverse) : on compare les codes de secours, jamais les textes bruts.
 * `null` quand on ne peut pas trancher sur l'appareil : le serveur décide.
 */
export async function isSameRoomScan(first: string, second: string): Promise<boolean | null> {
  const [firstCode, secondCode] = await Promise.all([toRoomManualCode(first), toRoomManualCode(second)])
  return firstCode && secondCode ? firstCode === secondCode : null
}
