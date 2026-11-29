/**
 * UUID v4 utilisable partout (brouillons, clés anti-doublon, file hors ligne).
 *
 * `crypto.randomUUID` n'est exposé qu'en contexte sécurisé (HTTPS ou localhost) :
 * sur une adresse http (IP du réseau local, recette sans certificat) il est absent
 * et l'appel direct lève « crypto.randomUUID is not a function ». `getRandomValues`
 * reste disponible hors contexte sécurisé : il sert de repli, au format v4 attendu
 * par les validations `z.string().uuid()` côté web et API.
 */
export function generateId(): string {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID()
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
