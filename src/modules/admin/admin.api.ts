import { apiClient as api, IMPORT_REQUEST_TIMEOUT_MS } from "@/shared/api/client"
import type {
  SchoolBillingCycle,
  SchoolPlan,
  SchoolPlanPayload,
  SchoolSmsMode,
} from "@/shared/lib/school-plan"
export type TenantStatus = "trial" | "active" | "suspended" | "cancelled"
export type TeachingType = "primaire" | "secondaire" | "superieur" | "mixte"

export type SchoolListItem = {
  tenantId: string
  name: string
  city: string | null
  smsMode: SchoolSmsMode
  status: TenantStatus
  nbUsers: number
  lastConnection: string | null
  mrrFcfa: number
}

export type SchoolListResponse = {
  schools: SchoolListItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export type SchoolListQuery = {
  page?: number
  limit?: number
  sms_mode?: SchoolSmsMode
  status?: TenantStatus
  search?: string
}

export type CreateSchoolPayload = {
  name: string
  subdomain: string
  city: string
  address: string
  teaching_type: TeachingType
  trial_days?: number
  // Format: MM/YYYY - MM/YYYY (ex: 09/2025 - 06/2026)
  active_school_year: string
  director_name: string
  director_phone: string
  director_email?: string
  // Étape 2 : plan personnalisé de l'école.
  plan_config: SchoolPlanPayload
  midYearOnboarding?: boolean
}

export type CreateSchoolResponse = {
  tenantId: string
  schoolSchemaName: string
  directorCredentials: {
    userId: string
    name: string
    phone: string
    email: string | null
    password: string
  }
}

type RawCreateSchoolResponse = {
  tenantId?: string
  tenant_id?: string
  schoolSchemaName?: string
  school_schema_name?: string
  directorCredentials?: {
    userId?: string
    user_id?: string
    name?: string
    phone?: string
    email?: string | null
    password?: string
  } | null
  director_credentials?: {
    userId?: string
    user_id?: string
    name?: string
    phone?: string
    email?: string | null
    password?: string
  } | null
}

export type SchoolDetailsResponse = {
  tenantId: string
  metadata: {
    name: string
    subdomain: string
    schemaName: string
    status: TenantStatus
    city: string | null
    address: string | null
    teachingType: TeachingType | null
    maxAdminPositions: number
    maxUsers: number
    maxSmsPerMonth: number
    studentLabel: string | null
    directorTitle: string | null
    canEditSmsTemplate: boolean
    canExportData: boolean
    midYearOnboarding: boolean
    activeSchoolYear: string | null
    logoUrl: string | null
    createdAt: string
    updatedAt: string
  }
  usageStats: {
    nbUsers: number
    activeUsers7d: number
    teachersCount: number
    studentsCount: number
    attendanceRecords30d: number
    mrrFcfa: number
    amountPerPeriodFcfa: number
    subscriptionStartedAt: string | null
    currentPeriodStart: string | null
    currentPeriodEnd: string | null
    billingCycle: SchoolBillingCycle | null
    paidCurrentPeriodFcfa: number
    remainingCurrentPeriodFcfa: number
    nextDueDate: string | null
    lastPaymentReminderAt: string | null
    lastConnection: string | null
  }
  connectionHistory30d: Array<{
    date: string
    uniqueUsers: number
  }>
  plan: SchoolPlan
}

export type UpdateSchoolConfigPayload = {
  name?: string
  max_sms_per_month?: number
  city?: string
  address?: string
  teaching_type?: TeachingType
  student_label?: string
  director_title?: string
  can_edit_sms_template?: boolean
  can_export_data?: boolean
  active_school_year?: string
  logo_url?: string | null
  status?: TenantStatus
}

export type SchoolUserItem = {
  id: string
  role: "director" | "staff" | "teacher"
  name: string
  phone: string | null
  email: string | null
  username: string | null
  positions: string[]
  lastLoginAt: string | null
  isActive: boolean
}

export type SchoolUsersResponse = {
  director: SchoolUserItem | null
  staff: SchoolUserItem[]
  teachers: SchoolUserItem[]
}

export type UpdateSchoolDirectorPayload = {
  name?: string
  phone?: string | null
  email?: string | null
}

/** Année plateforme (1er septembre → 31 août) lue par la console. */
export type ConsoleSchoolYear = {
  key: string
  label: string
  isCurrent: boolean
  /** Mois des cartes « ce mois » : mois en cours, ou août pour une année passée. */
  referenceMonth: string
  /** Année N-1 comparée (même période à date pour l'année en cours). */
  previousKey: string
}

export type ConsoleSchoolYearsResponse = {
  currentKey: string
  years: Array<{ key: string; label: string }>
}

export type AdminMetricsResponse = {
  totalSchools: number
  activeSchools: number
  mrrTotalFcfa: number
  dauLast7d: Array<{
    date: string
    uniqueUsers: number
  }>
  schoolsBySmsMode: Array<{
    smsMode: SchoolSmsMode
    count: number
  }>
  schoolYear?: ConsoleSchoolYear
  /** false pour une année passée : l'activité sur 7 jours n'a pas d'historique. */
  activityAvailable?: boolean
  comparison?: {
    totalSchools: number
    mrrTotalFcfa: number
    schoolsBySmsMode: Array<{ smsMode: SchoolSmsMode; count: number }>
  }
}

export type BillingMonthStatus = "paid" | "partial" | "unpaid" | "future" | "no-due"

export type SchoolBillingYearItem = {
  key: string
  label: string
  startDate: string
  endDate: string
  status: "draft" | "active" | "closed"
  isDefault: boolean
  isReadOnly: boolean
}

export type SchoolBillingYearsResponse = {
  source: "school_years" | "platform"
  defaultKey: string | null
  years: SchoolBillingYearItem[]
}

export type SchoolBillingYearResponse = {
  source: "school_years" | "platform"
  year: SchoolBillingYearItem
  months: Array<{
    month: string
    dueFcfa: number
    coveredFcfa: number
    remainingFcfa: number
    status: BillingMonthStatus
    isCurrent: boolean
    isFuture: boolean
  }>
  totals: {
    yearDueFcfa: number
    expectedToDateFcfa: number
    coveredFcfa: number
    remainingToDateFcfa: number
    overdueMonths: number
    collectedFcfa: number
  }
  plans: Array<{
    effectiveFrom: string
    effectiveTo: string | null
    amountFcfa: number
    billingCycle: SchoolBillingCycle
    monthlyEquivalentFcfa: number
    maxTeachers: number
    maxStaff: number
    smsMode: SchoolSmsMode
    commissionPct: number
    planNumber: 1 | 2 | 3
  }>
  payments: SchoolPaymentItem[]
}

export type RevenueMetricsResponse = Array<{
  month: string
  mrr_fcfa: number
  payments_count: number
}>

export type RevenueSummaryResponse = {
  cards: {
    mrrTotalFcfa: number
    arrFcfa: number
    totalCollectedThisYearFcfa: number
    totalCollectedThisMonthFcfa: number
    schoolsWithOverdue: number
    totalOverdueFcfa: number
    newSubscriptionsThisMonth: number
    churnThisMonth: number
  }
  monthly: Array<{
    month: string
    mrr_fcfa: number
    collected_fcfa: number
    new_fcfa: number
    churn_fcfa: number
  }>
  schools: Array<{
    tenantId: string
    school: string
    smsMode: SchoolSmsMode
    status: TenantStatus
    mrrFcfa: number
    billingCycle: SchoolBillingCycle
    amountPerPeriodFcfa: number
    effectiveMrr: number
    collectedThisYearFcfa: number
    overdueMonths: number
    overdueFcfa: number
    lastPaymentDate: string | null
    lastPaymentAmount: number
    paymentMode: string | null
  }>
  schoolYear?: ConsoleSchoolYear
  comparison?: {
    mrrTotalFcfa: number
    totalCollectedThisYearFcfa: number
    totalCollectedThisMonthFcfa: number
    schoolsWithOverdue: number
    totalOverdueFcfa: number
  }
}

export type SmsTemplateType =
  | "teacher_absent_director"
  | "student_absent_parent"
  | "payment_reminder"
  | "teacher_late_director"
  | "custom"

export type SmsProvider = "mock" | "infobip" | "africas_talking" | "twilio" | "smsmode" | "custom"

export type SmsTemplateItem = {
  id: string
  tenantId: string | null
  type: SmsTemplateType
  messageTemplate: string
  variables: string[]
  updatedAt: string
}

export type SmsDashboardResponse = {
  sentThisMonth: number
  deliveryRate: number
  activeSchools: number
  estimatedCostFcfa: number
  bySchool: Array<{
    tenantId: string
    school: string
    smsMode: SchoolSmsMode
    sent: number
    quota: number
    usedPct: number
  }>
  history: Array<{
    id: string
    tenantId: string
    date: string
    school: string
    type: string
    recipientMasked: string
    status: string
    message: string
  }>
}

export type SmsPlatformConfigResponse = {
  provider: SmsProvider
  hasApiKey: boolean
  apiBaseUrl: string | null
  apiKeyLast4: string | null
  apiKeyUpdatedAt: string | null
  senderId: string
  fallbackSenderId: string | null
  defaultCountryCode: string
  alertQuotaThresholdPct: number
  alertFailureThresholdCount: number
  alertEmail: string | null
  smsMaintenanceMode: boolean
  smsMaintenanceMessage: string
  updatedAt: string
}

export type UpdateSmsPlatformConfigPayload = {
  provider?: SmsProvider
  api_base_url?: string
  api_key?: string
  sender_id?: string
  fallback_sender_id?: string | null
  default_country_code?: string
  alert_quota_threshold_pct?: number
  alert_failure_threshold_count?: number
  alert_email?: string | null
  sms_maintenance_mode?: boolean
  sms_maintenance_message?: string
}

export type SmsPlatformAuditItem = {
  id: string
  action: string
  adminId: string | null
  createdAt: string
  details: Record<string, unknown>
}

export type SchoolPaymentItem = {
  id: string
  date: string
  amountFcfa: number
  provider: string
  reference: string | null
  status: string
  periodFrom: string | null
  periodTo: string | null
}

export type SchoolSmsFeatureConfig = {
  is_enabled: boolean
  commission_pct: number
  sms_cap_per_student: number
  monetize_parent_alerts: boolean
  use_real_hours: boolean
  geo_check_enabled: boolean
}

export type SchoolSmsFeatureStats = {
  config: SchoolSmsFeatureConfig
  current_month: {
    subscriptions_active: number
    subscriptions_new: number
    total_collected_fcfa: number
    commission_due_fcfa: number
    commission_paid_fcfa: number
    commission_remaining_fcfa: number
  }
  history: Array<{
    month: string
    subscriptions_active: number
    subscriptions_new: number
    total_collected_fcfa: number
    commission_due_fcfa: number
    commission_paid_fcfa: number
    commission_remaining_fcfa: number
  }>
  sms_sent_this_month: number
}

export type SmsFeatureGlobalStatsItem = {
  school_name: string
  tenant_id: string
  sms_mode: SchoolSmsMode
  subscriptions_active: number
  total_collected_fcfa: number
  commission_pct: number
  commission_due_fcfa: number
  commission_paid_fcfa: number
  commission_remaining_fcfa: number
  collected_ytd_fcfa: number
  commission_ytd_fcfa: number
  sms_sent_this_month: number
  is_overdue: boolean
  last_payment_at: string | null
}

export type SmsGlobalStatsTotals = {
  total_collected_fcfa: number
  commission_due_fcfa: number
  commission_paid_fcfa: number
  commission_remaining_fcfa: number
  collected_ytd_fcfa: number
  commission_ytd_fcfa: number
  sms_sent: number
}

export type SmsFeatureGlobalYearStats = {
  items: SmsFeatureGlobalStatsItem[]
  month: string
  schoolYear: ConsoleSchoolYear
  totals: SmsGlobalStatsTotals
  comparison: SmsGlobalStatsTotals
}

export type AddSchoolPaymentPayload = {
  date: string
  amount_fcfa: number
  provider: "manual" | "mtn_momo" | "orange_money"
  reference?: string
  period_from?: string
  period_to?: string
}

export type SchoolPaymentReminderResponse = {
  sentAt: string
  recipientPhone: string
}

export type MaintenanceConfigResponse = {
  maintenanceMode: boolean
  maintenanceMessage: string
  updatedAt: string
}

export type TenantListItem = {
  id: string
  name: string
  subdomain: string
  schemaName: string
  smsMode: SchoolSmsMode
  status: TenantStatus
  activeUsers48h: number
  activeTeachers: number
  attendanceRate7d: number
  lastAttendanceAt: string | null
  estimatedMrrFcfa: number
  churnRisk: boolean
}

export type TenantListQuery = {
  page?: number
  limit?: number
  sms_mode?: SchoolSmsMode
  status?: TenantStatus
  churnRisk?: boolean
}

export type TenantListResponse = {
  tenants: TenantListItem[]
  summary: {
    activeTenants: number
    trialTenants: number
    totalMrrFcfa: number
    churnRiskTenants: number
  }
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export type TenantStatsResponse = {
  tenantId: string
  dau: number
  wau: number
  mau: number
  smsSent30d: number
  attendanceRateByDay: Array<{
    date: string
    attendanceRate: number
    total: number
  }>
  topTeachersByAbsence: Array<{
    teacherId: string
    teacherName: string
    absenceCount: number
  }>
}

export const listSchools = (query: SchoolListQuery = {}) =>
  api
    .get<SchoolListResponse>("/admin/schools", {
      params: query,
    })
    .then((response) => response.data)

export const listAllActiveSchools = async () => {
  const firstPage = await listSchools({ page: 1, limit: 200, status: "active" })
  if (firstPage.pagination.totalPages <= 1) {
    return firstPage.schools
  }

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.totalPages - 1 }, (_, index) =>
      listSchools({ page: index + 2, limit: 200, status: "active" })
    )
  )

  return [
    ...firstPage.schools,
    ...remainingPages.flatMap((page) => page.schools),
  ]
}

export const createSchool = (payload: CreateSchoolPayload) =>
  api.post<RawCreateSchoolResponse>("/admin/schools", payload).then((response) => {
    const data = response.data
    const directorCredentials = data.directorCredentials ?? data.director_credentials

    return {
      tenantId: data.tenantId ?? data.tenant_id ?? "",
      schoolSchemaName: data.schoolSchemaName ?? data.school_schema_name ?? "",
      directorCredentials: {
        userId: directorCredentials?.userId ?? directorCredentials?.user_id ?? "",
        name: directorCredentials?.name ?? "",
        phone: directorCredentials?.phone ?? "",
        email: directorCredentials?.email ?? null,
        password: directorCredentials?.password ?? "",
      },
    } satisfies CreateSchoolResponse
  })

export const getSchoolDetails = (tenantId: string) =>
  api.get<SchoolDetailsResponse>(`/admin/schools/${tenantId}`).then((response) => response.data)

export type SchoolYearStatusResponse = {
  hasActiveYear: boolean
  activeYear: {
    id: string
    label: string
    startDate: string
    endDate: string
    endOfYearReviewStartDate: string | null
    gradingPeriodType: "trimester" | "semester"
  } | null
  isEndOfYearWindowOpen: boolean
}

export type OpenSchoolYearPayload = {
  label: string
  start_date: string
  end_date: string
  end_of_year_review_start_date?: string
  period_type: "trimester" | "semester"
}

export type OpenedSchoolYearResponse = {
  id: string
  label: string
  startDate: string
  endDate: string
  endOfYearReviewStartDate: string | null
  gradingPeriodType: "trimester" | "semester"
  status: "active"
  closedPreviousLabel: string | null
}

export const getSchoolYearStatus = (tenantId: string) =>
  api.get<SchoolYearStatusResponse>(`/admin/schools/${tenantId}/school-year`).then((response) => response.data)

export const openSchoolYear = (tenantId: string, payload: OpenSchoolYearPayload) =>
  api
    .post<OpenedSchoolYearResponse>(`/admin/schools/${tenantId}/school-year/open`, payload)
    .then((response) => response.data)

export const getSchoolUsers = (tenantId: string) =>
  api.get<SchoolUsersResponse>(`/admin/schools/${tenantId}/users`).then((response) => response.data)

export const updateSchoolDirector = (tenantId: string, userId: string, payload: UpdateSchoolDirectorPayload) =>
  api
    .patch<{ director: SchoolUserItem }>(`/admin/schools/${tenantId}/users/${userId}/director`, payload)
    .then((response) => response.data.director)

export const updateSchoolConfig = (tenantId: string, payload: UpdateSchoolConfigPayload) =>
  api.patch<{ success: boolean }>(`/admin/schools/${tenantId}/config`, payload).then((response) => response.data)

export const getAdminMetrics = (schoolYear?: string) =>
  api
    .get<AdminMetricsResponse>("/admin/metrics", { params: schoolYear ? { school_year: schoolYear } : undefined })
    .then((response) => response.data)

/** Années plateforme proposées par la console (de la plus ancienne école à l'année en cours). */
export const getConsoleSchoolYears = () =>
  api.get<ConsoleSchoolYearsResponse>("/admin/school-years").then((response) => response.data)

export const getRevenueMetrics = () =>
  api.get<RevenueMetricsResponse>("/admin/metrics/revenue").then((response) => response.data)

export const getRevenueSummary = (schoolYear?: string) =>
  api
    .get<RevenueSummaryResponse>("/admin/revenue/summary", { params: schoolYear ? { school_year: schoolYear } : undefined })
    .then((response) => response.data)

export const getTenants = (query: TenantListQuery = {}) =>
  api
    .get<TenantListResponse>("/admin/tenants", {
      params: query,
    })
    .then((response) => response.data)

export const getTenantStats = (tenantId: string) =>
  api.get<TenantStatsResponse>(`/admin/tenants/${tenantId}/stats`).then((response) => response.data)

/** Fiche école > Facturation : années disponibles (année active par défaut). */
export const getSchoolBillingYears = (tenantId: string) =>
  api.get<SchoolBillingYearsResponse>(`/admin/schools/${tenantId}/billing/years`).then((response) => response.data)

/** Récapitulatif de facturation d'une année (sans clé : l'année par défaut). */
export const getSchoolBillingYear = (tenantId: string, yearKey?: string) =>
  api
    .get<SchoolBillingYearResponse>(`/admin/schools/${tenantId}/billing`, { params: yearKey ? { year: yearKey } : undefined })
    .then((response) => response.data)

export const getSchoolPayments = (tenantId: string) =>
  api
    .get<{ items: SchoolPaymentItem[] }>(`/admin/schools/${tenantId}/payments`)
    .then((response) => response.data.items)

export const getAllRecentPayments = (tenantId?: string) =>
  api
    .get<SchoolPaymentItem[]>("/admin/payments/recent", {
      params: tenantId ? { tenantId } : {},
    })
    .then((response) => response.data)

export type AddSchoolPaymentResponse = {
  success: boolean
  replayed?: boolean
  /** Versement supérieur à la période déclarée : le surplus est reporté sur les mois suivants. */
  warning?: { code: "PAYMENT_EXCEEDS_PERIOD"; surplusFcfa: number }
}

export const addSchoolPayment = (tenantId: string, payload: AddSchoolPaymentPayload) =>
  api.post<AddSchoolPaymentResponse>(`/admin/schools/${tenantId}/payments`, payload).then((response) => response.data)

/** Plan personnalisé : montant négocié, périodicité, quotas, mode SMS, commission. */
export const updateSchoolPlan = (tenantId: string, payload: SchoolPlanPayload) =>
  api.put<{ plan: SchoolPlan }>(`/admin/schools/${tenantId}/plan`, payload).then((response) => response.data.plan)

export const sendSchoolPaymentReminder = (tenantId: string) =>
  api.post<SchoolPaymentReminderResponse>(`/admin/schools/${tenantId}/payments/reminder`).then((response) => response.data)

export const getSmsDashboard = () =>
  api.get<SmsDashboardResponse>("/admin/sms/dashboard").then((response) => response.data)

export const getSmsPlatformConfig = () =>
  api.get<SmsPlatformConfigResponse>("/admin/sms/platform-config").then((response) => response.data)

export const updateSmsPlatformConfig = (payload: UpdateSmsPlatformConfigPayload) =>
  api.patch<{ success: boolean }>("/admin/sms/platform-config", payload).then((response) => response.data)

export const getSmsPlatformAudit = (limit = 50) =>
  api
    .get<{ items: SmsPlatformAuditItem[] }>("/admin/sms/platform-audit", { params: { limit } })
    .then((response) => response.data.items)

export const getGlobalSmsTemplates = () =>
  api.get<{ items: SmsTemplateItem[] }>("/admin/sms/templates").then((response) => response.data.items)

const sanitizeSmsTemplatePayload = (payload: { message_template: string; variables: string[] }) => ({
  message_template: payload.message_template.trim(),
  variables: Array.from(
    new Set(
      payload.variables
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    )
  ),
})

export const updateGlobalSmsTemplate = (type: SmsTemplateType, payload: { message_template: string; variables: string[] }) =>
  api
    .put<{ success: boolean }>(`/admin/sms/templates/${type}`, sanitizeSmsTemplatePayload(payload))
    .then((response) => response.data)

export const getTenantSmsTemplates = (tenantId: string) =>
  api.get<{ items: SmsTemplateItem[] }>(`/admin/sms/templates/${tenantId}`).then((response) => response.data.items)

export const updateTenantSmsTemplate = (
  tenantId: string,
  type: SmsTemplateType,
  payload: { message_template: string; variables: string[] }
) =>
  api
    .put<{ success: boolean }>(
      `/admin/sms/templates/${tenantId}/${type}`,
      sanitizeSmsTemplatePayload(payload)
    )
    .then((response) => response.data)

export const resetTenantSmsTemplate = (tenantId: string, type: SmsTemplateType) =>
  api.delete<{ success: boolean }>(`/admin/sms/templates/${tenantId}/${type}`).then((response) => response.data)

export const getMaintenanceConfig = () =>
  api.get<MaintenanceConfigResponse>("/admin/maintenance").then((response) => response.data)

export const updateMaintenanceConfig = (payload: { maintenance_mode: boolean; maintenance_message: string }) =>
  api.patch<{ success: boolean }>("/admin/maintenance", payload).then((response) => response.data)

export const clearAdminCache = () =>
  api.delete<{ success: boolean }>("/admin/cache").then((response) => response.data)

export const updateSchoolSmsFeatureConfig = (
  tenantId: string,
  // Mode SMS et commission : plan de l'école (updateSchoolPlan).
  payload: {
    sms_cap_per_student?: number
    useRealHours?: boolean
    geoCheckEnabled?: boolean
  }
) =>
  api.patch<SchoolSmsFeatureConfig>(`/admin/schools/${tenantId}/features`, payload).then((response) => response.data)

export const syncSchoolSmsCommission = (tenantId: string, month?: string) =>
  api.post<{
    month: string
    total_subscriptions_fcfa: number
    commission_pct: number
    commission_due_fcfa: number
    commission_paid_fcfa: number
  }>(`/admin/schools/${tenantId}/sms-feature/sync-commission`, undefined, {
    params: month ? { month } : undefined,
  }).then((response) => response.data)

export const recordSchoolCommissionReceived = (
  tenantId: string,
  payload: {
    period_month: string
    amount_fcfa: number
    payment_method?: "cash" | "momo_mtn" | "momo_orange" | "bank_transfer"
    notes?: string
    idempotency_key: string
  }
) =>
  api.post<{
    period_month: string
    commission_due_fcfa: number
    commission_paid_fcfa: number
    commission_remaining_fcfa: number
    overpaid: boolean
  }>(`/admin/schools/${tenantId}/sms-feature/record-commission-received`, payload).then((response) => response.data)

export type SchoolCommissionPaymentItem = {
  id: string
  period_month: string
  amount_fcfa: number
  payment_method: string | null
  notes: string | null
  created_at: string
}

export const getSchoolCommissionPayments = (tenantId: string, month?: string) =>
  api
    .get<{ items: SchoolCommissionPaymentItem[] }>(`/admin/schools/${tenantId}/sms-feature/payments`, {
      params: month ? { month } : undefined,
    })
    .then((response) => response.data.items)

export const getSchoolSmsFeatureStats = (tenantId: string) =>
  api.get<SchoolSmsFeatureStats>(`/admin/schools/${tenantId}/sms-feature/stats`).then((response) => response.data)

export const getSmsFeatureGlobalStats = (month?: string) =>
  api
    .get<{ items: SmsFeatureGlobalStatsItem[] }>("/admin/sms-feature/global-stats", {
      params: month ? { month } : undefined,
    })
    .then((response) => response.data.items)

/** Revenus SMS d'une année plateforme : mois ciblé (par défaut le mois de référence) et N-1. */
export const getSmsFeatureGlobalYearStats = (schoolYear: string, month?: string) =>
  api
    .get<SmsFeatureGlobalYearStats>("/admin/sms-feature/global-stats", {
      params: month ? { school_year: schoolYear, month } : { school_year: schoolYear },
    })
    .then((response) => response.data)

export const setMidYearFlag = async (tenantId: string, enabled: boolean): Promise<void> => {
  await api.patch<{ success: boolean }>(`/admin/schools/${tenantId}/mid-year-flag`, { enabled })
}

export type MidyearImportType = "levels" | "subjects" | "rooms" | "classes" | "students" | "teacher_assignments" | "payments"

export type MidyearMappingField = {
  sourceColumnLabel: string
  targetField: string
  isRequired: boolean
  translations: Array<{ sourceValue: string; targetValue: string }>
}

export type MidyearMappingProfile = {
  id: string
  importType: string
  label: string | null
  isActive: boolean
  fields: MidyearMappingField[]
}

export type MidyearImportAnalysis = {
  headers: string[]
  rowCount: number
  matchedFields: MidyearMappingField[]
  missingTargets: string[]
  profile: MidyearMappingProfile | null
  distinctValuesByColumn: Record<string, string[]>
}

const midyearImportUrl = (tenantId: string, importType: MidyearImportType, suffix: string) =>
  `/admin/schools/${tenantId}/midyear-import/${importType}/${suffix}`

const midyearFileForm = (file: File): FormData => {
  const form = new FormData()
  form.append("file", file)
  return form
}

export const getMidyearMappingProfile = async (tenantId: string, importType: MidyearImportType): Promise<MidyearMappingProfile | null> => {
  const response = await api.get<{ profile: MidyearMappingProfile | null }>(midyearImportUrl(tenantId, importType, "profile"))
  return response.data.profile
}

export const saveMidyearMappingProfile = async (
  tenantId: string,
  importType: MidyearImportType,
  input: { label?: string; fields: MidyearMappingField[] }
): Promise<MidyearMappingProfile> => {
  const response = await api.put<{ profile: MidyearMappingProfile }>(midyearImportUrl(tenantId, importType, "profile"), {
    label: input.label,
    fields: input.fields.map(({ sourceColumnLabel, targetField, translations }) => ({ sourceColumnLabel, targetField, translations })),
  })
  return response.data.profile
}

export type MidyearRecoveryImpact = {
  profilesCreated: number; profilesReused: number
  classesCreated: number; classesReused: number
  enrollmentsCreated: number; enrollmentsReused: number
  paymentsCreated: number; paymentsReused: number
  assignmentsCreated?: number
}
export type MidyearRecoveryPreview = {
  schoolYearId: string
  validRows: Array<{ rowNumber: number; values: Record<string, string> }>
  errors: Array<{ rowNumber: number; reason: string; column?: string; value?: string }>
  totalRows: number
  impact: MidyearRecoveryImpact
  classesWithoutTeacherAssignments: number
  classesWithoutHomeroomTeacher?: Array<{ id: string; name: string }>
  previewToken: string
}
export type MidyearRecoveryResult = {
  createdCount: number; reusedCount: number
  errors: MidyearRecoveryPreview["errors"]; totalRows: number; impact: MidyearRecoveryImpact
  classesWithoutHomeroomTeacher?: Array<{ id: string; name: string }>
}
export const analyzeMidyearImport = async (tenantId: string, importType: MidyearImportType, file: File, yearId: string): Promise<MidyearImportAnalysis> => {
  const response = await api.post<MidyearImportAnalysis>(midyearImportUrl(tenantId, importType, "analyze"), midyearFileForm(file), { params: { school_year_id: yearId }, timeout: IMPORT_REQUEST_TIMEOUT_MS })
  return response.data
}
export const previewMidyearImport = async (tenantId: string, importType: MidyearImportType, file: File, yearId: string): Promise<MidyearRecoveryPreview> => {
  const response = await api.post<MidyearRecoveryPreview>(midyearImportUrl(tenantId, importType, "preview"), midyearFileForm(file), { params: { school_year_id: yearId }, timeout: IMPORT_REQUEST_TIMEOUT_MS })
  return response.data
}
export const confirmMidyearImport = async (tenantId: string, importType: MidyearImportType, file: File, yearId: string, previewToken: string): Promise<MidyearRecoveryResult> => {
  const response = await api.post<MidyearRecoveryResult>(midyearImportUrl(tenantId, importType, "confirm"), midyearFileForm(file), { params: { school_year_id: yearId, preview_token: previewToken }, timeout: IMPORT_REQUEST_TIMEOUT_MS })
  return response.data
}
