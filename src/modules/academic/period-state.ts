/**
 * État d'une période de notation vu d'une classe. Une réclamation qui rouvre des bulletins déjà générés
 * ne rouvre pas la période : la classe concernée passe « en correction », les autres restent finalisées.
 */
export type PeriodStateInput = {
  isCompleted: boolean
  isClosed?: boolean
  /** Commencée, pas encore terminée, ni clôturée : calculé par le serveur. */
  isCurrent: boolean
  notesEntryOpen: boolean
  conductReviewOpen: boolean
  schoolYearStatus?: "draft" | "active" | "closed"
  closedClassIds?: string[]
  correctionClassIds?: string[]
}

export const isClassUnderCorrection = (period: Pick<PeriodStateInput, "correctionClassIds"> | undefined, classId: string): boolean =>
  Boolean(classId && period?.correctionClassIds?.includes(classId))

/** Verrouillée = clôturée pour l'école entière ou pour cette classe, sauf si une réclamation l'a rouverte. */
export const isClassClosedInPeriod = (period: PeriodStateInput | undefined, classId: string): boolean => {
  if (!period || isClassUnderCorrection(period, classId)) return false
  return period.isCompleted || Boolean(period.closedClassIds?.includes(classId))
}

/** Libellé court affiché après le nom de la période dans les listes de choix. */
export const periodStateLabel = (period: PeriodStateInput, classId = ""): string => {
  if (isClassUnderCorrection(period, classId)) return " · en correction"
  if (period.isClosed || period.isCompleted) return " · finalisée"
  if (period.schoolYearStatus === "closed") return " · année clôturée"
  if (period.conductReviewOpen) return " · en revue"
  if (period.isCurrent) return " · en cours"
  // Échue sans clôture : les notes restent révisables jusqu'aux bulletins.
  if (period.notesEntryOpen) return " · à clôturer"
  return " · à venir"
}

/** Seule une période à venir est grisée : les périodes terminées restent consultables. */
export const isPeriodSelectable = (period: PeriodStateInput): boolean =>
  period.isClosed || period.isCompleted || period.schoolYearStatus === "closed"
  || period.notesEntryOpen || period.conductReviewOpen

/** Mot à employer dans une phrase (« ce trimestre ») d'après le libellé choisi par l'école. */
export const periodNoun = (label = ""): "trimestre" | "semestre" | "période" => {
  if (/semestre/i.test(label)) return "semestre"
  return /trimestre/i.test(label) ? "trimestre" : "période"
}
