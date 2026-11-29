import type { HomeworkType, SessionKey } from "./lesson-log.api"

/**
 * Brouillon local d'une séance (tolérance aux coupures) : sauvegardé à chaque frappe, propre au compte
 * connecté (un appareil partagé ne mélange pas les brouillons), effacé dès que le serveur a enregistré.
 */
export type LessonLogLocalDraft = {
  content: string
  hasHomework: boolean
  homeworkType: HomeworkType
  homeworkDescription: string
  dueDate: string | null
  alsoFor: string[]
  savedAt: number
}

const KEY_PREFIX = "ivoiredu:lesson-log-draft:"

const storage = (): Storage | null => {
  try { return typeof window === "undefined" ? null : window.localStorage } catch { return null }
}

export const lessonLogDraftKey = (userId: string, key: SessionKey): string =>
  `${KEY_PREFIX}${userId}:${key.scheduleId}:${key.sessionDate}`

export function loadLessonLogDraft(userId: string, key: SessionKey): LessonLogLocalDraft | null {
  try {
    const raw = storage()?.getItem(lessonLogDraftKey(userId, key))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LessonLogLocalDraft>
    if (typeof parsed.content !== "string" || typeof parsed.savedAt !== "number") return null
    return {
      content: parsed.content,
      hasHomework: parsed.hasHomework === true,
      homeworkType: parsed.homeworkType ?? "exercises",
      homeworkDescription: typeof parsed.homeworkDescription === "string" ? parsed.homeworkDescription : "",
      dueDate: typeof parsed.dueDate === "string" ? parsed.dueDate : null,
      alsoFor: Array.isArray(parsed.alsoFor) ? parsed.alsoFor.filter((item): item is string => typeof item === "string") : [],
      savedAt: parsed.savedAt,
    }
  } catch {
    return null
  }
}

export function persistLessonLogDraft(userId: string, key: SessionKey, draft: LessonLogLocalDraft): void {
  try { storage()?.setItem(lessonLogDraftKey(userId, key), JSON.stringify(draft)) } catch { /* stockage indisponible : saisie sans reprise */ }
}

export function clearLessonLogDraft(userId: string, key: SessionKey): void {
  try { storage()?.removeItem(lessonLogDraftKey(userId, key)) } catch { /* rien à effacer */ }
}
