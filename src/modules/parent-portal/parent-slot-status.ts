import { Ban, CheckCircle2, Clock3, FileCheck2, MinusCircle, XCircle } from "lucide-react"

import type { ParentAbsenceRow, ParentSlotStatus } from "@/modules/parent-portal/parent.api"

type SlotStatusMeta = {
  label: string
  /** Phrase complète pour les lecteurs d'écran et les infobulles. */
  description: string
  icon: typeof CheckCircle2
  dotClassName: string
  pillClassName: string
  cardClassName: string
}

const neutralCard = "border-border bg-muted/40"

/**
 * Libellés d'un cours pour le parent : une seule source pour l'accueil et
 * l'emploi du temps. « Cours non assuré » et « Appel non fait » ne sont
 * jamais présentés comme une absence de l'enfant.
 */
export const parentSlotStatusMeta: Record<ParentSlotStatus, SlotStatusMeta> = {
  present: {
    label: "Présent",
    description: "Votre enfant était présent à ce cours.",
    icon: CheckCircle2,
    dotClassName: "bg-emerald-600 text-emerald-50",
    pillClassName: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    cardClassName: "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30",
  },
  absent: {
    label: "Absent",
    description: "Votre enfant a été noté absent à ce cours.",
    icon: XCircle,
    dotClassName: "bg-red-600 text-red-50",
    pillClassName: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
    cardClassName: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30",
  },
  excused: {
    label: "Absence justifiée",
    description: "Absence justifiée auprès de l'école.",
    icon: FileCheck2,
    dotClassName: "bg-sky-600 text-sky-50",
    pillClassName: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
    cardClassName: "border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/30",
  },
  upcoming: {
    label: "À venir",
    description: "Ce cours n'est pas encore terminé.",
    icon: Clock3,
    dotClassName: "bg-amber-500 text-amber-950",
    pillClassName: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
    cardClassName: neutralCard,
  },
  not_held: {
    label: "Cours non assuré",
    description: "Le professeur était absent : ce cours n'a pas eu lieu. Ce n'est pas une absence de votre enfant.",
    icon: Ban,
    dotClassName: "bg-slate-500 text-slate-50",
    pillClassName: "bg-muted text-foreground",
    cardClassName: neutralCard,
  },
  not_recorded: {
    label: "Appel non fait",
    description: "Le professeur n'a pas fait l'appel : la présence de votre enfant n'est pas connue.",
    icon: MinusCircle,
    dotClassName: "bg-slate-400 text-slate-50",
    pillClassName: "bg-muted text-muted-foreground",
    cardClassName: neutralCard,
  },
  unknown: {
    label: "Non renseigné",
    description: "La présence de votre enfant n'est pas connue pour ce cours.",
    icon: MinusCircle,
    dotClassName: "bg-slate-400 text-slate-50",
    pillClassName: "bg-muted text-muted-foreground",
    cardClassName: neutralCard,
  },
}

export type TodayStatus = "clear" | "absent" | "excused" | "upcoming" | "empty" | "not_held" | "unknown"

export const todayStatusMessage: Record<TodayStatus, string> = {
  clear: "Aucune absence sur les cours où l'appel a été fait.",
  absent: "Au moins une absence a été enregistrée aujourd'hui.",
  excused: "Une absence justifiée a été enregistrée aujourd'hui.",
  upcoming: "Les présences seront visibles après le début des cours.",
  empty: "Aucun créneau n'est programmé pour cette journée.",
  not_held: "Les cours passés n'ont pas été assurés (professeur absent). Ce ne sont pas des absences de votre enfant.",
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
