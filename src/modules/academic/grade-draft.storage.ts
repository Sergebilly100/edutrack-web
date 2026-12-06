/**
 * Brouillon local des notes d'un devoir : les notes tapées mais pas encore enregistrées survivent à une coupure
 * réseau, un rechargement ou une fermeture de l'application. Un brouillon ne contient jamais autre chose que
 * l'identifiant de l'élève, la valeur tapée et la note enregistrée au moment de la frappe ; il est effacé dès
 * que tout est enregistré.
 *
 * Audit F2-U7-05 : la clé porte l'école et le compte (`école:utilisateur`), comme le cache de requêtes et la file
 * hors ligne ; la déconnexion volontaire efface tous les brouillons (`GRADE_DRAFT_KEY_PREFIX`, voir auth.store).
 * Audit F2-U3-08 : chaque valeur garde la note enregistrée sur laquelle elle a été tapée. Si la note enregistrée a
 * changé depuis (autre appareil, réclamation), le brouillon de cet élève est abandonné : il n'écrase jamais une
 * note plus récente.
 */
export const GRADE_DRAFT_KEY_PREFIX = "ivoiredu:grade-draft:"

type DraftEntry = { value: string; base: string }

const storage = (): Storage | null => {
  try { return typeof window === "undefined" ? null : window.localStorage } catch { return null }
}

const keyOf = (scope: string, evaluationId: string) => `${GRADE_DRAFT_KEY_PREFIX}${scope}:${evaluationId}`

const isEntry = (value: unknown): value is DraftEntry =>
  typeof value === "object" && value !== null
  && typeof (value as DraftEntry).value === "string" && typeof (value as DraftEntry).base === "string"

/**
 * Brouillon enregistré pour ce devoir, sans les valeurs déjà identiques à la note enregistrée et sans celles dont la
 * note enregistrée a changé depuis la frappe.
 */
export function loadGradeDraft(scope: string, evaluationId: string, saved: ReadonlyMap<string, string>): Record<string, string> {
  try {
    const raw = storage()?.getItem(keyOf(scope, evaluationId))
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed)
        .filter((entry): entry is [string, DraftEntry] => isEntry(entry[1]))
        .filter(([studentId, entry]) => {
          const current = saved.get(studentId) ?? ""
          return entry.base === current && entry.value !== current
        })
        .map(([studentId, entry]) => [studentId, entry.value]),
    )
  } catch {
    return {}
  }
}

export function persistGradeDraft(
  scope: string,
  evaluationId: string,
  drafts: Readonly<Record<string, string>>,
  saved: ReadonlyMap<string, string>,
): void {
  try {
    const target = storage()
    if (!target) return
    const key = keyOf(scope, evaluationId)
    if (Object.keys(drafts).length === 0) {
      target.removeItem(key)
      return
    }
    const entries: Record<string, DraftEntry> = {}
    for (const [studentId, value] of Object.entries(drafts)) entries[studentId] = { value, base: saved.get(studentId) ?? "" }
    target.setItem(key, JSON.stringify(entries))
  } catch {
    // Stockage indisponible (navigation privée, quota) : la saisie fonctionne, sans reprise.
  }
}

/** Efface tous les brouillons de notes de l'appareil (déconnexion volontaire, audit F2-U7-05). */
export function clearAllGradeDrafts(target: Storage | null = storage()): void {
  if (!target) return
  try {
    const keys: string[] = []
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index)
      if (key?.startsWith(GRADE_DRAFT_KEY_PREFIX)) keys.push(key)
    }
    for (const key of keys) target.removeItem(key)
  } catch {
    // Stockage indisponible : rien à effacer.
  }
}
