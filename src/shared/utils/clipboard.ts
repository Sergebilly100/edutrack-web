/**
 * Copie un texte dans le presse-papier. Renvoie false si la copie a échoué : l'appelant
 * affiche alors un toast d'échec (jamais d'échec silencieux).
 *
 * `navigator.clipboard` n'existe qu'en contexte sécurisé (HTTPS ou localhost) : sur une
 * adresse http il vaut `undefined`. Repli sur la copie par sélection d'un champ caché,
 * encore acceptée par les navigateurs dans un geste utilisateur.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Permission refusée : on tente le repli ci-dessous.
    }
  }
  return copyWithSelection(text)
}

function copyWithSelection(text: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false
  const field = document.createElement("textarea")
  field.value = text
  field.setAttribute("readonly", "")
  field.className = "fixed left-0 top-0 opacity-0"
  document.body.appendChild(field)
  try {
    field.select()
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    field.remove()
  }
}
