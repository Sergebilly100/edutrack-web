import { apiClient } from "@/shared/api/client"

export type ClassDecisionValue = "promoted" | "repeat" | "expelled"

export type EndOfYearSchoolYear = {
  id: string
  label: string
  endDate: string
  endOfYearReviewStartDate: string
}

export type EndOfYearReviewStatus = {
  visible: boolean
  activeSchoolYear: EndOfYearSchoolYear | null
}

export type ClassDecision = {
  studentId: string
  studentFirstName: string
  studentLastName: string
  studentMatricule: string | null
  className: string
  currentLevelId: string
  currentLevelName: string
  /** Moyenne générale ANNUELLE (moyenne des périodes) : base de la décision de passage. */
  annualAverage: number | null
  /** Motif quand la moyenne annuelle n'est pas encore disponible. */
  annualAverageMissingReason?: string | null
  suggestedDecision: ClassDecisionValue | null
  finalDecision: ClassDecisionValue | null
  nextLevelId: string | null
  nextLevelName: string | null
  validatedAt: string | null
  /** Moyenne annuelle au moment de la décision (audit F2-U3-07). */
  annualAverageAtDecision?: number | null
  /** La moyenne a changé depuis la décision (réclamation) : à revoir par la direction. */
  decisionNeedsReview?: boolean
}

export type BulkClassDecisionRule = {
  finalDecision: ClassDecisionValue
  nextLevelId: string | null
}

export type BulkClassDecisionsPayload = {
  levelId?: string
  classId?: string
  threshold: number
  atOrAbove: BulkClassDecisionRule
  below: BulkClassDecisionRule
}

export type BulkClassDecisionPreviewItem = ClassDecision & {
  proposedDecision: ClassDecisionValue | null
  proposedNextLevelId: string | null
  proposedNextLevelName: string | null
  isEligible: boolean
  /** ALREADY_RE_ENROLLED : élève déjà inscrit l'année suivante, décision figée. */
  blockingReason: "ANNUAL_AVERAGE_PENDING" | "ALREADY_RE_ENROLLED" | null
}

export type BulkClassDecisionsPreview = {
  items: BulkClassDecisionPreviewItem[]
  eligibleCount: number
  pendingCount: number
  /** Élèves déjà réinscrits, écartés de la validation groupée. */
  lockedCount?: number
  canApply: boolean
}

export type LevelOption = { id: string; name: string; orderIndex: number }
export type ClassOption = { id: string; name: string; levelId: string }
export type ClassDecisionsResponse = {
  schoolYear: EndOfYearSchoolYear
  decisions: ClassDecision[]
  levels: LevelOption[]
  classes: ClassOption[]
}

export async function getEndOfYearReviewStatus(): Promise<EndOfYearReviewStatus> {
  const response = await apiClient.get<EndOfYearReviewStatus>("/class-decisions/review-status")
  return response.data
}

export async function listClassDecisions(): Promise<ClassDecisionsResponse> {
  return listFilteredClassDecisions()
}

export async function listFilteredClassDecisions(filters: { levelId?: string; classId?: string } = {}): Promise<ClassDecisionsResponse> {
  const response = await apiClient.get<ClassDecisionsResponse>("/class-decisions", { params: { level_id: filters.levelId, class_id: filters.classId } })
  return response.data
}

export async function validateClassDecision(
  studentId: string,
  payload: { finalDecision: ClassDecisionValue; nextLevelId: string | null },
): Promise<ClassDecision> {
  const response = await apiClient.patch<{ decision: ClassDecision }>(`/class-decisions/${studentId}`, payload)
  return response.data.decision
}

export async function previewBulkClassDecisions(payload: BulkClassDecisionsPayload): Promise<BulkClassDecisionsPreview> {
  const response = await apiClient.post<BulkClassDecisionsPreview>("/class-decisions/bulk-preview", payload)
  return response.data
}

export async function validateBulkClassDecisions(payload: BulkClassDecisionsPayload): Promise<BulkClassDecisionsPreview> {
  const response = await apiClient.post<BulkClassDecisionsPreview>("/class-decisions/bulk-validate", payload)
  return response.data
}
