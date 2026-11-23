/**
 * Décode la partie payload d'un JWT (base64url → JSON) sans vérifier la signature :
 * lecture côté client uniquement, la vérification reste exclusivement côté backend.
 *
 * `atob` renvoie une chaîne d'octets Latin-1 : un nom accentué (« Koné ») y devient « KonÃ© ».
 * Les octets sont donc relus en UTF-8 avant le JSON.parse.
 */
export function decodeJwtPayload<T extends object = Record<string, unknown>>(token: string): Partial<T> {
  try {
    const parts = token.split(".")
    if (parts.length !== 3 || !parts[1]) {
      return {}
    }
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
    return JSON.parse(new TextDecoder("utf-8").decode(bytes)) as Partial<T>
  } catch {
    return {}
  }
}
