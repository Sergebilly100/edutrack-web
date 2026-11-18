import type { StatusTone } from "@/shared/utils/status-tone"
import type { ReportCardClaim, ReportCardClaimTimelineEntry } from "./academic.api"

/**
 * Réclamations de bulletin : traduction des statuts techniques en étapes compréhensibles
 * (refonte nov. 2026). L'API garde ses 8 statuts ; l'interface n'en montre que le sens.
 */

/** Ce que la réclamation attend maintenant, du point de vue de la direction. */
export type ClaimStage =
  | "to_decide" // ouverte : la direction décide
  | "to_authorize" // bulletins publiés : autorisation exceptionnelle
  | "with_teacher" // matière rouverte : le professeur corrige ou maintient
  | "to_close" // le professeur a répondu, avant génération : la direction clôture
  | "to_regenerate" // matière revalidée : bulletins à régénérer
  | "to_publish" // bulletins régénérés : à (re)publier
  | "done" // correction terminée
  | "closed" // refusée ou annulée

/** Les trois files de la page direction. */
export type ClaimQueue = "action" | "teacher" | "done"

type ClaimLike = Pick<ReportCardClaim, "status" | "phase"> & { closed_at?: string | null }

export const claimStage = ({ status, phase, closed_at }: ClaimLike): ClaimStage => {
  switch (status) {
    case "open": return "to_decide"
    case "pending_exceptional_authorization": return "to_authorize"
    case "approved": return "with_teacher"
    case "corrected": return phase !== "before" ? "to_regenerate" : closed_at ? "done" : "to_close"
    case "regenerated": return "to_publish"
    case "republished": return "done"
    default: return "closed"
  }
}

export const claimQueue = (claim: ClaimLike): ClaimQueue => {
  const stage = claimStage(claim)
  if (stage === "with_teacher") return "teacher"
  if (stage === "done" || stage === "closed") return "done"
  return "action"
}

export const CLAIM_QUEUES: Array<{ key: ClaimQueue; label: string; empty: string }> = [
  { key: "action", label: "À traiter", empty: "Aucune réclamation n’attend la direction." },
  { key: "teacher", label: "Chez le professeur", empty: "Aucune correction en cours chez un professeur." },
  { key: "done", label: "Terminées", empty: "Aucune réclamation terminée pour ces filtres." },
]

export const CLAIM_STAGE_BADGE: Record<ClaimStage, { label: string; tone: StatusTone }> = {
  to_decide: { label: "À décider", tone: "warning" },
  to_authorize: { label: "Autorisation requise", tone: "warning" },
  with_teacher: { label: "Chez le professeur", tone: "info" },
  to_close: { label: "À clôturer", tone: "warning" },
  to_regenerate: { label: "Bulletins à régénérer", tone: "warning" },
  to_publish: { label: "Bulletins à publier", tone: "warning" },
  done: { label: "Terminée", tone: "success" },
  closed: { label: "Close sans suite", tone: "neutral" },
}

/** Libellé de clôture précis pour une réclamation refusée ou annulée. */
export const closedLabel = (claim: Pick<ReportCardClaim, "status">): string =>
  claim.status === "cancelled" ? "Annulée" : "Refusée"

/**
 * Étapes de la frise. Avant génération des bulletins, la correction s'arrête à la revalidation ;
 * après génération, il faut régénérer puis publier les bulletins de toute la classe.
 */
export const claimSteps = (claim: ClaimLike): Array<{ label: string; state: "done" | "current" | "todo" }> => {
  const labels = claim.phase === "before" || claim.phase === null
    ? ["Signalée", "Chez le professeur", "Corrigée", "Clôturée"]
    : ["Signalée", "Chez le professeur", "Corrigée", "Régénérée", "Publiée"]
  const reached: Record<ClaimStage, number> = {
    to_decide: 0, to_authorize: 0, with_teacher: 1, to_close: 3, to_regenerate: 3, to_publish: 4, done: labels.length, closed: 0,
  }
  const current = reached[claimStage(claim)]
  return labels.map((label, index) => ({
    label,
    state: index < current ? "done" : index === current ? "current" : "todo",
  }))
}

/** Phrase d'explication de l'étape, pour l'en-tête du détail. */
export const claimStageHint = (claim: ReportCardClaim): string => {
  const teachers = claim.teacher_names.length ? claim.teacher_names.join(", ") : "le professeur de la matière"
  switch (claimStage(claim)) {
    case "to_decide": return "Décidez si la matière doit être rouverte pour vérification."
    case "to_authorize": return "Les bulletins de la classe sont publiés. Les rouvrir les retire du portail parent jusqu’à la nouvelle publication."
    case "with_teacher": return `${teachers} a été prévenu. La réclamation avance dès qu’il corrige ou maintient la note.`
    case "to_close": return claim.teacher_outcome === "grade_maintained"
      ? "Le professeur a vérifié et maintient la note. Lisez sa réponse, puis clôturez la réclamation."
      : "Le professeur a corrigé la note et revalidé ses moyennes. Vérifiez, puis clôturez la réclamation."
    case "to_regenerate": return "La matière est revalidée. Régénérez les bulletins de la classe pour intégrer la correction."
    case "to_publish": return "Les bulletins sont régénérés. Publiez-les pour que les parents voient la nouvelle version."
    case "done": return claim.teacher_outcome === "grade_maintained"
      ? "Le professeur a vérifié et maintenu la note. La réclamation est terminée."
      : "La correction est faite et les moyennes sont revalidées."
    case "closed": return claim.status === "cancelled" ? "La réclamation a été annulée avant d’être envoyée au professeur." : "La direction a refusé la réclamation."
  }
}

// ── Historique lisible ──────────────────────────────────────────────────────

type GradeValue = { score?: number | null; maxScore?: number | null; comment?: string | null }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const formatScore = (value: unknown): string | null => {
  if (!isRecord(value)) return null
  const { score, maxScore } = value as GradeValue
  if (score === null || score === undefined) return null
  return `${String(score).replace(".", ",")}/${maxScore ?? 20}`
}

const formatPoints = (value: unknown): string | null => {
  if (!isRecord(value) || value.points === undefined || value.points === null) return null
  const points = Number(value.points)
  if (Number.isNaN(points)) return null
  return `${points > 0 ? "+" : ""}${String(points).replace(".", ",")} pt${Math.abs(points) > 1 ? "s" : ""}`
}

const textOf = (value: unknown, key: string): string | null =>
  isRecord(value) && typeof value[key] === "string" && value[key] ? String(value[key]) : null

export type ClaimTimelineItem = {
  id: string
  title: string
  detail: string | null
  actor: string | null
  at: string
  tone: StatusTone
}

/**
 * Une ligne d'historique en français, sans identifiant ni code technique. Les étapes internes
 * redondantes (recalcul, passage « corrigée ») ne sont pas montrées : l'étape métier les résume.
 */
export const describeTimelineEntry = (entry: ReportCardClaimTimelineEntry): ClaimTimelineItem | null => {
  const base = { id: entry.id, actor: entry.actor_name, at: entry.created_at }
  const who = [entry.student_name, entry.evaluation_label].filter(Boolean).join(" · ")
  switch (entry.operation) {
    case "claim_created":
      return { ...base, title: "Réclamation signalée", detail: textOf(entry.new_value, "reason"), tone: "neutral" }
    case "claim_approved":
      return { ...base, title: "Envoyée au professeur", detail: null, tone: "info" }
    case "claim_refused":
      return { ...base, title: "Réclamation refusée", detail: textOf(entry.new_value, "reason"), tone: "danger" }
    case "claim_closed":
      return { ...base, title: "Réclamation clôturée", detail: null, tone: "success" }
    case "claim_cancelled":
      return { ...base, title: "Réclamation annulée", detail: null, tone: "neutral" }
    case "correction_opened":
      return { ...base, title: "Saisie des notes rouverte", detail: null, tone: "info" }
    case "grade_created": {
      const after = formatScore(entry.new_value)
      return { ...base, title: "Note ajoutée", detail: [who, after].filter(Boolean).join(" : ") || null, tone: "info" }
    }
    case "grade_updated": {
      const before = formatScore(entry.old_value)
      const after = formatScore(entry.new_value)
      const change = before && after && before !== after ? `${before} → ${after}` : after ? `${after} (inchangée)` : null
      const comment = textOf(entry.new_value, "comment")
      const detail = [[who, change].filter(Boolean).join(" : "), comment ? `« ${comment} »` : null].filter(Boolean).join(" ")
      return { ...base, title: before && after && before !== after ? "Note modifiée" : "Note revue", detail: detail || null, tone: "info" }
    }
    case "grade_deleted":
      return { ...base, title: "Note retirée", detail: [who, formatScore(entry.old_value)].filter(Boolean).join(" : ") || null, tone: "warning" }
    case "evaluation_created":
      return { ...base, title: "Évaluation ajoutée", detail: entry.evaluation_label, tone: "info" }
    case "evaluation_updated":
      return { ...base, title: "Évaluation modifiée", detail: entry.evaluation_label, tone: "info" }
    case "evaluation_deleted":
      return { ...base, title: "Évaluation supprimée", detail: entry.evaluation_label, tone: "warning" }
    case "adjustment_created":
    case "adjustment_attached":
      return { ...base, title: "Bonus / malus", detail: [entry.student_name, formatPoints(entry.new_value)].filter(Boolean).join(" : ") || null, tone: "info" }
    case "adjustment_cancelled":
      return { ...base, title: "Bonus / malus annulé", detail: [entry.student_name, formatPoints(entry.old_value)].filter(Boolean).join(" : ") || null, tone: "warning" }
    case "teacher_responded": {
      const maintained = textOf(entry.new_value, "outcome") === "grade_maintained"
      return { ...base, title: maintained ? "Note maintenue par le professeur" : "Note corrigée par le professeur",
        detail: textOf(entry.new_value, "comment"), tone: maintained ? "neutral" : "success" }
    }
    case "averages_validated":
      return { ...base, title: "Moyennes revalidées", detail: null, tone: "success" }
    case "cards_regenerated":
      return { ...base, title: "Bulletins régénérés", detail: null, tone: "info" }
    case "cards_republished":
      return { ...base, title: "Bulletins publiés", detail: "Les parents voient la nouvelle version.", tone: "success" }
    default:
      // averages_recalculated, claim_corrected, adjustments_attached : étapes internes.
      return null
  }
}

export const describeTimeline = (entries: ReadonlyArray<ReportCardClaimTimelineEntry>): ClaimTimelineItem[] =>
  entries.map(describeTimelineEntry).filter((item): item is ClaimTimelineItem => item !== null)

export const claimTargetLabel = (claim: Pick<ReportCardClaim, "student_name">): string =>
  claim.student_name ?? "Toute la classe"

/**
 * État d'une réclamation vu par le professeur (statut renvoyé par les écrans Notes et Moyennes).
 * Seul « approved » attend quelque chose de lui ; ensuite il suit l'avancement sans rien à faire.
 */
export const teacherClaimStatusLabel = (status: string): string => {
  switch (status) {
    case "approved": return "correction demandée par la direction (voir en haut de page)"
    case "corrected": return "votre réponse est envoyée à la direction"
    case "regenerated": return "bulletins régénérés, publication en cours"
    default: return "à l’étude par la direction"
  }
}
