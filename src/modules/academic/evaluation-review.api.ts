import { apiClient } from "@/shared/api/client"

export type ReviewOption = { id: string; label: string }
export type ReviewOptions = {
  schoolYears: Array<ReviewOption & { active: boolean }>
  gradingPeriods: Array<ReviewOption & { schoolYearId: string; isCurrent: boolean; notesEntryOpen: boolean; isFuture: boolean; hasEvaluations: boolean }>
  levels: ReviewOption[]
  classes: Array<ReviewOption & { levelId: string }>
  subjects: Array<ReviewOption & { levelId: string }>
  teachers: ReviewOption[]
}
export type ReviewFilters = {
  schoolYearId: string
  gradingPeriodId: string
  levelId?: string
  classId?: string
  subjectId?: string
  teacherId?: string
  studentSearch?: string
  page: number
  pageSize?: number
  sort?: "delay" | "teacher" | "class"
}
export type ReviewEvaluation = {
  id: string
  label: string
  date: string | null
  type: "scheduled" | "spontaneous"
  coefficient: number
  subject: { id: string; name: string }
  teacher: { id: string; name: string; matricule: string | null }
  class: { id: string; name: string }
  level: { id: string; name: string }
  period: { id: string; name: string }
  notes: Array<{ studentId: string; studentName: string; studentMatricule: string | null; score: number | null; maxScore: number | null; comment: string | null }>
  expectedCount: number
  enteredCount: number
  lastReminderAt: string | null
  /** Même règle que la saisie du professeur : `upcoming` pas encore eu lieu, `not_held` à reprogrammer. */
  gradeEntry?: { state: "open" | "upcoming" | "not_held"; opensAt: string | null }
}
export type ReviewResult = {
  items: ReviewEvaluation[]
  /** `scored` = notes chiffrées (hors Absent/Dispensé) ; `atLeastTen` = celles ≥ 10/20, selon les filtres. */
  summary: { evaluations: number; grades: number; missing: number; scored?: number; atLeastTen?: number }
  policy: { graceDays: number; lateDays: number }
  page: number
  pageSize: number
  total: number
}

export type SpontaneousReviewResult = {
  students: Array<{
    id: string
    name: string
    matricule: string | null
    subjects: Array<{
      id: string
      name: string
      /**
       * Note spontanée : `grade` = note sur 20 (`value`, `coefficient`) ; `bonus` = points signés (`value`)
       * sur un devoir (`applied`), en attente du prochain devoir (`pending`) ou anciens, sur la moyenne (`average`).
       */
      notes: Array<{
        evaluationId: string
        kind: "grade" | "bonus"
        date: string | null
        value: number
        coefficient: number | null
        status: "applied" | "pending" | "average" | null
        target: { id: string; label: string } | null
        teacher: { id: string; name: string; matricule: string | null }
        className: string
        comment: string | null
      }>
    }>
  }>
  totalStudents: number
  totalNotes: number
  page: number
  pageSize: number
}

export const fetchReviewOptions = (params: { schoolYearId?: string; gradingPeriodId?: string; levelId?: string; classId?: string; subjectId?: string }) =>
  apiClient.get<ReviewOptions>("/academic/evaluations/options", { params }).then((response) => response.data)

export const fetchEvaluationReview = (params: ReviewFilters) =>
  apiClient.get<ReviewResult>("/academic/evaluations", { params }).then((response) => response.data)

export const fetchSpontaneousReview = (params: ReviewFilters) =>
  apiClient.get<SpontaneousReviewResult>("/academic/evaluations/spontaneous", { params }).then((response) => response.data)

export const remindEvaluationTeacher = ({ evaluationId, force }: { evaluationId: string; force?: boolean }): Promise<{ lastReminderAt: string }> =>
  apiClient.post<{ lastReminderAt: string }>(`/academic/evaluations/${evaluationId}/remind`, force ? { force: true } : {}).then((response) => response.data)

export type BatchReminderResult = { sent: number; skipped: number; results: Array<{ evaluationId: string; status: "sent" | "not_found" | "not_due" | "too_soon" }> }
export const remindEvaluationsBatch = ({ evaluationIds, force }: { evaluationIds: string[]; force?: boolean }): Promise<BatchReminderResult> =>
  apiClient.post<BatchReminderResult>("/academic/evaluations/remind", { evaluationIds, ...(force ? { force: true } : {}) }).then((response) => response.data)
