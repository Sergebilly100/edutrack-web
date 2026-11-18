/**
 * Brouillon local des notes d'un devoir : les notes tapées mais pas encore enregistrées survivent à une coupure
 * réseau, un rechargement ou une fermeture de l'application. Un brouillon ne contient jamais autre chose que
 * l'identifiant de l'élève et la valeur tapée ; il est effacé dès que tout est enregistré.
 */
const KEY_PREFIX = "ivoiredu:grade-draft:"

const storage = (): Storage | null => {
  try { return typeof window === "undefined" ? null : window.localStorage } catch { return null }
}

/** Brouillon enregistré pour ce devoir, sans les valeurs déjà identiques à la note enregistrée. */
export function loadGradeDraft(evaluationId: string, saved: ReadonlyMap<string, string>): Record<string, string> {
  try {
    const raw = storage()?.getItem(KEY_PREFIX + evaluationId)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== (saved.get(entry[0]) ?? "")),
    )
  } catch {
    return {}
  }
}

export function persistGradeDraft(evaluationId: string, drafts: Readonly<Record<string, string>>): void {
  try {
    const target = storage()
    if (!target) return
    if (Object.keys(drafts).length === 0) target.removeItem(KEY_PREFIX + evaluationId)
    else target.setItem(KEY_PREFIX + evaluationId, JSON.stringify(drafts))
  } catch {
    // Stockage indisponible (navigation privée, quota) : la saisie fonctionne, sans reprise.
  }
}
