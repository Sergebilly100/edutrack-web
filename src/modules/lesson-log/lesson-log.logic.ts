import { apiClient } from "@/shared/api/client"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"
import { describePointsAdjustment, formatScoreFr } from "@/shared/lib/grade-points"
import type { HomeworkType, LessonLogDetail, LessonLogEntryStatus, LessonLogSession, LessonLogSessionStatus, LessonSpontaneousGrade, ReminderTemplate } from "./lesson-log.api"

/**
 * Cahier de textes : règles d'affichage pures (libellés, tons, dates, modèles de rappel).
 * Les statuts viennent toujours du serveur ; ce fichier ne fait que les présenter.
 */

/** Pastilles de statut : tokens du thème (clair et sombre), jamais de couleur en dur. */
export const STATUS_PILL: Record<"published" | "warning" | "danger" | "success" | "neutral", string> = {
  published: "bg-brand-soft text-brand-strong",
  warning: "bg-warning-soft text-warning-strong",
  danger: "bg-danger-soft text-danger-strong",
  success: "bg-success-soft text-success-soft-foreground",
  neutral: "bg-neutral-soft text-neutral-strong",
}

export const SESSION_STATUS_LABEL: Record<LessonLogSessionStatus, string> = {
  late: "En retard",
  to_write: "À rédiger",
  to_validate: "À valider",
  published: "Publiée",
}

export const SESSION_STATUS_TONE: Record<LessonLogSessionStatus, keyof typeof STATUS_PILL> = {
  late: "danger",
  to_write: "warning",
  to_validate: "warning",
  published: "published",
}

/** Badge d'une séance dans la liste de la direction (« En retard · 4 j », « Correction demandée », « Modifiée »). */
export const directionBadge = (session: LessonLogSession): { label: string; tone: keyof typeof STATUS_PILL } => {
  if (session.status === "late") return { label: `En retard · ${Math.max(2, session.daysSinceSession)} j`, tone: "danger" }
  if (session.status === "to_validate" && session.entry?.correctionRequested) return { label: "Correction demandée", tone: "neutral" }
  if (session.status === "published" && session.entry?.modifiedAfterPublication) return { label: "Modifiée", tone: "warning" }
  return { label: SESSION_STATUS_LABEL[session.status], tone: SESSION_STATUS_TONE[session.status] }
}

/** Badge d'une entrée côté professeur (validation de la direction). */
export const teacherEntryBadge = (
  status: LessonLogEntryStatus,
  correctionRequested: boolean,
): { label: string; tone: keyof typeof STATUS_PILL } => {
  if (correctionRequested) return { label: "Correction demandée", tone: "danger" }
  if (status === "published") return { label: "Publiée", tone: "published" }
  if (status === "submitted") return { label: "En attente de validation", tone: "warning" }
  return { label: "Brouillon", tone: "neutral" }
}

export const HOMEWORK_TYPE_LABEL: Record<HomeworkType, string> = {
  exercises: "Exercices",
  lesson: "Leçon à apprendre",
  research: "Recherche",
  presentation: "Exposé",
}

export const HOMEWORK_TYPES: HomeworkType[] = ["exercises", "lesson", "research", "presentation"]

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
const shortFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
const longFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })

const asDate = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`)
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/** « Jeudi 26 novembre » (titre de groupe). */
export const formatDayHeading = (isoDate: string): string => capitalize(dayFormatter.format(asDate(isoDate)))
/** « jeu. 26 nov. » */
export const formatShortDate = (isoDate: string): string => shortFormatter.format(asDate(isoDate))
/** « mardi 1 décembre » */
export const formatLongDate = (isoDate: string): string => longFormatter.format(asDate(isoDate)).replace(/ 1 /, " 1er ")

export const addDays = (isoDate: string, days: number): string => {
  const date = asDate(isoDate)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export const daysUntil = (isoDate: string, today = todayInBusinessTimezone()): number =>
  Math.round((asDate(isoDate).getTime() - asDate(today).getTime()) / 86_400_000)

/** « dans 3 jours », « demain », « aujourd’hui », « dépassée ». */
export const relativeDueLabel = (isoDate: string, today = todayInBusinessTimezone()): string => {
  const days = daysUntil(isoDate, today)
  if (days < 0) return "échéance passée"
  if (days === 0) return "aujourd’hui"
  if (days === 1) return "demain"
  return `dans ${days} jours`
}

/** Regroupe des éléments datés par jour, du plus récent au plus ancien. */
export const groupByDay = <T extends { sessionDate: string }>(items: readonly T[]): Array<{ date: string; items: T[] }> => {
  const groups = new Map<string, T[]>()
  for (const item of [...items].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))) {
    groups.set(item.sessionDate, [...(groups.get(item.sessionDate) ?? []), item])
  }
  return [...groups.entries()].map(([date, grouped]) => ({ date, items: grouped }))
}

export const REMINDER_TEMPLATES: Array<{ id: ReminderTemplate; label: string; text: string }> = [
  {
    id: "courteous",
    label: "Rappel courtois",
    text: "Bonjour, la séance de {matière} en {classe} du {date} n’a pas encore été renseignée au cahier de textes. Merci de la compléter dès que possible. Cela prend moins d’une minute depuis votre application.",
  },
  {
    id: "urgent",
    label: "Rappel urgent",
    text: "Urgent : la séance de {matière} en {classe} du {date} n’est toujours pas renseignée au cahier de textes. Merci de la compléter aujourd’hui.",
  },
  {
    id: "general",
    label: "Message général",
    text: "Bonjour, il vous reste {nombre} à renseigner au cahier de textes ({matière}, {classe}, {date}). Merci de les compléter dès que possible depuis votre application.",
  },
  {
    id: "period_end",
    label: "Fin de période",
    text: "La période se termine bientôt : la séance de {matière} en {classe} du {date} doit être renseignée au cahier de textes avant la clôture. Merci.",
  },
]

/** Séances sélectionnées regroupées par professeur (fenêtre de rappel). */
export const groupSessionsByTeacher = (sessions: readonly LessonLogSession[]) => {
  const groups = new Map<string, { teacherId: string; teacherName: string; sessions: LessonLogSession[] }>()
  for (const session of sessions) {
    const group = groups.get(session.teacherId) ?? { teacherId: session.teacherId, teacherName: session.teacherName, sessions: [] }
    group.sessions.push(session)
    groups.set(session.teacherId, group)
  }
  return [...groups.values()]
}

/** Beaucoup de séances : un message récapitulatif par professeur est préférable à un message par séance. */
export const MANY_SESSIONS_TOTAL = 10
export const MANY_SESSIONS_PER_TEACHER = 3

export const hasManySessions = (sessions: readonly LessonLogSession[]): boolean =>
  sessions.length > MANY_SESSIONS_TOTAL
  || groupSessionsByTeacher(sessions).some((group) => group.sessions.length > MANY_SESSIONS_PER_TEACHER)

const unique = (values: readonly string[]) => [...new Set(values)]

/**
 * Résumé d'un professeur dans la fenêtre de rappel : liste détaillée jusqu'à 3 séances, sinon
 * « 25 séances · Histoire-Géographie · 3ème A, 4ème A, 6ème A · du lun. 21 sept. au mar. 29 sept. ».
 */
export const summarizeTeacherSessions = (sessions: readonly LessonLogSession[]): string => {
  if (sessions.length <= MANY_SESSIONS_PER_TEACHER) {
    return sessions.map((session) => `${session.subjectName} · ${session.className} (${formatShortDate(session.sessionDate)})`).join(" · ")
  }
  const dates = unique(sessions.map((session) => session.sessionDate)).sort()
  const classes = unique(sessions.map((session) => session.className)).sort((a, b) => a.localeCompare(b, "fr"))
  return [
    `${sessions.length} séances`,
    unique(sessions.map((session) => session.subjectName)).join(", "),
    classes.join(", "),
    `du ${formatShortDate(dates[0]!)} au ${formatShortDate(dates[dates.length - 1]!)}`,
  ].join(" · ")
}

export const initialsOf = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("")

/** Clé de sélection d'une séance (mémorisée dans l'URL). */
export const sessionKeyOf = (session: { scheduleId: string; sessionDate: string }) => `${session.scheduleId}_${session.sessionDate}`
export const parseSessionKey = (value: string): { scheduleId: string; sessionDate: string } | null => {
  const [scheduleId, sessionDate] = value.split("_")
  return scheduleId && sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(sessionDate) ? { scheduleId, sessionDate } : null
}

export const formatFileSize = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`

export const fileKindLabel = (mimeType: string): string => (mimeType === "application/pdf" ? "PDF" : "Image")

/** URL signée reçue de l'API : absolue (R2) ou relative à l'API (stockage local de développement). */
export const resolveDownloadUrl = (url: string): string => {
  if (/^https?:\/\//.test(url)) return url
  const base = new URL(String(apiClient.defaults.baseURL ?? "/api/v1"), window.location.origin)
  return `${base.origin}${url}`
}

/** Ouvre le téléchargement d'une pièce jointe (URL signée de courte durée, jamais d'URL publique). */
export const openSignedDownload = (url: string): void => {
  window.open(resolveDownloadUrl(url), "_blank", "noopener")
}

/**
 * Photo du tableau : compression avant envoi (côté long 1600 px, JPEG ~0,8). Les PDF et les petites
 * images passent tels quels. En cas d'échec (navigateur ancien), le fichier d'origine est envoyé.
 */
export const compressImageForUpload = async (file: File, maxSide = 1600, quality = 0.8): Promise<{ blob: Blob; name: string }> => {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return { blob: file, name: file.name }
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size < 400 * 1024) return { blob: file, name: file.name }
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
    if (!blob) return { blob: file, name: file.name }
    return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg" }
  } catch {
    return { blob: file, name: file.name }
  }
}

/**
 * Dictée vocale (Web Speech API) : la reconnaissance de Chrome passe par un service en ligne
 * et le micro n'est accessible qu'en contexte sécurisé (HTTPS ou localhost). Motif bloquant
 * à annoncer avant de démarrer, ou null si la dictée peut être lancée.
 */
export const dictationBlocker = ({ secureContext, online }: { secureContext: boolean; online: boolean }): string | null => {
  if (!secureContext) return "La dictée vocale demande une adresse sécurisée (https). Ouvrez IvoirEdu par son adresse https, ou tapez le texte."
  if (!online) return "La dictée vocale a besoin d’internet. Tapez le texte : il est gardé sur ce téléphone."
  return null
}

/** Message selon le code d'erreur de la reconnaissance ; null = arrêt demandé, sans message. */
export const dictationErrorMessage = (code: string | undefined): string | null => {
  switch (code) {
    case "aborted": return null
    case "not-allowed":
    case "service-not-allowed": return "Le micro est bloqué pour IvoirEdu. Autorisez-le dans les réglages du navigateur (icône à gauche de l’adresse), puis réessayez."
    case "no-speech": return "Aucune parole entendue. Touchez le micro puis parlez tout de suite."
    case "audio-capture": return "Aucun micro détecté sur cet appareil."
    case "network": return "La dictée vocale a besoin d’internet. Vérifiez la connexion puis réessayez."
    case "language-not-supported": return "La dictée en français n’est pas disponible sur ce navigateur."
    default: return "La dictée s’est arrêtée. Réessayez ou tapez le texte."
  }
}

/**
 * Étapes d'avancement d'une séance (direction). « Rappel envoyé » n'est montré que s'il a eu lieu, ou tant que
 * la séance n'est pas rédigée (il reste alors une suite possible) : un professeur à jour n'a pas d'étape vide.
 */
export function sessionSteps(steps: LessonLogDetail["steps"]): Array<{ label: string; done: boolean }> {
  return [
    { label: "Séance tenue", done: steps.held },
    ...(steps.reminderSent || !steps.written ? [{ label: "Rappel envoyé", done: steps.reminderSent }] : []),
    { label: "Rédigée", done: steps.written },
    { label: "Publiée", done: steps.published },
  ]
}

/** Note spontanée lisible : « 15/20 » ou « +1 pt », « −2 pts ». */
export function spontaneousGradeLabel(grade: Pick<LessonSpontaneousGrade, "kind" | "score" | "maxScore" | "points">): string {
  if (grade.kind === "bonus") return describePointsAdjustment(grade.points ?? 0).text
  return `${formatScoreFr(grade.score ?? 0)}/${formatScoreFr(grade.maxScore ?? 20)}`
}

/**
 * Ligne « Cahier de textes » de l'espace professeur : ce qui reste à faire (séances à rédiger, corrections
 * demandées par la direction). `null` quand tout est à jour : l'accueil n'affiche alors pas d'alerte.
 */
export function teacherLessonLogAlert(summary: { toWrite: number; late: number; corrections?: number }): { label: string; tone: "danger" | "warning" } | null {
  const corrections = summary.corrections ?? 0
  if (summary.toWrite === 0 && corrections === 0) return null
  const parts = [
    summary.toWrite > 0 ? `${summary.toWrite} à rédiger` : null,
    corrections > 0 ? `${corrections} correction${corrections > 1 ? "s" : ""} demandée${corrections > 1 ? "s" : ""}` : null,
  ].filter((part): part is string => part !== null)
  return { label: parts.join(" · "), tone: summary.late > 0 || corrections > 0 ? "danger" : "warning" }
}
