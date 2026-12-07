import { z } from "zod"
import { apiClient } from "@/shared/api/client"
import { buildTenantContextHeaders } from "@/shared/tenancy/tenant-host"
import { axiosErrorOf, userMessageOf } from "@/shared/api/api-error"

const parseApiError = (error: unknown, fallback: string): string => {
  const original = axiosErrorOf(error)
  if (original) {
    const status = original.response?.status
    const code = (original.response?.data as { code?: string } | undefined)?.code
    if (status === 401) return "Numéro ou mot de passe incorrect."
    if (status === 403 && code === "SUBSCRIPTION_EXPIRED")
      return "Votre abonnement a expiré. Contactez l'établissement pour renouveler."
    if (status === 403 && code === "SERVICE_NOT_AVAILABLE")
      return "Ce service n'est pas disponible pour votre école."
    if (status === 403 && code === "PASSWORD_CHANGE_REQUIRED")
      return "Vous devez modifier votre mot de passe temporaire."
  }
  return userMessageOf(error, fallback)
}

export type ParentStudent = {
  id: string
  first_name: string
  last_name: string
  class_name: string
}

export type ParentNotification = {
  id: string
  type: "payment_reminder" | "evaluation.planifiee" | "notes.disponibles" | "cahier.publie" | "daily_summary"
  message: string
  /** Fil pédagogique : texte court (jamais de valeur de note) et écran cible. */
  body?: string | null
  link?: string | null
  createdAt: string
  readAt: string | null
  studentId: string | null
  studentName: string | null
}

export type ParentScheduleSlot = {
  time: string
  subject: string
  subjectDisplay: string
  teacher: string
  room: string
  status: ParentSlotStatus
  /** Devoirs programmés sur ce cours. */
  evaluations?: Array<{ id: string; label: string }>
}

/**
 * Statut d'un cours pour l'élève. Rien n'est présumé : sans appel, le cours
 * est « non assuré » (professeur absent) ou « appel non fait », jamais
 * « présent ». `unknown` reste accepté pour les réponses mises en cache
 * avant cette règle.
 */
export const PARENT_SLOT_STATUSES = ["present", "absent", "excused", "upcoming", "not_held", "not_recorded", "unknown"] as const
export type ParentSlotStatus = (typeof PARENT_SLOT_STATUSES)[number]

export type ParentScheduleDay = {
  day: string
  slots: ParentScheduleSlot[]
  /** Devoirs du jour sans cours correspondant à l'emploi du temps. */
  evaluations?: Array<{ id: string; label: string; subject: string }>
}

export type ParentScheduleResponse = {
  week_label: string
  days: ParentScheduleDay[]
}

const ParentScheduleResponseSchema = z.object({
  week_label: z.string(),
  days: z.array(z.object({
    day: z.string(),
    slots: z.array(z.object({
      time: z.string(),
      subject: z.string(),
      subjectDisplay: z.string().optional(),
      teacher: z.string(),
      room: z.string(),
      status: z.enum(PARENT_SLOT_STATUSES),
      // Absent des réponses mises en cache avant l'affichage des devoirs.
      evaluations: z.array(z.object({ id: z.string(), label: z.string() })).default([]),
    })),
    evaluations: z.array(z.object({ id: z.string(), label: z.string(), subject: z.string() })).default([]),
  })),
})

export type ParentAbsenceRow = {
  date: string
  time_label: string
  subject: string
  teacher_name: string
  room_name: string
  /** `excused` = absence justifiée. Absent des anciennes réponses en cache : non justifiée. */
  status?: "absent" | "excused"
  excuse_reason?: string | null
}

export type ParentStats = {
  absences_this_week: number
  /** Absences non justifiées du mois. */
  absences_this_month: number
  /** Absences justifiées du mois (comptées dans le taux d'absence). */
  excused_this_month?: number
  /** Cours du mois où l'appel de l'élève a été fait. */
  recorded_sessions_month?: number
  /** Présent / cours avec appel ; null sans aucun appel ce mois. */
  attendance_rate_month: number | null
  /** (Absent + justifié) / cours avec appel ; null sans aucun appel ce mois. */
  absence_rate_month: number | null
  /** Absences non justifiées depuis la rentrée de l'année scolaire de l'élève. */
  total_absences_year: number
}

export type ParentSubscriptionStatus = {
  status: "active" | "expired" | "cancelled"
  starts_at: string
  ends_at: string
  days_remaining: number
  student_count: number
  monthly_amount_fcfa: number
  total_amount_fcfa: number
  duration_months: number
  auto_renew_alert: boolean
}

/** Statut par enfant : une ligne d'abonnement par enfant (revue Alertes Parents, 14/11). */
export type ParentChildSubscription = {
  student_id: string
  student_name: string
  status: "active" | "expired" | "cancelled"
  ends_at: string
  days_remaining: number
}

export type ParentSubscriptionStatusResponse = {
  subscription: ParentSubscriptionStatus | null
  children?: ParentChildSubscription[]
  offer: {
    available: boolean
    unit_price_fcfa: number | null
    billing: "per_child_per_month"
  }
}

export const parentLogin = async (payload: { phone: string; password: string }) => {
  try {
    const response = await apiClient.post<{
      accessToken: string
      refreshToken?: string
      tokenType: "Bearer"
      expiresIn: string
      user: {
        id: string
        role: "parent"
        phone: string
        fullName?: string
        email?: string
        studentIds: string[]
        mustChangePassword: boolean
      }
    }>(
      "/auth/login/parent",
      payload,
      {
        headers: buildTenantContextHeaders(),
      }
    ) 
    return response.data
  } catch (error) {
    throw new Error(parseApiError(error, "Vérifiez votre connexion internet et réessayez."))
  }
}

export const listParentStudents = async (): Promise<ParentStudent[]> => {
  const response = await apiClient.get<{ data: ParentStudent[] }>("/parent/students")
  return response.data.data
}

export const listParentNotifications = async (): Promise<{
  notifications: ParentNotification[]
  unreadCount: number
}> => {
  const response = await apiClient.get<{ notifications: ParentNotification[]; unreadCount: number }>("/parent/notifications")
  return response.data
}

export const markParentNotificationRead = async (notificationId: string): Promise<void> => {
  await apiClient.patch(`/parent/notifications/${notificationId}/read`)
}

export const markAllParentNotificationsRead = async (): Promise<void> => {
  await apiClient.patch("/parent/notifications/read-all")
}

export const getParentSchedule = async (studentId: string, week: string): Promise<ParentScheduleResponse> => {
  const response = await apiClient.get(`/parent/students/${studentId}/schedule`, {
    params: { week },
  })
  const parsed = ParentScheduleResponseSchema.parse(response.data)
  return {
    week_label: parsed.week_label,
    days: parsed.days.map((day) => ({
      day: day.day,
      slots: day.slots.map((slot) => ({ ...slot, subjectDisplay: slot.subjectDisplay || slot.subject })),
      evaluations: day.evaluations,
    })),
  }
}

export type ParentUpcomingEvaluation = {
  id: string
  label: string
  subject: string
  date: string
  startTime: string | null
  endTime: string | null
}

export const getParentUpcomingEvaluations = async (studentId: string): Promise<ParentUpcomingEvaluation[]> => {
  const response = await apiClient.get<{ data: ParentUpcomingEvaluation[] }>(`/parent/students/${studentId}/evaluations/upcoming`)
  return response.data.data
}

export const getParentAbsences = async (studentId: string, month: string): Promise<ParentAbsenceRow[]> => {
  const response = await apiClient.get<{ data: ParentAbsenceRow[] }>(`/parent/students/${studentId}/absences`, {
    params: { month },
  })
  return response.data.data
}

export const getParentStats = async (studentId: string): Promise<ParentStats> => {
  const response = await apiClient.get<ParentStats>(`/parent/students/${studentId}/stats`)
  return response.data
}

export const getParentSubscriptionStatus = async (): Promise<ParentSubscriptionStatusResponse> => {
  const response = await apiClient.get<ParentSubscriptionStatusResponse>("/parent/subscription/status")
  return response.data
}

export const changeParentPassword = async (payload: {
  current_password: string
  new_password: string
}): Promise<void> => {
  try {
    await apiClient.post("/parent/auth/change-password", payload)
  } catch (error) {
    throw new Error(parseApiError(error, "Impossible de modifier votre mot de passe."))
  }
}

export const fetchParentSchoolInfo = async (): Promise<{ name: string }> => {
  const response = await apiClient.get<{ name?: string }>("/school/public-info", {
    headers: buildTenantContextHeaders(),
  })
  return { name: response.data.name ?? "Votre école" }
}

export type ParentSchoolConfig = {
  /** UUID de l'année active (endpoints finance). */
  activeSchoolYear: string | null
  /** Bornes de l'année active, au format AAAA-MM-JJ. */
  activeSchoolYearStartDate: string | null
  activeSchoolYearEndDate: string | null
}

export const fetchParentSchoolConfig = async (): Promise<ParentSchoolConfig> => {
  const response = await apiClient.get<Partial<ParentSchoolConfig>>("/parent/school-config")
  return {
    activeSchoolYear: response.data.activeSchoolYear ?? null,
    activeSchoolYearStartDate: response.data.activeSchoolYearStartDate ?? null,
    activeSchoolYearEndDate: response.data.activeSchoolYearEndDate ?? null,
  }
}

// ── Bulletins publiés (Tâche 5e) ────────────────────────────────────────────

export type ParentReportCardSummary = {
  id: string
  periodLabel: string
  schoolYearId: string
  schoolYearLabel: string
  generalAverage: number
  /** Moyenne générale annuelle (bulletin de dernière période uniquement, sinon null). */
  annualAverage?: number | null
  /** Décision de fin d'année (bulletin de dernière période uniquement, sinon null). */
  yearEndDecision?: "promoted" | "repeat" | "expelled" | null
  rank: number
  /** Rang partagé avec un autre élève de la classe (« ex æquo »). */
  rankTied?: boolean
  classHeadcount: number
  publishedAt: string
}

export type ParentReportCardsResponse = {
  reportCards: ParentReportCardSummary[]
  availableSchoolYears: Array<{ id: string; label: string }>
  inRevision: boolean
}

export type ParentGradeEvaluation = {
  id: string
  label: string
  date: string | null
  type: "scheduled" | "spontaneous"
  coefficient: number
  score: number
  maxScore: number
  /** Justificatif du professeur : fourni uniquement pour une note spontanée sur 20. */
  reason?: string
  /** Note retenue quand des bonus / malus s'appliquent à ce devoir. */
  retainedScore?: number
}

/**
 * Bonus / malus donné en cours : `applied` sur la note du devoir `evaluationId`, `pending` en attente
 * du prochain devoir, `average` ancienne note spontanée ajoutée à la moyenne.
 */
export type ParentGradeAdjustment = {
  id: string
  date: string
  points: number
  reason: string
  status: "applied" | "pending" | "average"
  evaluationId: string | null
}

export type ParentGradeSubject = {
  id: string
  name: string
  average: number | null
  evaluations: ParentGradeEvaluation[]
  adjustments: ParentGradeAdjustment[]
}

export type ParentGradesResponse = {
  schoolYear: { id: string; label: string }
  periods: Array<{ id: string; label: string; isCurrent: boolean; isFuture: boolean }>
  selectedGradingPeriodId: string | null
  subjects: ParentGradeSubject[]
  conductGrade: number | null
  resultsInRevision: boolean
}

const ParentGradesResponseSchema = z.object({
  schoolYear: z.object({ id: z.string().uuid(), label: z.string() }),
  periods: z.array(z.object({
    id: z.string().uuid(),
    label: z.string(),
    isCurrent: z.boolean(),
    // Réponses en cache d'une version antérieure : sans le champ, la période n'est pas grisée.
    isFuture: z.boolean().default(false),
  })),
  selectedGradingPeriodId: z.string().uuid().nullable(),
  subjects: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    average: z.number().nullable(),
    evaluations: z.array(z.object({
      id: z.string().uuid(),
      label: z.string(),
      date: z.string().nullable(),
      type: z.enum(["scheduled", "spontaneous"]),
      coefficient: z.number(),
      score: z.number(),
      maxScore: z.number(),
      reason: z.string().optional(),
      retainedScore: z.number().optional(),
    })),
    adjustments: z.array(z.object({
      id: z.string().uuid(),
      date: z.string(),
      points: z.number(),
      reason: z.string(),
      status: z.enum(["applied", "pending", "average"]),
      evaluationId: z.string().uuid().nullable(),
    })).default([]),
  })),
  conductGrade: z.number().nullable(),
  resultsInRevision: z.boolean(),
})

export const getParentGrades = async (
  studentId: string,
  gradingPeriodId?: string,
): Promise<ParentGradesResponse> => {
  const response = await apiClient.get<unknown>(
    `/parent/students/${studentId}/grades`,
    { params: gradingPeriodId ? { gradingPeriodId } : undefined },
  )
  return ParentGradesResponseSchema.parse(response.data)
}

export const listParentReportCards = async (studentId: string, schoolYearId?: string): Promise<ParentReportCardsResponse> => {
  const response = await apiClient.get<ParentReportCardsResponse>(
    `/parent/students/${studentId}/report-cards`,
    { params: schoolYearId ? { schoolYearId } : undefined },
  )
  return response.data
}

export const requestParentReportCardPdf = async (
  studentId: string,
  cardId: string,
): Promise<string> => {
  const response = await apiClient.post<{ jobId: string }>(
    `/parent/students/${studentId}/report-cards/${cardId}/pdf`,
  )
  return response.data.jobId
}

// ── Vue d'ensemble enrichie (17b) ───────────────────────────────────────────

export type ParentFinancialPreview = {
  status: "up_to_date" | "late"
  daysLate: number | null
  totalPaid: number
  totalDueYear: number
  remainingDue: number
  lastComputedAt: string
}

export type ParentLatestReportCard = {
  id: string
  periodLabel: string
  schoolYearLabel: string
  generalAverage: number
  /** Moyenne générale annuelle (bulletin de dernière période uniquement, sinon null). */
  annualAverage?: number | null
  /** Décision de fin d'année (bulletin de dernière période uniquement, sinon null). */
  yearEndDecision?: "promoted" | "repeat" | "expelled" | null
  rank: number
  /** Rang partagé avec un autre élève de la classe (« ex æquo »). */
  rankTied?: boolean
  classHeadcount: number
  publishedAt: string
}

export type ParentOverview = {
  financial: ParentFinancialPreview | null
  latestPublishedReportCard: ParentLatestReportCard | null
}

export const getParentOverview = async (studentId: string): Promise<ParentOverview> => {
  const response = await apiClient.get<ParentOverview>(`/parent/students/${studentId}/overview`)
  return response.data
}
