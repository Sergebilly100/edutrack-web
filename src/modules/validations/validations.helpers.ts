import type {
  MissingEndScanSession,
  TeacherContractType,
  ValidationApprovalType,
  ValidationHistoryStatus,
} from "./validations.api"

export type ShortHoursHistoryFilter = "all" | "planned" | "actual"
export type GpsHistoryFilter = "all" | "approved" | "rejected"
export type EndScanStatus = "pending" | "warned" | "sanctioned" | "cancelled"

export const resolveShortHoursFilter = (
  filter: ShortHoursHistoryFilter
): { status?: ValidationHistoryStatus; approvalType?: ValidationApprovalType } => {
  if (filter === "all") return {}
  return { status: "approved", approvalType: filter }
}

export const resolveGpsFilter = (
  filter: GpsHistoryFilter
): { status?: ValidationHistoryStatus } => {
  if (filter === "all") return {}
  return { status: filter }
}

export const formatMinutes = (minutes: number | null): string => {
  if (minutes === null) return "-"
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours <= 0) return `${rest}min`
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`
}

export const formatDate = (value: string): string => {
  const parsed = new Date(`${value}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
}

export const formatTime = (value: string | null): string => {
  if (!value) return "-"
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 5)
  return parsed.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
}

export const formatFcfa = (amount: number): string =>
  `${new Intl.NumberFormat("fr-FR").format(amount)} FCFA`

export const getEndScanStatus = (session: MissingEndScanSession): EndScanStatus => {
  if (!session.endScanAction) return "pending"
  if (session.endScanActionCancelledAt) return "cancelled"
  return session.endScanAction === "warned" ? "warned" : "sanctioned"
}

// ── Impact d'une décision d'heures selon le contrat du professeur ──────────────
// Un vacataire est payé à l'heure : les heures validées entrent dans son salaire.
// Un permanent a un salaire FIXE : aucun impact financier, ses heures servent à
// l'heure réelle présentée et à l'assiduité. Les textes ne parlent donc jamais
// de salaire à propos d'un permanent.

export const isPermanentTeacher = (type: TeacherContractType): boolean => type === "permanent"

/** Montants (FCFA) pertinents seulement pour un vacataire qui a un taux horaire. */
export const showsMoneyImpact = (type: TeacherContractType, hourlyRate: number | null): boolean =>
  type === "vacataire" && hourlyRate !== null

/** Phrase d'effet d'un accord d'heures (fenêtre « Confirmer l'accord d'heures »). */
export const approveHoursImpact = (type: TeacherContractType, name: string): string =>
  isPermanentTeacher(type)
    ? `${name} est permanent(e) : son salaire fixe ne change pas. Ces heures sont enregistrées comme heures effectuées et comptent dans son assiduité.`
    : `Ces heures seront enregistrées dans le calcul du salaire de ${name} (payé à l'heure).`

/** Phrase d'effet de la validation d'une présence suspecte. */
export const approvePresenceImpact = (type: TeacherContractType): string =>
  isPermanentTeacher(type)
    ? "La présence sera comptée dans les heures effectuées et l'assiduité du professeur. Son salaire fixe ne change pas."
    : "Les heures planifiées seront comptabilisées dans le salaire après confirmation."

/** Ce que reçoit le professeur : même contenu que l'e-mail et la notification de l'application. */
export const teacherMessageHint = (type: TeacherContractType): string =>
  isPermanentTeacher(type)
    ? "Le professeur est prévenu : heures retenues et effet sur son assiduité, sans mention de salaire."
    : "Le professeur est prévenu : heures retenues et effet sur sa paie."

/** Notification après un avertissement de scan de fin. */
export const warnToastDescription = (type: TeacherContractType, reducedHours: boolean): string => {
  if (isPermanentTeacher(type)) {
    return reducedHours
      ? "Le professeur a été averti. Les heures créditées sont comptées dans son assiduité ; son salaire fixe ne change pas."
      : "Le professeur a été averti. Ses heures effectuées restent intactes."
  }
  return reducedHours
    ? "Le professeur a été averti. Le salaire reflète les heures effectivement créditées."
    : "Le professeur a été averti. Son salaire reste intact."
}

/** Notification après une sanction de scan de fin. */
export const sanctionToastDescription = (type: TeacherContractType): string =>
  isPermanentTeacher(type)
    ? "Le cours ne sera pas compté dans les heures effectuées ni dans l'assiduité. Le professeur doit se rendre à l'administration."
    : "Le cours ne sera pas comptabilisé. Le professeur doit se rendre à l'administration."
