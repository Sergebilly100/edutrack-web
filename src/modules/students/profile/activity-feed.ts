import type { Payment } from "@/modules/finance/finance.api"
import type { StudentAbsenceRecord, StudentDossierEvent, StudentReportCardSummary } from "@/modules/students/students.api"
import { formatAverage, formatSlotRange, formatWeekdayDate, paymentMethodLabel } from "@/modules/students/profile/profile.helpers"
import { formatStudentRankWithHeadcount } from "@/shared/lib/format-student-rank"
import { previewItems } from "@/shared/lib/preview-list"
import { formatFcfa } from "@/shared/utils/formatting"

export type ActivityCategory = "schooling" | "absences" | "payments" | "documents"
export type ActivityKind = "enrollment" | "absence" | "report_card" | "payment" | "document"

export type ActivityItem = {
  id: string
  kind: ActivityKind
  category: ActivityCategory
  /** AAAA-MM-JJ : sert au tri et au regroupement par mois. */
  date: string
  title: string
  subtitle: string | null
  badge: { tone: "danger" | "success" | "neutral"; label: string } | null
  action: { type: "receipt"; paymentId: string } | { type: "tab"; tab: "report-cards" | "payments" | "documents" } | null
}

export type ActivityFeedInput = {
  dossierEvents: readonly StudentDossierEvent[]
  absences: readonly StudentAbsenceRecord[]
  /** Salle par identifiant d'absence, quand elle est connue. */
  roomByAbsenceId?: ReadonlyMap<string, string | null>
  /** undefined = source non autorisée ou non chargée : on retombe sur les événements du dossier. */
  payments?: readonly Payment[]
  reportCards?: readonly StudentReportCardSummary[]
  canDownloadReceipt: boolean
}

const categoryOf: Record<StudentDossierEvent["type"], ActivityCategory> = {
  enrollment: "schooling",
  report_card: "schooling",
  payment: "payments",
  document: "documents",
}

/**
 * Événements du dossier retenus pour l'année affichée. Les pièces (type « document ») appartiennent à
 * l'élève, pas à une année : l'API les renvoie sans année. Filtrer strictement sur l'année les masquait
 * toutes. Profil de l'année en cours (`documentRange` null) : toutes les pièces. Année archivée : celles
 * dont la date tombe dans l'année.
 */
export function filterDossierEventsForYear(
  events: readonly StudentDossierEvent[],
  yearId: string | null | undefined,
  documentRange: { from: string; to: string } | null,
): StudentDossierEvent[] {
  if (!yearId) return [...events]
  return events.filter((event) => {
    if (event.schoolYearId === yearId) return true
    if (event.type !== "document" || event.schoolYearId) return false
    if (!documentRange) return true
    const day = event.date.slice(0, 10)
    return day >= documentRange.from && day <= documentRange.to
  })
}

export function buildActivityFeed(input: ActivityFeedInput): ActivityItem[] {
  const items: ActivityItem[] = []

  input.dossierEvents.forEach((event, index) => {
    if (event.type === "payment" && input.payments) return
    if (event.type === "report_card" && input.reportCards) return
    items.push({
      id: `dossier-${event.type}-${event.date}-${index}`,
      kind: event.type,
      category: categoryOf[event.type],
      date: event.date.slice(0, 10),
      title: event.label,
      subtitle: event.detail,
      badge: null,
      action: null,
    })
  })

  for (const payment of input.payments ?? []) {
    const cancelled = payment.status === "cancelled"
    const reference = payment.providerReference ?? payment.schoolReceiptReference ?? payment.receiptNumber
    items.push({
      id: `payment-${payment.id}`,
      kind: "payment",
      category: "payments",
      date: payment.paymentDate.slice(0, 10),
      title: `${cancelled ? "Paiement annulé" : "Paiement confirmé"} · ${formatFcfa(payment.amount)}`,
      subtitle: [paymentMethodLabel(payment.method), reference ? `réf. ${reference}` : null].filter(Boolean).join(" · "),
      badge: cancelled ? { tone: "neutral", label: "Annulé" } : null,
      action: !cancelled && input.canDownloadReceipt ? { type: "receipt", paymentId: payment.id } : null,
    })
  }

  for (const card of input.reportCards ?? []) {
    const rank = formatStudentRankWithHeadcount(card.rank, card.classHeadcount, card.rankTied)
    items.push({
      id: `report-card-${card.id}`,
      kind: "report_card",
      category: "schooling",
      date: card.publishedAt.slice(0, 10),
      title: `Bulletin publié · ${card.periodLabel}`,
      subtitle: `Moyenne ${formatAverage(card.generalAverage)}/20${rank ? ` · rang ${rank}` : ""}`,
      badge: null,
      action: { type: "tab", tab: "report-cards" },
    })
  }

  for (const absence of input.absences) {
    const excused = absence.status === "excused"
    const room = input.roomByAbsenceId?.get(absence.id)
    const slot = formatSlotRange(absence.startTime, absence.endTime)
    items.push({
      id: `absence-${absence.id}`,
      kind: "absence",
      category: "absences",
      date: absence.date,
      title: `${excused ? "Absence justifiée" : "Absence"} · ${absence.subject}`,
      subtitle: [
        formatWeekdayDate(absence.date).replace(/^./, (letter) => letter.toUpperCase()),
        slot || null,
        absence.teacherName ? `Prof. ${absence.teacherName}` : null,
        room ? `Salle ${room}` : null,
        excused && absence.excuseReason ? `Motif : ${absence.excuseReason}` : null,
      ].filter(Boolean).join(" · "),
      badge: excused ? { tone: "success", label: "Justifié" } : { tone: "danger", label: "Absent" },
      action: null,
    })
  }

  return items.sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id))
}

export type TodoItem = {
  id: string
  tone: "warning" | "neutral"
  title: string
  detail: string | null
  actionLabel: string
  tab: "payments" | "absences" | "documents"
}

export const MAX_TODO_ABSENCES = 3

/** « À traiter » : uniquement ce qui demande réellement une action, rien d'inventé. */
export function buildTodoItems(input: {
  overdueAmount: number | null
  unexcusedAbsences: readonly StudentAbsenceRecord[]
  missingDocuments: readonly string[]
}): TodoItem[] {
  const todos: TodoItem[] = []
  if (input.overdueAmount !== null && input.overdueAmount > 0) {
    todos.push({
      id: "overdue",
      tone: "warning",
      title: `Solde de ${formatFcfa(input.overdueAmount)}`,
      detail: "Échéance en retard",
      actionLabel: "Voir les paiements",
      tab: "payments",
    })
  }
  const recent = [...input.unexcusedAbsences].sort((left, right) => right.date.localeCompare(left.date))
  for (const absence of recent.slice(0, MAX_TODO_ABSENCES)) {
    todos.push({
      id: `absence-${absence.id}`,
      tone: "neutral",
      title: `Absence du ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${absence.date}T00:00:00Z`))} non justifiée`,
      detail: [absence.subject, formatSlotRange(absence.startTime, absence.endTime) || null].filter(Boolean).join(" · "),
      actionLabel: "Voir les absences",
      tab: "absences",
    })
  }
  if (recent.length > MAX_TODO_ABSENCES) {
    todos.push({
      id: "more-absences",
      tone: "neutral",
      title: `${recent.length - MAX_TODO_ABSENCES} autre${recent.length - MAX_TODO_ABSENCES > 1 ? "s" : ""} absence${recent.length - MAX_TODO_ABSENCES > 1 ? "s" : ""} non justifiée${recent.length - MAX_TODO_ABSENCES > 1 ? "s" : ""}`,
      detail: null,
      actionLabel: "Voir les absences",
      tab: "absences",
    })
  }
  for (const [index, name] of input.missingDocuments.entries()) {
    todos.push({
      id: `document-${index}`,
      tone: "neutral",
      title: name,
      detail: "Pièce obligatoire manquante",
      actionLabel: "Ouvrir le dossier",
      tab: "documents",
    })
  }
  return todos
}

/** Mois (AAAA-MM) ayant au moins une activité, du plus récent au plus ancien : alimente le filtre par mois. */
export function activityMonths(items: readonly Pick<ActivityItem, "date">[]): string[] {
  return [...new Set(items.map((item) => item.date.slice(0, 7)))].sort((left, right) => right.localeCompare(left))
}

/** Éléments du fil affichés d'emblée : les plus récents ; le reste passe derrière « Afficher tout ». */
export const ACTIVITY_PREVIEW_COUNT = 8

/** `items` doit déjà être trié du plus récent au plus ancien (cas de `buildActivityFeed`). */
export function limitActivityItems<T>(items: readonly T[], showAll: boolean, limit = ACTIVITY_PREVIEW_COUNT): { visible: T[]; hiddenCount: number } {
  return previewItems(items, showAll, limit)
}
