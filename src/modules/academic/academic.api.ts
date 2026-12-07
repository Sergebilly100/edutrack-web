import { apiClient as api } from "@/shared/api/client"
import { asBoolean, asNumber, asString, isRecord } from "@/shared/utils/parsers"

export type SchoolYearStatus = "draft" | "active" | "closed"

export type SchoolYear = {
  id: string
  label: string
  startDate: string
  endDate: string
  endOfYearReviewStartDate: string
  gradingPeriodType: "trimester" | "semester"
  status: SchoolYearStatus
  /** null tant que la direction n’a pas confirmé les dates proposées. */
  calendarConfirmedAt?: string | null
  createdAt: string
  updatedAt: string
}

export type Level = {
  id: string
  name: string
  orderIndex: number
  isExamClass: boolean
  createdAt: string
  updatedAt: string
}

export type SchoolClass = {
  id: string
  name: string
  /** Distinct students with a confirmed enrollment in schoolYear.id and this class. */
  studentCount: number
  isActive: boolean
  level: Pick<Level, "id" | "name" | "orderIndex">
  schoolYear: Pick<SchoolYear, "id" | "label">
  homeroomTeacher: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

export type SchoolYearReviewPayload = { endOfYearReviewStartDate: string }

export type LevelPayload = {
  name: string
  orderIndex: number
  isExamClass: boolean
}

export type ClassPayload = {
  name: string
  levelId: string
  expectedSchoolYearId?: string
  homeroomTeacherId: string | null
}

export type Subject = {
  id: string
  levelId: string
  levelName: string
  name: string
  abbreviation: string | null
  coefficient: number
}

export type SubjectPayload = {
  levelId: string
  name: string
  abbreviation?: string | null
  coefficient: number
}

export type SubjectBulkPayload = {
  name: string
  abbreviation?: string | null
  assignments: Array<{
    levelId: string
    coefficient: number
  }>
}

export type SubjectBulkUpdatePayload = {
  name: string
  abbreviation?: string | null
  assignments: Array<{
    subjectId?: string
    levelId: string
    coefficient: number
  }>
}

export type SubjectUpdatePayload = Pick<SubjectPayload, "name" | "coefficient" | "abbreviation">

export type ClassesResponse = {
  schoolYear: SchoolYear | null
  activeSchoolYear: SchoolYear | null
  classes: SchoolClass[]
}

const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {}

const parseStatus = (value: unknown): SchoolYearStatus =>
  value === "active" || value === "closed" ? value : "draft"

const parseSchoolYear = (value: unknown): SchoolYear => {
  const row = asRecord(value)
  return {
    id: asString(row.id),
    label: asString(row.label),
    startDate: asString(row.startDate ?? row.start_date),
    endDate: asString(row.endDate ?? row.end_date),
    endOfYearReviewStartDate: asString(row.endOfYearReviewStartDate ?? row.end_of_year_review_start_date),
    gradingPeriodType: row.gradingPeriodType === "semester" || row.grading_period_type === "semester" ? "semester" : "trimester",
    status: parseStatus(row.status),
    calendarConfirmedAt: row.calendarConfirmedAt === null ? null : asString(row.calendarConfirmedAt) || undefined,
    createdAt: asString(row.createdAt ?? row.created_at),
    updatedAt: asString(row.updatedAt ?? row.updated_at),
  }
}

const parseLevel = (value: unknown): Level => {
  const row = asRecord(value)
  return {
    id: asString(row.id),
    name: asString(row.name),
    orderIndex: asNumber(row.orderIndex ?? row.order_index),
    isExamClass: asBoolean(row.isExamClass ?? row.is_exam_class),
    createdAt: asString(row.createdAt ?? row.created_at),
    updatedAt: asString(row.updatedAt ?? row.updated_at),
  }
}

const parseClass = (value: unknown): SchoolClass => {
  const row = asRecord(value)
  const level = asRecord(row.level)
  const schoolYear = asRecord(row.schoolYear ?? row.school_year)
  const teacherValue = row.homeroomTeacher ?? row.homeroom_teacher
  const teacher = isRecord(teacherValue) ? teacherValue : null

  return {
    id: asString(row.id),
    name: asString(row.name),
    studentCount: asNumber(row.studentCount ?? row.student_count),
    isActive: asBoolean(row.isActive ?? row.is_active),
    level: {
      id: asString(level.id),
      name: asString(level.name),
      orderIndex: asNumber(level.orderIndex ?? level.order_index),
    },
    schoolYear: {
      id: asString(schoolYear.id),
      label: asString(schoolYear.label),
    },
    homeroomTeacher: teacher
      ? { id: asString(teacher.id), name: asString(teacher.name) }
      : null,
    createdAt: asString(row.createdAt ?? row.created_at),
    updatedAt: asString(row.updatedAt ?? row.updated_at),
  }
}

const parseSubject = (value: unknown): Subject => {
  const row = asRecord(value)
  return {
    id: asString(row.id),
    levelId: asString(row.levelId ?? row.level_id),
    levelName: asString(row.levelName ?? row.level_name),
    name: asString(row.name),
    abbreviation: typeof row.abbreviation === "string" ? row.abbreviation : null,
    coefficient: asNumber(row.coefficient),
  }
}

export async function listSchoolYears(): Promise<SchoolYear[]> {
  const response = await api.get("/school-years")
  const payload = asRecord(response.data)
  const rows = Array.isArray(payload.schoolYears) ? payload.schoolYears : []
  return rows.map(parseSchoolYear)
}

export async function updateSchoolYearReviewDate(id: string, payload: SchoolYearReviewPayload): Promise<SchoolYear> {
  const response = await api.patch(`/school-years/${id}`, payload)
  return parseSchoolYear(asRecord(response.data).schoolYear)
}

export async function confirmSchoolYearCalendar(id: string): Promise<SchoolYear> {
  const response = await api.post(`/school-years/${id}/confirm-calendar`)
  return parseSchoolYear(asRecord(response.data).schoolYear)
}

export async function updateGradingCalendar(
  schoolYearId: string,
  periods: Array<{ id: string; startDate: string; reviewStartDate: string; endDate: string }>,
): Promise<void> {
  await api.put(`/school-years/${schoolYearId}/grading-calendar`, { periods })
}

export async function listLevels(): Promise<Level[]> {
  const response = await api.get("/levels")
  const payload = asRecord(response.data)
  const rows = Array.isArray(payload.levels) ? payload.levels : []
  return rows.map(parseLevel)
}

export async function createLevel(payload: LevelPayload): Promise<Level> {
  const response = await api.post("/levels", payload)
  return parseLevel(asRecord(response.data).level)
}

export async function updateLevel(id: string, payload: LevelPayload): Promise<Level> {
  const response = await api.patch(`/levels/${id}`, payload)
  return parseLevel(asRecord(response.data).level)
}

export async function listClasses(schoolYearId?: string, options?: { requireServer: boolean }): Promise<ClassesResponse> {
  const response = await api.get("/classes", {
    params: schoolYearId || options?.requireServer ? {
      ...(schoolYearId ? { schoolYearId } : {}),
      ...(options?.requireServer ? { enrollmentValidation: "1" } : {}),
    } : undefined,
  })
  const payload = asRecord(response.data)
  const rows = Array.isArray(payload.classes) ? payload.classes : []
  const schoolYearValue = payload.schoolYear ?? payload.activeSchoolYear

  return {
    schoolYear: isRecord(schoolYearValue) ? parseSchoolYear(schoolYearValue) : null,
    activeSchoolYear: isRecord(payload.activeSchoolYear)
      ? parseSchoolYear(payload.activeSchoolYear)
      : null,
    classes: rows.map(parseClass),
  }
}

export async function createClass(payload: ClassPayload): Promise<SchoolClass> {
  const response = await api.post("/classes", payload)
  return parseClass(asRecord(response.data).class)
}

export async function updateClass(id: string, payload: ClassPayload): Promise<SchoolClass> {
  const response = await api.patch(`/classes/${id}`, payload)
  return parseClass(asRecord(response.data).class)
}

export async function archiveClass(id: string): Promise<SchoolClass> {
  const response = await api.delete(`/classes/${id}`)
  return parseClass(asRecord(response.data).class)
}

export async function listSubjects(levelId?: string): Promise<Subject[]> {
  const response = await api.get("/subjects", { params: levelId ? { levelId } : undefined })
  const payload = asRecord(response.data)
  const rows: unknown[] = Array.isArray(payload.subjects) ? payload.subjects : []
  return rows.map(parseSubject)
}

export async function createSubject(payload: SubjectPayload): Promise<Subject> {
  const response = await api.post("/subjects", payload)
  return parseSubject(asRecord(response.data).subject)
}

export async function createSubjectsBulk(payload: SubjectBulkPayload): Promise<Subject[]> {
  const response = await api.post("/subjects/bulk", payload)
  const rows = asRecord(response.data).subjects
  return Array.isArray(rows) ? rows.map(parseSubject) : []
}

export async function updateSubjectsBulk(payload: SubjectBulkUpdatePayload): Promise<Subject[]> {
  const response = await api.patch("/subjects/bulk", payload)
  const rows = asRecord(response.data).subjects
  return Array.isArray(rows) ? rows.map(parseSubject) : []
}

export async function updateSubject(id: string, payload: SubjectUpdatePayload): Promise<Subject> {
  const response = await api.patch(`/subjects/${id}`, payload)
  return parseSubject(asRecord(response.data).subject)
}

// ── Notes / Évaluations (espace prof, Tâche 5d) ─────────────────────────────

export type EvaluationType = "scheduled" | "spontaneous"

export type EvaluationGradeItem = {
  studentId: string
  score: number
  maxScore: number
  comment: string | null
}

export type GradeStatus = "absent" | "exempt"

/** Saisie d'un devoir : ouverte, pas encore tenu, ou à reprogrammer (présence du professeur non confirmée). */
export type GradeEntry = { state: "open" | "upcoming" | "not_held"; opensAt: string | null }

export type EvaluationWithGrades = {
  id: string
  label: string
  type: EvaluationType
  coefficient: number
  subjectId: string | null
  subjectName: string | null
  evaluationDate: string | null
  dayOfWeek: number | null
  startTime: string
  endTime: string
  roomName: string
  grades: EvaluationGradeItem[]
  /** Élèves déclarés absents ou dispensés à ce devoir : pas de note, mais compté comme saisi. */
  statuses?: Array<{ studentId: string; status: GradeStatus }>
  /** Calculés par le serveur pour les devoirs programmés (absents d'une réponse en cache antérieure). */
  gradeEntry?: GradeEntry
  missingGrades?: number
  editable?: boolean
}

/**
 * Bonus / malus d'une note spontanée (décision nov. 2026) : points ajoutés ou retirés à la note
 * d'un devoir (`evaluationId`), en attente (`evaluationId` nul : du prochain devoir, ou à rattacher
 * par le professeur si `attachLater`), ou ancienne note conservée sur la moyenne (`appliesTo = "average"`).
 */
export type GradeAdjustment = {
  id: string
  studentId: string
  classId: string
  subjectId: string
  gradingPeriodId: string
  teacherId: string
  lessonSlotId: string | null
  givenOn: string
  points: number
  reason: string
  appliesTo: "evaluation" | "average"
  evaluationId: string | null
  attachLater?: boolean
  /** Horaire du cours où les points ont été donnés (« 01:00-02:30 »). */
  lessonTime?: string | null
  createdAt: string
}

export type LessonSlot = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  subjectId: string | null
  subjectName: string
  roomName: string
}

export type EvaluationsScope = {
  lessonSlots: LessonSlot[]
  subjects: Array<{ id: string; name: string; coefficient: number }>
  evaluations: EvaluationWithGrades[]
  /** Bonus / malus donnés par le professeur dans cette classe et cette période. */
  adjustments?: GradeAdjustment[]
  completion: CompletionSubject[]
  correctionStatuses?: Array<{ subjectId: string; status: string }>
  periodState: { isClosed: boolean; schoolYearStatus: "draft" | "active" | "closed" | null; classActive: boolean; notesEntryOpen: boolean; reviewOpen: boolean; reason: "PERIOD_CLOSED" | "SCHOOL_YEAR_CLOSED" | "CLASS_INACTIVE" | null }
  preparation: SubjectPreparation[]
  /** Moyennes par matière enregistrées par le serveur (recalculées à chaque note). */
  averages?: Array<{ studentId: string; subjectId: string; average: number }>
}

export type SubjectPreparation = {
  subjectId: string
  subjectName: string
  status: "in_progress" | "completed"
  calculationStarted: boolean
  /** Matière déclarée « sans évaluation » : validée à vide, sans moyenne. */
  noEvaluation: boolean
  correctionStatus: string | null
  evaluationCount: number
  expectedGrades: number
  enteredGrades: number
  missingGrades: number
  /** Répartition des notes manquantes : à saisir maintenant, sur des devoirs à venir, ou non tenus. */
  dueMissingGrades?: number
  upcomingGrades?: number
  notHeldGrades?: number
  /** Bonus / malus encore en attente d'un devoir : ils bloquent le calcul. */
  pendingAdjustments?: number
  reasons: Array<"PERIOD_CLOSED" | "SCHOOL_YEAR_CLOSED" | "CLASS_INACTIVE" | "NO_EVALUATIONS" | "GRADES_INCOMPLETE" | "ADJUSTMENTS_PENDING" | "SUBJECT_COMPLETED">
  canStartCalculation: boolean
  canRecalculate: boolean
  canFinalize: boolean
}

export type TeacherAcademicContext = {
  classes: Array<{
    id: string
    name: string
    levelId: string
    levelName: string
    schoolYearId: string
    schoolYearLabel: string
    isHomeroomTeacher: boolean
    /** Faux dès que le calcul de la dernière période a commencé (arrêt des notes de fin d'année). */
    newEvaluationsOpen?: boolean
  }>
  gradingPeriods: Array<{
    id: string
    schoolYearId: string
    schoolYearStatus: "draft" | "active" | "closed"
    label: string
    startDate: string
    reviewStartDate: string
    endDate: string
    isCompleted: boolean
    isCurrent: boolean
    notesEntryOpen: boolean
    conductReviewOpen: boolean
    bulletinGenerationAvailable: boolean
    isClosed: boolean
    closedClassIds: string[]
    correctionClassIds: string[]
    hasGeneratedCards: boolean
  }>
}

export type GradingPeriod = {
  id: string
  schoolYearId: string
  schoolYearStatus: "draft" | "active" | "closed"
  label: string
  type: "trimester" | "semester"
  orderIndex: number
  startDate: string
  reviewStartDate: string
  endDate: string
  isCurrent: boolean
  isCompleted: boolean
  notesEntryOpen: boolean
  conductReviewOpen: boolean
  bulletinGenerationAvailable: boolean
  isClosed: boolean
  closedClassIds: string[]
  correctionClassIds: string[]
  hasGeneratedCards: boolean
}

export const listGradingPeriods = () =>
  api
    .get<{ gradingPeriods: GradingPeriod[] }>("/grading-periods")
    .then((response) => response.data.gradingPeriods)

export const listGradingPeriodsForYear = (schoolYearId: string) =>
  api
    .get<{ gradingPeriods: GradingPeriod[] }>("/grading-periods", { params: { schoolYearId } })
    .then((response) => response.data.gradingPeriods)

export const createGradingPeriod = (input: Pick<GradingPeriod, "schoolYearId" | "type" | "orderIndex" | "label" | "startDate" | "reviewStartDate" | "endDate">) =>
  api.post<{ gradingPeriod: GradingPeriod }>("/grading-periods", input).then((response) => response.data.gradingPeriod)

export const updateGradingPeriod = (id: string, input: Pick<GradingPeriod, "startDate" | "reviewStartDate" | "endDate">) =>
  api.patch<{ gradingPeriod: GradingPeriod }>(`/grading-periods/${id}`, input).then((response) => response.data.gradingPeriod)

export const fetchTeacherAcademicContext = () =>
  api.get<TeacherAcademicContext>("/academic/teacher-context").then((response) => response.data)

export type EntryPeriodResult = {
  period: GradingPeriod | null
  state: "open" | "unavailable"
  code: string | null
}

export const fetchEntryPeriod = (classId: string, date: string) =>
  api.get<EntryPeriodResult>("/evaluations/entry-period", { params: { classId, date } })
    .then((response) => response.data)

const DAY_LABELS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]

export const dayLabel = (day: number): string => DAY_LABELS[day] ?? `Jour ${day}`

export const fetchEvaluationsScope = (classId: string, gradingPeriodId: string, date?: string) =>
  api
    .get<EvaluationsScope>("/evaluations/scope", { params: { classId, gradingPeriodId, date } })
    .then((response) => response.data)

export type CreateEvaluationResponse = {
  evaluation: { id: string; gradingPeriodId: string }
  routedToPeriod: { id: string; label: string } | null
}

export const createEvaluation = (payload: {
  lessonSlotId?: string
  subjectId: string
  classId: string
  gradingPeriodId: string
  type: EvaluationType
  coefficient: number
  label: string
  evaluationDate: string
}) => api.post<CreateEvaluationResponse>("/evaluations", payload).then((r) => r.data)

type SpontaneousGradeContext = {
  lessonSlotId: string
  subjectId: string
  classId: string
  gradingPeriodId: string
  evaluationDate: string
  studentId: string
  comment: string
}

/**
 * Note sur 20 (compte comme un devoir) ou bonus / malus (sur un devoir, ou le prochain si `evaluationId` est nul).
 * `attachLater` : aucun devoir passé ni programmé, le professeur rattachera les points.
 */
export type SpontaneousGradePayload =
  | (SpontaneousGradeContext & { kind: "grade"; score: number; coefficient: number })
  | (SpontaneousGradeContext & { kind: "bonus"; points: number; evaluationId: string | null; attachLater?: boolean })

export type AdjustmentTarget = { id: string; label: string; evaluationDate: string | null }

export type SpontaneousGradeResult =
  | { kind: "grade"; evaluation: { id: string } }
  | { kind: "bonus"; adjustment: GradeAdjustment; target: AdjustmentTarget | null }

export const createSpontaneousGrade = (payload: SpontaneousGradePayload) =>
  api.post<SpontaneousGradeResult>("/evaluations/spontaneous", payload).then((response) => response.data)

/**
 * Rattache un bonus / malus à un devoir, ou au prochain devoir (`evaluationId` nul).
 * `onlyIfPending` : le serveur refuse si les points ont déjà été rattachés entre-temps.
 */
export const attachGradeAdjustment = (adjustmentId: string, evaluationId: string | null, onlyIfPending = false) =>
  api.patch<{ adjustment: GradeAdjustment; target: AdjustmentTarget | null }>(
    `/grade-adjustments/${adjustmentId}`, { evaluationId, ...(onlyIfPending ? { onlyIfPending } : {}) },
  ).then((response) => response.data)

export const cancelGradeAdjustment = (adjustmentId: string) =>
  api.delete<{ cancelled: true }>(`/grade-adjustments/${adjustmentId}`).then((response) => response.data)

export const updateEvaluation = (
  evaluationId: string,
  payload: { label?: string; coefficient?: number; evaluationDate?: string }
) => api.patch<{ evaluation: { id: string } }>(`/evaluations/${evaluationId}`, payload).then((r) => r.data)

export const deleteEvaluation = (evaluationId: string) =>
  api.delete<{ deleted: true; deletedGrades: number }>(`/evaluations/${evaluationId}`).then((r) => r.data)

export const upsertEvaluationGrade = (
  evaluationId: string,
  payload: { studentId: string; score: number | null; maxScore: number; comment?: string | null; status?: GradeStatus | null }
) => api.put(`/evaluations/${evaluationId}/grades`, payload).then((r) => r.data)

export const markSubjectCompleted = (payload: {
  classId: string
  subjectId: string
  gradingPeriodId: string
  status: "in_progress" | "completed"
}) => api.put("/class-subject-completion", payload).then((r) => r.data)

// ── Conduite (Tâche 5b) ─────────────────────────────────────────────────────

export const submitConductInput = (payload: {
  student_id: string
  grading_period_id: string
  note: number
  observation?: string
}) => api.post("/conduct/inputs", payload).then((r) => r.data)

export type TeacherConductScopeItem = {
  studentId: string
  fullName: string
  matricule: string | null
  input: { note: number; observation: string | null; createdAt: string } | null
  isLocked: boolean
}

export const fetchConductDecisionContext = () => api.get<{
  classes: Array<{ id: string; name: string; schoolYearId: string }>
  gradingPeriods: Array<{ id: string; label: string; schoolYearId: string; conductReviewOpen: boolean; closedClassIds: string[] }>
}>("/conduct/decision-classes").then(response => response.data)

export const fetchConductDecisionStudents = (classId: string, gradingPeriodId: string) =>
  api.get<{ students: Array<{ id: string; fullName: string; matricule?: string | null; finalNote?: number | null }> }>("/conduct/decision-students", {
    params: { class_id: classId, grading_period_id: gradingPeriodId },
  }).then(response => response.data)

export const fetchTeacherConductScope = (classId: string, gradingPeriodId: string) =>
  api
    .get<{ isAvailable: boolean; students: TeacherConductScopeItem[] }>("/conduct/inputs/scope", {
      params: { class_id: classId, grading_period_id: gradingPeriodId },
    })
    .then((response) => response.data)

export const submitBulkConductInputs = (payload: {
  class_id: string
  student_ids: string[]
  grading_period_id: string
  note: number
  observation?: string
}) => api.post<{ savedCount: number }>("/conduct/inputs/bulk", payload).then((response) => response.data)

export type ConductOverviewResponse = {
  student: { id: string; fullName: string; className: string }
  gradingPeriod: { id: string; label: string }
  teacherInputs: Array<{
    id: string | null
    teacherId: string
    teacherName: string
    teacherMatricule: string | null
    subjectLabel: string | null
    note: number | null
    observation: string | null
    createdAt: string | null
    isSubmitted: boolean
  }>
  inputSummary: {
    expectedCount: number
    submittedCount: number
    isComplete: boolean
  }
  /** Notes spontanées : `grade` = note sur `maxScore` ; `bonus` = points signés. `label` = matière. */
  spontaneousEvaluations: Array<{
    id: string
    kind: "grade" | "bonus"
    label: string
    score: number
    maxScore: number | null
    comment: string | null
    createdAt: string
  }>
  finalGrade: { note: number; coefficient: number; decidedByUserId: string; decidedAt: string } | null
}

export const fetchConductOverview = (studentId: string, gradingPeriodId: string) =>
  api
    .get<ConductOverviewResponse>(`/conduct/students/${studentId}/overview`, {
      params: { grading_period_id: gradingPeriodId },
    })
    .then((response) => response.data)

export const decideConductGrade = (payload: {
  student_id: string
  grading_period_id: string
  note: number
}) => api.put("/conduct/grades", payload).then((r) => r.data)

export type ConductReviewAction = {
  classId: string
  className: string
  gradingPeriodId: string
  gradingPeriodLabel: string
  endDate: string
  pendingCount: number
}

export type ConductDecisionScope = ConductReviewAction & {
  levelId: string
  levelName: string
  schoolYearId: string
  schoolYearLabel: string
  schoolYearStatus: "draft" | "active" | "closed"
  studentCount: number
  reviewOpen: boolean
  isClosed: boolean
}

export type ConductTeacherActions = {
  teacherOpenScopes: ConductReviewAction[]
  teacherActions: ConductReviewAction[]
  /** Pour un professeur, l'API joint ses portées de décision (prof principal décideur). */
  decisionScopes?: ConductDecisionScope[]
  decisionActions?: ConductDecisionScope[]
}
export type ConductDecisionWorkspaceResponse = {
  decisionScopes: ConductDecisionScope[]
  decisionActions: ConductDecisionScope[]
}

export const fetchConductTeacherActions = () =>
  api.get<ConductTeacherActions>("/conduct/teacher-actions").then((response) => response.data)
export const fetchConductDecisionWorkspace = () =>
  api.get<ConductDecisionWorkspaceResponse>("/conduct/decision-workspace").then((response) => response.data)

export type ConductPolicyMode = "homeroom" | "direction" | "delegated"
export type ConductPolicy = { mode: ConductPolicyMode; coefficient: number }
export const fetchConductPolicy = (schoolYearId: string) =>
  api.get<{ policy: ConductPolicy }>(`/conduct/policy/${schoolYearId}`).then((response) => response.data.policy)
export const updateConductPolicy = (schoolYearId: string, payload: { mode: ConductPolicyMode; coefficient: number }) =>
  api.put<{ policy: ConductPolicy }>(`/conduct/policy/${schoolYearId}`, payload).then((response) => response.data.policy)

export type EducatorAssignment = {
  id: string; classId: string | null; className: string | null;
  levelId: string | null; levelName: string | null; userId: string;
  userName: string; assignedAt: string
}
export const fetchEducatorAssignments = () =>
  api.get<{ assignments: EducatorAssignment[] }>("/conduct/educator-assignments").then((response) => response.data)
export const fetchEligibleEducators = () =>
  api.get<{ users: Array<{ id: string; name: string }> }>("/conduct/eligible-educators").then((response) => response.data)
export const createEducatorAssignment = (payload: { class_id?: string; level_id?: string; user_id: string }) =>
  api.post("/conduct/educator-assignments", payload).then((response) => response.data)
export const deleteEducatorAssignment = (id: string) =>
  api.delete(`/conduct/educator-assignments/${id}`).then((response) => response.data)

// ── Suivi de complétude (direction) ─────────────────────────────────────────

export type CompletionSubject = {
  subjectId: string
  subjectName: string
  subjectCoefficient: number
  status: "in_progress" | "completed"
  completedAt: string | null
  calculationStarted: boolean
  noEvaluation: boolean
  /** Évaluations et bonus / malus de la matière sur la période. */
  evaluationCount: number
  teacher: { id: string; name: string; matricule: string | null } | null
}

export type NoEvaluationInput = { classId: string; subjectId: string; gradingPeriodId: string }

/** Le professeur déclare sa matière « sans évaluation » sur la période. */
export const declareTeacherSubjectWithoutEvaluation = (input: NoEvaluationInput) =>
  api.post<{ completion: { id: string } }>("/academic/teacher/subjects/no-evaluation", input).then((response) => response.data.completion)

/** La direction déclare la matière « sans évaluation », sans attendre le professeur. */
export const declareSubjectWithoutEvaluation = (input: NoEvaluationInput) =>
  api.post<{ completion: { subjectId: string } }>("/report-cards/subjects/no-evaluation", input).then((response) => response.data.completion)

export type SubjectClosureReminder = { subjectId: string; lastReminderAt: string }

/** Dernière relance « clôturez vos moyennes » de chaque matière de la classe sur la période. */
export const listSubjectClosureReminders = (classId: string, gradingPeriodId: string) =>
  api.get<{ reminders: SubjectClosureReminder[] }>("/report-cards/subjects/closure-reminders", { params: { classId, gradingPeriodId } })
    .then((response) => response.data.reminders)

/** Relance le professeur de la matière : ses moyennes doivent être calculées puis validées. `force` : moins de 24 h après la précédente. */
export const remindSubjectClosure = (input: NoEvaluationInput & { force?: boolean }) =>
  api.post<{ subjectId: string; lastReminderAt: string; recipients: number }>("/report-cards/subjects/closure-reminder", input)
    .then((response) => response.data)

export const fetchClassCompletion = (classId: string, gradingPeriodId: string) =>
  api
    .get<{ subjects: CompletionSubject[] }>("/report-cards/completion", {
      params: { classId, gradingPeriodId },
    })
    .then((response) => response.data)

// ── Bulletins côté direction (Tâche 5e) ─────────────────────────────────────

export type ReportCardSummary = {
  id: string
  studentName: string
  studentMatricule: string | null
  generalAverage: number
  /** Moyenne annuelle figée (bulletins de dernière période uniquement). */
  annualAverage?: number | null
  /** Décision de fin d'année (dernière période uniquement). */
  yearEndDecision?: "promoted" | "repeat" | "expelled" | null
  rank: number
  /** Rang partagé avec un autre élève de la classe (« ex æquo »). */
  rankTied?: boolean
  status: "generated" | "published"
}

export type ReportCardClass = {
  id: string
  name: string
  isActive: boolean
  level: Pick<Level, "id" | "name" | "orderIndex">
}

export const listReportCardClasses = (schoolYearId: string) =>
  api.get<{ classes: ReportCardClass[] }>("/report-cards/classes", { params: { schoolYearId } })
    .then((response) => response.data.classes)

export const fetchClassReportCards = (classId: string, gradingPeriodId: string) =>
  api
    .get<{ reportCards: ReportCardSummary[] }>(`/report-cards/class/${classId}`, {
      params: { grading_period_id: gradingPeriodId },
    })
    .then((response) => response.data.reportCards)

export const fetchReadiness = (gradingPeriodId: string) =>
  api
    .get<{ classes: Array<{ classId: string; className: string; headcount: number; studentsWithGeneralAverage: number; studentsWithFinalConduct: number; studentsWithoutYearEndDecision?: number; readyToGenerate: boolean }> }>(
      "/report-cards/readiness",
      { params: { grading_period_id: gradingPeriodId } },
    )
    .then((response) => response.data.classes)

export const fetchConductBulletinAudit = () => api.get<{ periods: Array<{
  gradingPeriodId: string; periodLabel: string; generatedCount: number; publishedCount: number
}> }>("/report-cards/conduct-audit").then(response => response.data.periods)

export const generateReportCards = (payload: { class_id: string; grading_period_id: string }) =>
  api.post<{ generatedCount: number; classClosed: boolean; periodCompleted: boolean }>("/report-cards/generate", payload).then((r) => r.data)

export const publishReportCard = (cardId: string) =>
  api.post(`/report-cards/${cardId}/publish`).then((r) => r.data)

export const publishBulkReportCards = (payload: { class_id: string; grading_period_id: string }) =>
  api.post<{ publishedCount: number }>("/report-cards/publish-bulk", payload).then((r) => r.data)

export const requestReportCardPdf = (cardId: string) =>
  api.post<{ jobId: string }>(`/report-cards/${cardId}/pdf`).then((r) => r.data.jobId)

export type ReportCardClaimStatus = 'open' | 'pending_exceptional_authorization' | 'approved' | 'refused' | 'cancelled'
  | 'corrected' | 'regenerated' | 'republished'
export type ReportCardClaimPhase = 'before' | 'generated' | 'published'
export type ReportCardClaim = {
  id: string
  class_id: string
  student_id: string | null
  student_name: string | null
  student_matricule: string | null
  subject_id: string
  grading_period_id: string
  school_year_id: string
  class_name: string
  subject_name: string
  period_label: string
  status: ReportCardClaimStatus
  phase: ReportCardClaimPhase | null
  reason: string
  requested_by_user_id: string
  requested_by_name: string | null
  decided_by_name: string | null
  teacher_names: string[]
  teacher_outcome: 'corrected' | 'grade_maintained' | null
  teacher_response: string | null
  created_at: string
  decision_reason: string | null
  decided_at: string | null
  revalidated_at: string | null
  teacher_responded_at: string | null
  cancelled_at: string | null
  closed_at: string | null
  regenerated_at: string | null
  republished_at: string | null
}

/** Une étape de l'historique d'une réclamation (noms déjà résolus par l'API). */
export type ReportCardClaimTimelineEntry = {
  id: string
  operation: string
  created_at: string
  actor_name: string | null
  student_name: string | null
  evaluation_label: string | null
  old_value: unknown
  new_value: unknown
}

export const listReportCardClaims = (filters: { schoolYearId?: string; gradingPeriodId?: string; classId?: string; studentId?: string; subjectId?: string; status?: string } = {}) =>
  api.get<{ claims: ReportCardClaim[] }>('/report-cards/claims', { params: filters }).then((response) => response.data.claims)

export const getReportCardClaimDetail = (id: string) =>
  api.get<{ claim: ReportCardClaim; timeline: ReportCardClaimTimelineEntry[] }>(`/report-cards/claims/${id}`).then((response) => response.data)

export const listReportCardClaimStudents = (classId: string, gradingPeriodId?: string) =>
  api.get<{ students: Array<{ id: string; fullName: string }> }>('/report-cards/claims/students', { params: { classId, gradingPeriodId } }).then((response) => response.data.students)

export const createReportCardClaim = (input: { classId: string; studentId?: string; subjectId: string; gradingPeriodId: string; reason: string }) =>
  api.post<{ claim: { id: string; status: ReportCardClaimStatus; phase: ReportCardClaimPhase } }>('/report-cards/claims', input).then((response) => response.data.claim)

export const decideReportCardClaim = (id: string, input: { decision: 'approved' | 'refused'; reason: string }) =>
  api.post<{ claim: { id: string; status: string; phase: string } }>(`/report-cards/claims/${id}/decision`, input).then((response) => response.data.claim)

export const closeReportCardClaim = (id: string) =>
  api.post<{ claim: { id: string; closed: true } }>(`/report-cards/claims/${id}/close`).then((response) => response.data.claim)

export const cancelReportCardClaim = (id: string) =>
  api.post<{ claim: { id: string; status: 'cancelled' } }>(`/report-cards/claims/${id}/cancel`).then((response) => response.data.claim)

// ── Espace professeur : réclamations à traiter ────────────────────────────

export type TeacherReportCardClaim = {
  id: string
  classId: string
  className: string
  subjectId: string
  subjectName: string
  gradingPeriodId: string
  periodLabel: string
  studentId: string | null
  studentName: string | null
  reason: string
  createdAt: string
  requestedByName: string | null
  decisionReason: string | null
  decidedAt: string | null
  phase: string | null
}

export type TeacherClaimEvaluation = {
  id: string
  label: string
  type: string
  evaluationDate: string | null
  coefficient: number
  /** Note de l'élève concerné (null pour une réclamation de classe ou une note non saisie). */
  score: number | null
  maxScore: number | null
  comment: string | null
  gradedCount: number
  classAverage: number | null
}

export type TeacherClaimAdjustment = { id: string; points: number; reason: string; appliesTo: string; evaluationId: string | null }

export type TeacherReportCardClaimDetail = {
  claim: TeacherReportCardClaim
  evaluations: TeacherClaimEvaluation[]
  adjustments: TeacherClaimAdjustment[]
}

export const TEACHER_CLAIMS_QUERY_KEY = ['academic', 'teacher-claims'] as const

export const listTeacherReportCardClaims = () =>
  api.get<{ claims: TeacherReportCardClaim[] }>('/academic/teacher/claims').then((response) => response.data.claims)

export const getTeacherReportCardClaimDetail = (id: string) =>
  api.get<TeacherReportCardClaimDetail>(`/academic/teacher/claims/${id}`).then((response) => response.data)

export const respondToTeacherReportCardClaim = (id: string, input: { outcome: 'corrected' | 'grade_maintained'; comment?: string }) =>
  api.post<{ claim: { id: string; status: 'corrected'; outcome: string } }>(`/academic/teacher/claims/${id}/response`, input).then((response) => response.data.claim)
