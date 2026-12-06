import { apiClient } from "@/shared/api/client"
import { asBoolean, asNumber, asString, isRecord } from "@/shared/utils/parsers"

export type EnrollmentStatus = "pending_cashier" | "pending_dossier" | "confirmed" | "blocked_unpaid"
export type EnrollmentType = "new_registration" | "re_registration"
export type StudentDocumentStatus = "missing" | "provided" | "to_renew"

export type Enrollment = {
  id: string
  studentId: string
  classId: string
  className: string
  studentFirstName: string
  studentLastName: string
  schoolYearId: string
  schoolYearLabel: string
  type: EnrollmentType
  status: EnrollmentStatus
  enrolledAt: string
  confirmedByUserId: string | null
  /** null = non renseigné (inscriptions antérieures). */
  isRepeating: boolean | null
  documentStatus: "not_configured" | "complete" | "incomplete"
  missingMandatoryDocumentCount: number
}

export type StudentDocument = {
  id: string
  studentId: string
  documentTypeId: string
  documentTypeName: string
  isMandatory: boolean
  isActive: boolean
  status: StudentDocumentStatus
  fileUrl: string | null
  r2Key: string | null
  providedAt: string | null
  notes: string | null
}

/** Élève dont on consulte les pièces, avec sa dernière inscription. */
export type StudentDocumentsOwner = {
  firstName: string
  lastName: string
  matricule: string | null
  className: string | null
  schoolYearLabel: string | null
  enrollmentStatus: EnrollmentStatus | null
}

export type RequiredDocumentType = {
  id: string
  levelId: string
  levelName: string
  name: string
  isMandatory: boolean
  isActive: boolean
}

const parseRequiredDocumentType = (value: unknown): RequiredDocumentType => {
  const row = isRecord(value) ? value : {}
  return {
    id: asString(row.id),
    levelId: asString(row.levelId ?? row.level_id),
    levelName: asString(row.levelName ?? row.level_name),
    name: asString(row.name),
    isMandatory: asBoolean(row.isMandatory ?? row.is_mandatory),
    isActive: asBoolean(row.isActive ?? row.is_active),
  }
}

export type CreateEnrollmentResult = {
  enrollment: Enrollment
  payment?: { id: string; receiptNumber?: string }
  allocation?: { totalAmount: number; tuitionAmount: number; parentAlertsAmount: number; showParentAlertsOnSchoolReceipt: boolean } | null
  subscription?: { id: string; parentId: string; parentPhone: string | null; startsAt: string; endsAt: string; amountFcfa: number; durationMonths: number; status: "active" } | null
  subscriptionNotificationQueued?: boolean | null
  /** Abonnement imposé encaissé : le compte du parent titulaire, à qui les identifiants restent à remettre. */
  parentAccess?: {
    parentId: string
    fullName: string
    phone: string
    email: string | null
    hasAccess: boolean
    managers: Array<{ name: string; position: string | null }>
  } | null
  receiptJobId?: string
  missingMandatoryDocuments: StudentDocument[]
  documentWarning: string | null
}

export type EnrollmentsListResponse = {
  enrollments: Enrollment[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export type ReEnrollmentCandidate = {
  studentId: string
  studentFirstName: string
  studentLastName: string
  studentMatricule: string | null
  currentClassName: string
  currentSchoolYearId: string | null
  currentSchoolYearLabel: string
  finalDecision: "promoted" | "repeat" | "expelled" | null
  nextLevelId: string | null
  nextLevelName: string | null
  sourceSchoolYearStatus: "active" | "closed" | "historical"
  isHistoricalSource: boolean
  status: "decision_pending" | "ready" | "awaiting_cashier" | "awaiting_documents" | "blocked_unpaid" | "re_enrolled" | "excluded" | "financial_unavailable"
  enrollment: { id: string; status: EnrollmentStatus; className: string } | null
}

export type ReEnrollmentCandidatesResponse = {
  candidates: ReEnrollmentCandidate[]
  targetSchoolYear: { id: string; label: string; status: "draft" | "active" | "closed" } | null
  pagination: { page: number; limit: number; total: number; totalPages: number }
  counts: { decisionPending: number; ready: number; toProcess: number; awaitingCashier: number; awaitingDocuments: number; blockedUnpaid: number; reEnrolled: number; excluded: number; financialUnavailable: number; confirmed: number; all: number }
}

export type StudentAcademicSummary = {
  student: { id: string; firstName: string; lastName: string; matricule: string | null }
  years: Array<{
    schoolYearId: string
    schoolYearLabel: string
    schoolYearStatus: "draft" | "active" | "closed"
    startDate: string
    endDate: string
    className: string
    enrollmentStatus: EnrollmentStatus | null
    decision: string
    /** Moyenne générale annuelle, null tant qu'elle n'est pas disponible. */
    annualAverage?: number | null
    financialStatus: "settled" | "remaining_due" | "not_configured" | "unavailable"
    remainingDue: number | null
    totalDue: number | null
    confirmedPaid: number | null
    /** Remise accordée sur l'année (null : finances non visibles ou indisponibles). */
    discountAmount?: number | null
    currency: string
  }>
}

const parseEnrollment = (value: unknown): Enrollment | null => {
  if (!isRecord(value)) return null
  const statusValue = asString(value.status)
  const typeValue = asString(value.type)
  const documentStatusValue = asString(value.documentStatus ?? value.document_status)
  const id = asString(value.id)
  const studentId = asString(value.studentId ?? value.student_id)
  if (!id || !studentId) return null

  return {
    id,
    studentId,
    classId: asString(value.classId ?? value.class_id),
    className: asString(value.className ?? value.class_name),
    studentFirstName: asString(value.studentFirstName ?? value.student_first_name),
    studentLastName: asString(value.studentLastName ?? value.student_last_name),
    schoolYearId: asString(value.schoolYearId ?? value.school_year_id),
    schoolYearLabel: asString(value.schoolYearLabel ?? value.school_year_label),
    type: typeValue === "re_registration" ? "re_registration" : "new_registration",
    status: statusValue === "pending_dossier" || statusValue === "confirmed" || statusValue === "blocked_unpaid"
      ? statusValue
      : "pending_cashier",
    enrolledAt: asString(value.enrolledAt ?? value.enrolled_at),
    confirmedByUserId: asString(value.confirmedByUserId ?? value.confirmed_by_user_id) || null,
    isRepeating: typeof (value.isRepeating ?? value.is_repeating) === "boolean" ? (value.isRepeating ?? value.is_repeating) as boolean : null,
    documentStatus: documentStatusValue === "complete" || documentStatusValue === "incomplete"
      ? documentStatusValue
      : "not_configured",
    missingMandatoryDocumentCount: asNumber(value.missingMandatoryDocumentCount ?? value.missing_mandatory_document_count),
  }
}

export const normalizeEnrollmentsListResponse = (
  payload: unknown,
  requestedPage = 1,
  requestedLimit = 20,
): EnrollmentsListResponse => {
  const root = isRecord(payload) ? payload : {}
  const firstLevel = root.enrollments
  const nested = isRecord(firstLevel) ? firstLevel : root
  const secondLevel = nested.enrollments
  const deeplyNested = isRecord(secondLevel) ? secondLevel : nested
  const rawEnrollments = Array.isArray(deeplyNested.enrollments)
    ? deeplyNested.enrollments
    : Array.isArray(secondLevel)
      ? secondLevel
      : Array.isArray(firstLevel)
        ? firstLevel
        : Array.isArray(payload)
          ? payload
          : []
  const enrollments = rawEnrollments.flatMap((item) => {
    const parsed = parseEnrollment(item)
    return parsed ? [parsed] : []
  })
  const paginationSource = isRecord(deeplyNested.pagination)
    ? deeplyNested.pagination
    : isRecord(nested.pagination)
      ? nested.pagination
      : isRecord(root.pagination)
        ? root.pagination
        : {}
  const total = asNumber(paginationSource.total, enrollments.length)

  return {
    enrollments,
    pagination: {
      page: asNumber(paginationSource.page, requestedPage),
      limit: asNumber(paginationSource.limit, requestedLimit),
      total,
      totalPages: asNumber(paginationSource.totalPages ?? paginationSource.total_pages, Math.max(1, Math.ceil(total / requestedLimit))),
    },
  }
}

export async function listEnrollments(params: {
  page?: number
  limit?: number
  type?: EnrollmentType
  schoolYearId?: string
  levelId?: string
  classId?: string
  status?: EnrollmentStatus
  /** `incomplete` : dossiers à compléter (statut « dossier à compléter » ou pièces obligatoires manquantes). */
  documents?: "incomplete"
  search?: string
} = {}): Promise<EnrollmentsListResponse> {
  const requestedPage = params.page ?? 1
  const requestedLimit = params.limit ?? 20
  const response = await apiClient.get<unknown>("/enrollments", {
    params: {
      page: requestedPage,
      limit: requestedLimit,
      ...(params.type ? { type: params.type } : {}),
      ...(params.schoolYearId ? { school_year_id: params.schoolYearId } : {}),
      ...(params.levelId ? { level_id: params.levelId } : {}),
      ...(params.classId ? { class_id: params.classId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.documents ? { documents: params.documents } : {}),
      ...(params.search?.trim() ? { search: params.search.trim() } : {}),
    },
  })
  return normalizeEnrollmentsListResponse(response.data, requestedPage, requestedLimit)
}

const parseReEnrollmentCandidate = (value: unknown): ReEnrollmentCandidate | null => {
  if (!isRecord(value)) return null
  const studentId = asString(value.studentId ?? value.student_id)
  if (!studentId) return null
  const enrollmentValue = isRecord(value.enrollment) ? value.enrollment : null
  const enrollmentStatus = enrollmentValue ? asString(enrollmentValue.status) : ""
  return {
    studentId,
    studentFirstName: asString(value.studentFirstName ?? value.student_first_name),
    studentLastName: asString(value.studentLastName ?? value.student_last_name),
    studentMatricule: asString(value.studentMatricule ?? value.student_matricule) || null,
    currentClassName: asString(value.currentClassName ?? value.current_class_name),
    currentSchoolYearId: asString(value.currentSchoolYearId ?? value.current_school_year_id) || null,
    currentSchoolYearLabel: asString(value.currentSchoolYearLabel ?? value.current_school_year_label),
    finalDecision: value.finalDecision === "promoted" || value.finalDecision === "repeat" || value.finalDecision === "expelled"
      ? value.finalDecision
      : value.final_decision === "promoted" || value.final_decision === "repeat" || value.final_decision === "expelled"
        ? value.final_decision
      : null,
    nextLevelId: asString(value.nextLevelId ?? value.next_level_id) || null,
    nextLevelName: asString(value.nextLevelName ?? value.next_level_name) || null,
    sourceSchoolYearStatus: value.sourceSchoolYearStatus === "historical" || value.source_school_year_status === "historical"
      ? "historical"
      : value.sourceSchoolYearStatus === "active" || value.source_school_year_status === "active" ? "active" : "closed",
    isHistoricalSource: value.isHistoricalSource === true || value.is_historical_source === true,
    status: value.status === "decision_pending" || value.status === "ready" || value.status === "awaiting_cashier" || value.status === "awaiting_documents" || value.status === "blocked_unpaid" || value.status === "re_enrolled" || value.status === "excluded" || value.status === "financial_unavailable" ? value.status : "financial_unavailable",
    enrollment: enrollmentValue && (enrollmentStatus === "pending_cashier" || enrollmentStatus === "pending_dossier" || enrollmentStatus === "confirmed" || enrollmentStatus === "blocked_unpaid")
      ? { id: asString(enrollmentValue.id), status: enrollmentStatus, className: asString(enrollmentValue.className ?? enrollmentValue.class_name) }
      : null,
  }
}

export async function listReEnrollmentCandidates(params: {
  schoolYearId?: string
  campaignStatus?: "decision_pending" | "ready" | "to_process" | "awaiting_cashier" | "awaiting_documents" | "blocked_unpaid" | "confirmed" | "re_enrolled" | "excluded" | "financial_unavailable" | "all"
  sourceSchoolYearId?: string
  sourceSchoolYearLabel?: string
  levelId?: string
  classId?: string
  search?: string
  page?: number
  limit?: number
}): Promise<ReEnrollmentCandidatesResponse> {
  const requestedPage = params.page ?? 1
  const requestedLimit = params.limit ?? 20
  const response = await apiClient.get<unknown>("/enrollments/re-enrollment/candidates", {
    params: {
      page: requestedPage,
      limit: requestedLimit,
      ...(params.schoolYearId ? { school_year_id: params.schoolYearId } : {}),
      campaign_status: params.campaignStatus ?? "all",
      ...(params.sourceSchoolYearId ? { source_school_year_id: params.sourceSchoolYearId } : {}),
      ...(params.sourceSchoolYearLabel ? { source_school_year_label: params.sourceSchoolYearLabel } : {}),
      ...(params.levelId ? { level_id: params.levelId } : {}),
      ...(params.classId ? { class_id: params.classId } : {}),
      ...(params.search?.trim() ? { search: params.search.trim() } : {}),
    },
  })
  const payload = isRecord(response.data) ? response.data : {}
  const pagination = isRecord(payload.pagination) ? payload.pagination : {}
  const counts = isRecord(payload.counts) ? payload.counts : {}
  const targetSchoolYear = isRecord(payload.targetSchoolYear) ? payload.targetSchoolYear : null
  return {
    targetSchoolYear: targetSchoolYear ? {
      id: asString(targetSchoolYear.id), label: asString(targetSchoolYear.label),
      status: targetSchoolYear.status === "active" || targetSchoolYear.status === "closed" ? targetSchoolYear.status : "draft",
    } : null,
    candidates: Array.isArray(payload.candidates) ? payload.candidates.flatMap((item) => {
      const parsed = parseReEnrollmentCandidate(item)
      return parsed ? [parsed] : []
    }) : [],
    pagination: {
      page: asNumber(pagination.page, requestedPage),
      limit: asNumber(pagination.limit, requestedLimit),
      total: asNumber(pagination.total),
      totalPages: asNumber(pagination.totalPages ?? pagination.total_pages, 1),
    },
    counts: {
      decisionPending: asNumber(counts.decisionPending ?? counts.decision_pending),
      ready: asNumber(counts.ready),
      toProcess: asNumber(counts.toProcess ?? counts.to_process),
      awaitingCashier: asNumber(counts.awaitingCashier ?? counts.awaiting_cashier),
      awaitingDocuments: asNumber(counts.awaitingDocuments ?? counts.awaiting_documents),
      blockedUnpaid: asNumber(counts.blockedUnpaid ?? counts.blocked_unpaid),
      reEnrolled: asNumber(counts.reEnrolled ?? counts.re_enrolled),
      excluded: asNumber(counts.excluded),
      financialUnavailable: asNumber(counts.financialUnavailable ?? counts.financial_unavailable),
      confirmed: asNumber(counts.confirmed),
      all: asNumber(counts.all),
    },
  }
}

export async function listHistoricalReEnrollmentYears(): Promise<string[]> {
  const response = await apiClient.get<{ schoolYearLabels?: unknown }>("/enrollments/re-enrollment/historical-sources")
  return Array.isArray(response.data.schoolYearLabels)
    ? response.data.schoolYearLabels.filter((label): label is string => typeof label === "string")
    : []
}

export async function getStudentAcademicSummary(studentId: string): Promise<StudentAcademicSummary> {
  const response = await apiClient.get<StudentAcademicSummary>(`/students/${studentId}/academic-history`)
  return response.data
}

export async function getEnrollment(id: string): Promise<Enrollment> {
  const response = await apiClient.get<{ enrollment: Enrollment }>(`/enrollments/${id}`)
  return response.data.enrollment
}

export async function updateEnrollment(id: string, payload: { classId?: string; levelId?: string; expectedActiveSchoolYearId?: string; isRepeating?: boolean | null }): Promise<Enrollment> {
  const response = await apiClient.patch<{ enrollment: Enrollment }>(`/enrollments/${id}`, payload)
  return response.data.enrollment
}

export async function createEnrollment(payload: {
  studentId: string
  classId: string
  schoolYearId: string
  type: EnrollmentType
  levelId?: string
  expectedActiveSchoolYearId?: string
  hasPreviousYearUnpaid?: boolean
  sourceSchoolYearLabel?: string
  /** Absent = non renseigné. Les formulaires envoient false par défaut. */
  isRepeating?: boolean | null
}): Promise<CreateEnrollmentResult> {
  const response = await apiClient.post<CreateEnrollmentResult>("/enrollments", payload)
  return response.data
}

export type EnrollmentPaymentSummary = {
  enrollment: Enrollment
  studentMatricule?: string | null
  amountDue: number
  currency: string
  totalDue: number
  confirmedPaid: number
  firstTuitionInstallment: number
  /** Minimum fixé avec la remise / l'échéancier de l'élève (null = première échéance du plan). */
  customMinimumAmount?: number | null
  /** Accords en cours sur la scolarité : ils expliquent un montant différent du tarif du niveau. */
  tuitionAgreement?: {
    planTuitionAmount: number
    discountAmount: number | null
    overrideTotalAmount: number | null
    scheduleInstallmentCount: number | null
  } | null
  parentAlerts: {
    required: boolean
    monthlyPriceFcfa: number
    durationMonths: 1 | 3 | 6 | 12 | null
    amountFcfa: number
    showOnSchoolReceipt: boolean
    parentContactMissing: boolean
    /** Fin prévue de l'abonnement imposé et fin de l'année de l'inscription (décision du 16/11). */
    endsAt?: string | null
    schoolYearEndDate?: string | null
    parentName: string | null
    parentPhone: string | null
  }
  minimumToConfirm: number
}

export async function getEnrollmentPaymentSummary(id: string): Promise<EnrollmentPaymentSummary> {
  const response = await apiClient.get<EnrollmentPaymentSummary>(`/enrollments/${id}/payment-summary`)
  return response.data
}

export async function confirmEnrollmentPayment(id: string, payload: {
  amount: number
  method: "mobile_money" | "cash" | "bank_transfer"
  providerReference?: string
  schoolReceiptReference: string
  /** Maintient la saisie malgré un doublon probable signalé par le serveur. */
  confirmDuplicate?: boolean
}): Promise<CreateEnrollmentResult> {
  const response = await apiClient.post<CreateEnrollmentResult>(`/enrollments/${id}/confirm-payment`, payload)
  return response.data
}

/** F2-U2-03 : confirme un élève dont le reste dû est nul (bourse à 100 %, scolarité soldée), sans paiement ni reçu. */
export async function confirmEnrollmentWithoutPayment(id: string): Promise<{ documentWarning: string | null }> {
  const response = await apiClient.post<{ documentWarning: string | null }>(`/enrollments/${id}/confirm-without-payment`, {})
  return response.data
}

export async function listRequiredDocumentTypes(levelId?: string): Promise<RequiredDocumentType[]> {
  const response = await apiClient.get<{ documentTypes: unknown[] }>("/required-document-types", {
    params: levelId ? { level_id: levelId } : undefined,
  })
  return response.data.documentTypes.map(parseRequiredDocumentType)
}

export async function createRequiredDocumentTypes(payload: {
  levelIds: string[]
  name: string
  isMandatory: boolean
}): Promise<RequiredDocumentType[]> {
  const response = await apiClient.post<{ documentTypes: unknown[] }>("/required-document-types/bulk", payload)
  return response.data.documentTypes.map(parseRequiredDocumentType)
}

export async function syncRequiredDocumentTypes(payload: {
  documentTypeIds: string[]
  levelIds: string[]
  name: string
  isMandatory: boolean
}): Promise<RequiredDocumentType[]> {
  const response = await apiClient.put<{ documentTypes: unknown[] }>("/required-document-types/bulk", payload)
  return response.data.documentTypes.map(parseRequiredDocumentType)
}

export async function listRequiredDocumentLevels(): Promise<Array<{ id: string; name: string }>> {
  const response = await apiClient.get<{ levels: unknown[] }>("/required-document-levels")
  return response.data.levels.map((value) => {
    const row = isRecord(value) ? value : {}
    return { id: asString(row.id), name: asString(row.name) }
  })
}

export async function createRequiredDocumentType(payload: {
  levelId: string
  name: string
  isMandatory: boolean
}): Promise<RequiredDocumentType> {
  const response = await apiClient.post<{ documentType: unknown }>("/required-document-types", payload)
  return parseRequiredDocumentType(response.data.documentType)
}

export async function updateRequiredDocumentType(
  id: string,
  payload: { name?: string; isMandatory?: boolean; isActive?: boolean },
): Promise<RequiredDocumentType> {
  const response = await apiClient.patch<{ documentType: unknown }>(`/required-document-types/${id}`, payload)
  return parseRequiredDocumentType(response.data.documentType)
}

export async function archiveRequiredDocumentType(id: string): Promise<void> {
  await apiClient.delete(`/required-document-types/${id}`)
}

export async function listStudentDocuments(studentId: string): Promise<StudentDocument[]> {
  const response = await apiClient.get<{ documents: StudentDocument[] }>(`/students/${studentId}/enrollment-documents`)
  return response.data.documents
}

export async function getStudentDocumentsOverview(studentId: string): Promise<{ documents: StudentDocument[]; student: StudentDocumentsOwner | null }> {
  const response = await apiClient.get<{ documents: StudentDocument[]; student?: StudentDocumentsOwner | null }>(`/students/${studentId}/enrollment-documents`)
  return { documents: response.data.documents, student: response.data.student ?? null }
}

export async function updateStudentDocument(
  id: string,
  payload: { status: StudentDocumentStatus; notes?: string | null },
): Promise<StudentDocument> {
  const response = await apiClient.patch<{ document: StudentDocument }>(`/student-documents/${id}`, payload)
  return response.data.document
}

export async function uploadStudentDocument(
  studentId: string,
  documentTypeId: string,
  file: File,
): Promise<StudentDocument> {
  const data = new FormData()
  data.append("documentTypeId", documentTypeId)
  data.append("file", file)
  const response = await apiClient.post<{ document: StudentDocument }>(
    `/students/${studentId}/enrollment-documents/upload`,
    data,
  )
  return response.data.document
}

export async function getStudentDocumentDownloadUrl(documentId: string): Promise<string> {
  const response = await apiClient.get<{ url: string }>(`/student-documents/${documentId}/download`)
  return response.data.url
}

export async function verifyStudentDocuments(studentId: string): Promise<{
  documents: StudentDocument[]
  missingMandatoryDocuments: StudentDocument[]
  dossierComplete: boolean
  notificationQueued: boolean
}> {
  const response = await apiClient.post(`/students/${studentId}/enrollment-documents/verify`)
  return response.data
}
