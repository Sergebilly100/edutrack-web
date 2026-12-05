/**
 * État d'une période de notation vu d'une classe. Une réclamation qui rouvre des bulletins déjà générés
 * ne rouvre pas la période : la classe concernée passe « en correction », les autres restent finalisées.
 */
export type PeriodStateInput = {
  isCompleted: boolean
  isClosed?: boolean
  notesEntryOpen: boolean
  conductReviewOpen: boolean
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
  if (period.notesEntryOpen) return " · en cours"
  if (period.conductReviewOpen) return " · en revue"
  if (period.isClosed || period.isCompleted) return " · finalisée"
  return " · à venir"
}

/** Mot à employer dans une phrase (« ce trimestre ») d'après le libellé choisi par l'école. */
export const periodNoun = (label = ""): "trimestre" | "semestre" | "période" => {
  if (/semestre/i.test(label)) return "semestre"
  return /trimestre/i.test(label) ? "trimestre" : "période"
}
