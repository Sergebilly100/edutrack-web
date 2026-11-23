import { Ban, Check, Clock3, FileCheck2, Minus, X, type LucideIcon } from "lucide-react"

import type { ParentAbsenceRow, ParentSlotStatus } from "@/modules/parent-portal/parent.api"

type SlotStatusMeta = {
  label: string
  /** Phrase complète pour les lecteurs d'écran et les infobulles. */
  description: string
  /** Icône à trait fin : dans la pastille pleine des timelines (blanche) comme dans la pastille de statut. */
  icon: LucideIcon
  dotClassName: string
  pillClassName: string
  cardClassName: string
}

const neutralCard = "border-border bg-card"

/**
 * Libellés d'un cours pour le parent : une seule source pour l'accueil et
 * l'emploi du temps. « Cours non assuré » et « Appel non fait » ne sont
 * jamais présentés comme une absence de l'enfant.
 */
export const parentSlotStatusMeta: Record<ParentSlotStatus, SlotStatusMeta> = {
  present: {
    label: "Présent",
    description: "Votre enfant était présent à ce cours.",
    icon: Check,
    dotClassName: "bg-status-present text-white",
    pillClassName: "bg-success-soft text-success-soft-foreground",
    cardClassName: "border-success-border bg-success-tint",
  },
  absent: {
    label: "Absent",
    description: "Votre enfant a été noté absent à ce cours.",
    icon: X,
    dotClassName: "bg-status-absent text-white",
    pillClassName: "bg-danger-soft text-danger-strong",
    cardClassName: "border-danger-border bg-danger-tint",
  },
  excused: {
    label: "Absence justifiée",
    description: "Absence justifiée auprès de l'école.",
    icon: FileCheck2,
    dotClassName: "bg-primary text-primary-foreground",
    pillClassName: "bg-brand-soft text-brand-strong",
    cardClassName: "border-info-border bg-info-tint",
  },
  upcoming: {
    label: "À venir",
    description: "Ce cours n'est pas encore terminé.",
    icon: Clock3,
    dotClassName: "bg-status-upcoming text-white",
    pillClassName: "bg-warning-soft text-warning-strong",
    cardClassName: neutralCard,
  },
  not_held: {
    label: "Non assuré",
    description: "Le professeur était absent : ce cours n'a pas eu lieu.",
    icon: Ban,
    dotClassName: "bg-status-neutral text-white",
    pillClassName: "bg-neutral-soft text-neutral-strong",
    cardClassName: neutralCard,
  },
  not_recorded: {
    label: "Appel non fait",
    description: "Le professeur n'a pas fait l'appel : la présence de votre enfant n'est pas connue.",
    icon: Minus,
    dotClassName: "bg-status-neutral text-white",
    pillClassName: "bg-neutral-soft text-neutral-strong",
    cardClassName: neutralCard,
  },
  unknown: {
    label: "Non renseigné",
    description: "La présence de votre enfant n'est pas connue pour ce cours.",
    icon: Minus,
    dotClassName: "bg-status-neutral text-white",
    pillClassName: "bg-neutral-soft text-neutral-strong",
    cardClassName: neutralCard,
  },
}

export type TodayStatus = "clear" | "absent" | "excused" | "upcoming" | "empty" | "not_held" | "unknown"

export const todayStatusMessage: Record<TodayStatus, string> = {
  clear: "Aucune absence sur les cours où l'appel a été fait.",
  absent: "Au moins une absence a été enregistrée aujourd'hui.",
  excused: "Une absence justifiée a été enregistrée aujourd'hui.",
  upcoming: "Les présences seront visibles après le début des cours.",
  empty: "Aucun créneau n'est programmé pour ce jour.",
  not_held: "Les cours passés n'ont pas été assurés (professeur absent).",
  unknown: "L'appel n'a pas été fait pour certains cours : la présence de votre enfant n'y est pas connue.",
}

/**
 * Synthèse du jour. Un cours non assuré ou sans appel n'est jamais résumé
 * comme une absence : on dit ce qui s'est réellement passé.
 */
export function resolveTodayStatus(statuses: readonly ParentSlotStatus[]): TodayStatus {
  if (statuses.length === 0) return "empty"
  if (statuses.includes("absent")) return "absent"
  if (statuses.includes("excused")) return "excused"
  const past = statuses.filter((status) => status !== "upcoming")
  if (past.length === 0) return "upcoming"
  if (past.every((status) => status === "not_held")) return "not_held"
  const hasUnknown = past.some((status) => status === "not_recorded" || status === "unknown")
  if (past.includes("present") && !hasUnknown) return "clear"
  return "unknown"
}

/** Absence justifiée auprès de l'école (une ligne sans statut, ancienne réponse, est non justifiée). */
export const isExcusedAbsence = (row: Pick<ParentAbsenceRow, "status">): boolean => row.status === "excused"

/** Cours où l'appel de l'élève a été fait (présent, absent ou absence justifiée). */
export const isRecordedSlotStatus = (status: ParentSlotStatus): boolean =>
  status === "present" || status === "absent" || status === "excused"
