import { z } from "zod"

import { apiClient } from "@/shared/api/client"
import { asNullableString, asNumber, asString, isRecord } from "@/shared/utils/parsers"

export type TeachingType = "general" | "technical" | "mixed" | "primaire" | "secondaire" | "superieur" | "mixte"
export type SchoolPlan = "essential" | "pro" | "establishment"

export type PositionPermission = string

export type PositionItem = {
  id: string
  name: string
  permissions: PositionPermission[]
  assignmentsCount: number
}

export type AssignableUser = {
  id: string
  name: string
  role: string
  email: string | null
  phone: string | null
  assignedPositions: Array<{
    id: string
    name: string
  }>
  positions: string[]
  permissions: string[]
}

export type SchoolConfigData = {
  school: {
    name: string
    subdomain: string
    plan: SchoolPlan
    city: string
    address: string
    teachingType: TeachingType
    maxUsers: number
    currentUsers: number
    totalUsers: number
    adminUsersCount: number
    logoUrl: string | null
    /** Cachet / signature des bulletins : absents tant que l'API ne les renvoie pas (undefined = inconnu, null = non importé). */
    stampUrl?: string | null
    signatureUrl?: string | null
    activeSchoolYear: string | null
    canEditSmsTemplate: boolean
    allowTeacherQrSkip: boolean
    /** Minutes de retard tolérées au pointage enseignant (statut « en retard », heures courtes). */
    teacherLateToleranceMinutes: number
    evaluationGraceDays: number
    evaluationLateDays: number
  }
  limits: {
    maxAdminPositions: number
  }
  positions: PositionItem[]
  users: AssignableUser[]
}

export type ChangePasswordInput = {
  currentPassword: string
  newPassword: string
}

export type CreateAdministrativeUserInput = {
  name: string
  email?: string
  phone?: string
  password: string
}

export type UpdateAdministrativeUserInput = {
  id: string
  name?: string
  email?: string | null
  phone?: string | null
}

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

const asAssignedPositions = (value: unknown): Array<{ id: string; name: string }> => {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      if (!isRecord(item)) {
        return null
      }
      const id = asString(item.id)
      const name = asString(item.name)
      if (!id || !name) {
        return null
      }
      return { id, name }
    })
    .filter((item): item is { id: string; name: string } => item !== null)
}



const parseTeachingType = (value: unknown): TeachingType => {
  if (
    value === "general" ||
    value === "technical" ||
    value === "mixed" ||
    value === "primaire" ||
    value === "secondaire" ||
    value === "superieur" ||
    value === "mixte"
  ) {
    return value
  }

  return "general"
}

const parseSchoolPlan = (value: unknown): SchoolPlan => {
  if (value === "essential" || value === "pro" || value === "establishment") {
    return value
  }

  return "essential"
}

const parsePosition = (value: unknown): PositionItem => {
  const row = isRecord(value) ? value : {}

  return {
    id: asString(row.id),
    name: asString(row.name, "Poste"),
    permissions: Array.isArray(row.permissions)
      ? row.permissions.filter((item): item is string => typeof item === "string")
      : [],
    assignmentsCount: asNumber(row.assignmentsCount ?? row.assignments_count, 0),
  }
}

const parseUser = (value: unknown): AssignableUser => {
  const row = isRecord(value) ? value : {}

  return {
    id: asString(row.id),
    name: asString(row.name, "Utilisateur"),
    role: asString(row.role, "user"),
    email: asNullableString(row.email),
    phone: asNullableString(row.phone),
    assignedPositions: asAssignedPositions(row.assignedPositions ?? row.assigned_positions),
    positions: asStringArray(row.positions ?? row.positionNames ?? row.position_names),
    permissions: asStringArray(row.permissions),
  }
}

const parseConfigEnvelope = (value: unknown): SchoolConfigData => {
  const payload = isRecord(value) ? value : {}

  const schoolRaw = isRecord(payload.school) ? payload.school : {}
  const limitsRaw = isRecord(payload.limits) ? payload.limits : {}
  const positionsRaw = Array.isArray(payload.positions) ? payload.positions : []
  const usersRaw = Array.isArray(payload.users) ? payload.users : []

  return {
    school: {
      name: asString(schoolRaw.name),
      subdomain: asString(schoolRaw.subdomain),
      plan: parseSchoolPlan(schoolRaw.plan),
      city: asString(schoolRaw.city),
      address: asString(schoolRaw.address),
      teachingType: parseTeachingType(schoolRaw.teachingType ?? schoolRaw.teaching_type),
      maxUsers: asNumber(schoolRaw.maxUsers ?? schoolRaw.max_users, 0),
      currentUsers: asNumber(schoolRaw.currentUsers ?? schoolRaw.current_users, 0),
      totalUsers: asNumber(schoolRaw.totalUsers ?? schoolRaw.total_users, 0),
      adminUsersCount: asNumber(schoolRaw.adminUsersCount ?? schoolRaw.admin_users_count, 0),
      logoUrl: asNullableString(schoolRaw.logoUrl ?? schoolRaw.logo_url),
      ...("stampUrl" in schoolRaw || "stamp_url" in schoolRaw ? { stampUrl: asNullableString(schoolRaw.stampUrl ?? schoolRaw.stamp_url) } : {}),
      ...("signatureUrl" in schoolRaw || "signature_url" in schoolRaw ? { signatureUrl: asNullableString(schoolRaw.signatureUrl ?? schoolRaw.signature_url) } : {}),
      activeSchoolYear: asNullableString(schoolRaw.activeSchoolYear ?? schoolRaw.active_school_year),
      canEditSmsTemplate: Boolean(schoolRaw.canEditSmsTemplate ?? schoolRaw.can_edit_sms_template),
      allowTeacherQrSkip: Boolean(
        schoolRaw.allowTeacherQrSkip ?? schoolRaw.allow_teacher_qr_skip
      ),
      teacherLateToleranceMinutes: asNumber(
        schoolRaw.teacherLateToleranceMinutes ?? schoolRaw.teacher_late_tolerance_minutes,
        15
      ),
      evaluationGraceDays: asNumber(schoolRaw.evaluationGraceDays ?? schoolRaw.evaluation_grace_days, 7),
      evaluationLateDays: asNumber(schoolRaw.evaluationLateDays ?? schoolRaw.evaluation_late_days, 14),
    },
    limits: {
      maxAdminPositions: asNumber(limitsRaw.max_admin_positions ?? limitsRaw.maxAdminPositions, 0),
    },
    positions: positionsRaw.map((entry) => parsePosition(entry)),
    users: usersRaw.map((entry) => parseUser(entry)),
  }
}

const parseSchoolInfo = (value: unknown): SchoolConfigData["school"] => {
  const payload = isRecord(value) ? value : {}

  return {
    name: asString(payload.name),
    subdomain: asString(payload.subdomain),
    plan: parseSchoolPlan(payload.plan),
    city: asString(payload.city),
    address: asString(payload.address),
    teachingType: parseTeachingType(payload.teachingType ?? payload.teaching_type),
    maxUsers: asNumber(payload.maxUsers ?? payload.max_users, 0),
    currentUsers: asNumber(payload.currentUsers ?? payload.current_users, 0),
    totalUsers: asNumber(payload.totalUsers ?? payload.total_users, 0),
    adminUsersCount: asNumber(payload.adminUsersCount ?? payload.admin_users_count, 0),
    logoUrl: asNullableString(payload.logoUrl ?? payload.logo_url),
    activeSchoolYear: asNullableString(payload.activeSchoolYear ?? payload.active_school_year),
    canEditSmsTemplate: false,
    allowTeacherQrSkip: false,
    teacherLateToleranceMinutes: asNumber(payload.teacherLateToleranceMinutes ?? payload.teacher_late_tolerance_minutes, 15),
    evaluationGraceDays: asNumber(payload.evaluationGraceDays ?? payload.evaluation_grace_days, 7),
    evaluationLateDays: asNumber(payload.evaluationLateDays ?? payload.evaluation_late_days, 14),
  }
}

export type SchoolSmsTemplateResponse = {
  enabledBySuperAdmin: boolean
  source: "school" | "global" | "default"
  messageTemplate: string
  variables: string[]
  updatedAt: string | null
}

export type SchoolSmsFeatureSettings = {
  is_enabled: boolean
  monetize_parent_alerts: boolean
  commission_pct: number
  sms_unit_price_fcfa: number | null
  mandatory_at_enrollment: boolean
  imposed_duration_months: 1 | 3 | 6 | 12 | null
  show_on_school_receipt: boolean
  use_real_hours: boolean
  geo_check_enabled: boolean
  checkout_tolerance_minutes: number
}

export const fetchSchoolConfig = async (): Promise<SchoolConfigData> => {
  const response = await apiClient.get("/permissions/config/school")
  return parseConfigEnvelope(response.data)
}

// Seuls les consommateurs autorisés à settings.positions utilisent ce contrat.
// Aucun refus d’autorisation ne déclenche un repli vers un autre endpoint.
export const fetchAdministrationConfig = async (): Promise<SchoolConfigData> => {
  const response = await apiClient.get("/permissions/config")
  return parseConfigEnvelope(response.data)
}

export const fetchSchoolInfo = async (): Promise<SchoolConfigData> => {
  const response = await apiClient.get("/school/info")
  return {
    school: parseSchoolInfo(response.data), limits: { maxAdminPositions: 0 }, positions: [], users: [],
  }
}

const permissionCatalogueSchema = z.object({
  version: z.literal(1),
  permissions: z.array(z.object({
    key: z.string().min(1),
    domain: z.string().min(1),
    domainLabel: z.string().min(1),
    label: z.string().min(1),
    requiredPermissions: z.array(z.string()),
    activationDependencies: z.array(z.object({
      feature: z.string().min(1), label: z.string().min(1), enabled: z.boolean(),
    })),
    available: z.boolean(),
    unavailableReason: z.string().min(1).nullable(),
  })),
}).superRefine((catalogue, ctx) => {
  const keys = new Set(catalogue.permissions.map((permission) => permission.key))
  if (keys.size !== catalogue.permissions.length) {
    ctx.addIssue({ code: "custom", message: "Le catalogue contient des permissions en double." })
  }
  for (const permission of catalogue.permissions) {
    if (permission.requiredPermissions.some((key) => !keys.has(key)) ||
        (permission.available && permission.activationDependencies.some((dependency) => !dependency.enabled)) ||
        (permission.available && permission.unavailableReason !== null) ||
        (!permission.available && !permission.unavailableReason)) {
      ctx.addIssue({ code: "custom", message: "Les dépendances du catalogue sont incohérentes." })
    }
  }
})

export type PermissionCatalogue = z.infer<typeof permissionCatalogueSchema>
export type CataloguePermission = PermissionCatalogue["permissions"][number]

export const fetchPermissionCatalogue = async (): Promise<PermissionCatalogue> => {
  const response = await apiClient.get("/permissions/catalogue")
  return permissionCatalogueSchema.parse(response.data)
}

export const getSchoolStudentAbsenceSmsTemplate = async (): Promise<SchoolSmsTemplateResponse> => {
  const response = await apiClient.get<SchoolSmsTemplateResponse>("/notifications/templates/student-absence")
  return response.data
}

export const updateSchoolStudentAbsenceSmsTemplate = async (payload: {
  message_template: string
  variables: string[]
}): Promise<void> => {
  await apiClient.put("/notifications/templates/student-absence", payload)
}

export const resetSchoolStudentAbsenceSmsTemplate = async (): Promise<void> => {
  await apiClient.delete("/notifications/templates/student-absence")
}

export const getSchoolSmsFeatureSettings = async (): Promise<SchoolSmsFeatureSettings> => {
  const response = await apiClient.get<SchoolSmsFeatureSettings>("/settings/sms-price")
  return response.data
}

export const updateSchoolSmsUnitPrice = async (
  smsUnitPriceFcfa: number
): Promise<SchoolSmsFeatureSettings> => {
  const response = await apiClient.patch<SchoolSmsFeatureSettings>("/settings/sms-price", {
    sms_unit_price_fcfa: smsUnitPriceFcfa,
  })
  return response.data
}

export const updateParentAlertSettings = async (input: {
  smsUnitPriceFcfa: number
  mandatoryAtEnrollment: boolean
  imposedDurationMonths: 1 | 3 | 6 | 12 | null
  showOnSchoolReceipt: boolean
}): Promise<SchoolSmsFeatureSettings> => {
  const response = await apiClient.patch<SchoolSmsFeatureSettings>("/settings/parent-alerts", {
    sms_unit_price_fcfa: input.smsUnitPriceFcfa,
    mandatory_at_enrollment: input.mandatoryAtEnrollment,
    imposed_duration_months: input.imposedDurationMonths,
    show_on_school_receipt: input.showOnSchoolReceipt,
  })
  return response.data
}

export const updateRealHoursConfig = async (
  checkoutToleranceMinutes: number
): Promise<{ success: true; checkoutToleranceMinutes: number }> => {
  const response = await apiClient.patch<{ success: true; checkoutToleranceMinutes: number }>(
    "/school/settings/real-hours-config",
    { checkoutToleranceMinutes }
  )
  return response.data
}

export const updateSchoolInfo = async (payload: {
  name?: string
  city?: string
  address?: string
  teachingType?: TeachingType
  /** Seul le retrait (null) est accepté par l'API : tout nouveau logo passe par l'import. */
  logoUrl?: null
  allowTeacherQrSkip?: boolean
  teacherLateToleranceMinutes?: number
  evaluationGraceDays?: number
  evaluationLateDays?: number
}): Promise<void> => {
  await apiClient.patch("/permissions/config/school", {
    name: payload.name,
    city: payload.city,
    address: payload.address,
    teachingType: payload.teachingType,
    ...(payload.logoUrl !== undefined ? { logoUrl: payload.logoUrl } : {}),
    ...(payload.allowTeacherQrSkip !== undefined
      ? { allowTeacherQrSkip: payload.allowTeacherQrSkip }
      : {}),
    ...(payload.teacherLateToleranceMinutes !== undefined
      ? { teacherLateToleranceMinutes: payload.teacherLateToleranceMinutes }
      : {}),
    ...(payload.evaluationGraceDays !== undefined ? { evaluationGraceDays: payload.evaluationGraceDays } : {}),
    ...(payload.evaluationLateDays !== undefined ? { evaluationLateDays: payload.evaluationLateDays } : {}),
  })
}

export const updateSchoolLimit = async (maxAdminPositions: number): Promise<void> => {
  await apiClient.patch("/permissions/config/limits", {
    max_admin_positions: maxAdminPositions,
  })
}

export const deletePosition = async (positionId: string): Promise<void> => {
  await apiClient.delete(`/permissions/positions/${positionId}`)
}

export const assignUserToPosition = async (positionId: string, userId: string): Promise<void> => {
  await apiClient.post(`/permissions/positions/${positionId}/assign`, {
    userId,
  })
}

export const unassignUserFromPosition = async (positionId: string, userId: string): Promise<void> => {
  await apiClient.delete(`/permissions/positions/${positionId}/assign/${userId}`)
}

export const createAdministrativeUser = async (
  payload: CreateAdministrativeUserInput
): Promise<AssignableUser> => {
  const response = await apiClient.post("/permissions/users", payload)
  const envelope = isRecord(response.data) ? response.data : {}
  return parseUser(envelope.user)
}

export const updateAdministrativeUser = async (
  payload: UpdateAdministrativeUserInput
): Promise<AssignableUser> => {
  const response = await apiClient.put(`/permissions/users/${payload.id}`, {
    ...(payload.name !== undefined ? { name: payload.name } : {}),
    ...(payload.email !== undefined ? { email: payload.email } : {}),
    ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
  })
  const envelope = isRecord(response.data) ? response.data : {}
  return parseUser(envelope.user)
}

export const deleteAdministrativeUser = async (userId: string): Promise<void> => {
  await apiClient.delete(`/permissions/users/${userId}`)
}

export const resetAdministrativeUserPassword = async (
  userId: string,
  newPassword: string
): Promise<void> => {
  await apiClient.post(`/permissions/users/${userId}/reset-password`, {
    newPassword,
  })
}

// Le backend révoque toutes les sessions au changement de mot de passe puis
// réémet un accessToken frais pour la session courante (+ nouveau refresh cookie).
// On le retourne pour que l'appelant remplace le token invalidé en mémoire.
export const changePassword = async (
  payload: ChangePasswordInput
): Promise<{ accessToken?: string }> => {
  const response = await apiClient.post<{ accessToken?: string }>("/auth/change-password", {
    current_password: payload.currentPassword,
    new_password: payload.newPassword,
  })
  return { accessToken: response.data?.accessToken }
}

export const createPosition = async (payload: {
  name: string
  permissions: string[]
}): Promise<PositionItem> => {
  const response = await apiClient.post("/permissions/positions", payload)
  const envelope = isRecord(response.data) ? response.data : {}
  return parsePosition(envelope["position"])
}

export const updatePosition = async (payload: {
  id: string
  name: string
  permissions?: string[]
}): Promise<PositionItem> => {
  const response = await apiClient.put(`/permissions/positions/${payload.id}`, {
    name: payload.name,
    ...(payload.permissions !== undefined ? { permissions: payload.permissions } : {}),
  })
  const envelope = isRecord(response.data) ? response.data : {}
  return parsePosition(envelope["position"])
}

// ─── Identité visuelle des documents (logo, cachet et signature du chef de l'établissement) ───

export type SchoolImageMeta = {
  fileName: string | null
  mime: string | null
  sizeBytes: number | null
  width: number | null
  height: number | null
  updatedAt: string | null
}

export type SchoolIdentity = {
  logo: SchoolImageMeta | null
  seal: (SchoolImageMeta & { removeWhite: boolean }) | null
  /** Anciennes images séparées (toujours lisibles, supprimables). */
  legacy: { stamp: boolean; signature: boolean }
}

export type LegacySealKind = "stamp" | "signature"
export type SchoolImageKind = "logo" | "seal"

const IDENTITY_BASE = "/permissions/config/school"
/** Un envoi de 2 Mo sur réseau mobile dépasse le délai de 15 s des requêtes JSON. */
const UPLOAD_TIMEOUT_MS = 60_000

const multipart = (file: File): FormData => {
  const formData = new FormData()
  formData.append("file", file)
  return formData
}

export const fetchSchoolIdentity = async (): Promise<SchoolIdentity> => {
  const response = await apiClient.get<SchoolIdentity>(`${IDENTITY_BASE}/identity`)
  return response.data
}

/** Valide et traite le fichier côté serveur sans rien enregistrer ; renvoie l'image à prévisualiser. */
export const previewSchoolImage = async (
  kind: SchoolImageKind,
  file: File,
  removeWhite: boolean,
  signal?: AbortSignal
): Promise<Blob> => {
  const response = await apiClient.post<Blob>(`${IDENTITY_BASE}/image-preview`, multipart(file), {
    params: { kind, removeWhite },
    responseType: "blob",
    timeout: UPLOAD_TIMEOUT_MS,
    signal,
  })
  return response.data
}

export const saveSchoolSeal = async (
  file: File,
  removeWhite: boolean,
  onProgress?: (percent: number) => void
): Promise<SchoolIdentity> => {
  const response = await apiClient.put<SchoolIdentity>(`${IDENTITY_BASE}/seal`, multipart(file), {
    params: { removeWhite },
    timeout: UPLOAD_TIMEOUT_MS,
    onUploadProgress: (event) => {
      if (event.total) onProgress?.(Math.round((event.loaded / event.total) * 100))
    },
  })
  return response.data
}

export const setSealRemoveWhite = async (removeWhite: boolean): Promise<SchoolIdentity> => {
  const response = await apiClient.patch<SchoolIdentity>(`${IDENTITY_BASE}/seal/background`, { removeWhite })
  return response.data
}

export const deleteSchoolSeal = async (): Promise<SchoolIdentity> => {
  const response = await apiClient.delete<SchoolIdentity>(`${IDENTITY_BASE}/seal`)
  return response.data
}

/** Lecture authentifiée (jamais d'URL publique) : le navigateur reçoit un Blob. */
export const fetchSealImage = async (variant: "processed" | "original" = "processed"): Promise<Blob> => {
  const response = await apiClient.get<Blob>(`${IDENTITY_BASE}/seal/image`, {
    params: { variant },
    responseType: "blob",
  })
  return response.data
}

/** Lecture authentifiée du logo (stockage privé) : le navigateur reçoit un Blob. */
export const fetchLogoImage = async (): Promise<Blob> => {
  const response = await apiClient.get<Blob>(`${IDENTITY_BASE}/logo/image`, { responseType: "blob" })
  return response.data
}

export const fetchLegacySealImage = async (kind: LegacySealKind): Promise<Blob> => {
  const response = await apiClient.get<Blob>(`${IDENTITY_BASE}/seal/legacy/${kind}/image`, { responseType: "blob" })
  return response.data
}

export const deleteLegacySeal = async (kind: LegacySealKind): Promise<SchoolIdentity> => {
  const response = await apiClient.delete<SchoolIdentity>(`${IDENTITY_BASE}/seal/legacy/${kind}`)
  return response.data
}

export const uploadSchoolLogo = async (
  file: File,
  onProgress?: (percent: number) => void
): Promise<SchoolIdentity> => {
  const response = await apiClient.post<SchoolIdentity>(`${IDENTITY_BASE}/logo`, multipart(file), {
    timeout: UPLOAD_TIMEOUT_MS,
    onUploadProgress: (event) => {
      if (event.total) onProgress?.(Math.round((event.loaded / event.total) * 100))
    },
  })
  return response.data
}

/** Le serveur télécharge l'image UNE fois, la valide et en conserve une copie. */
export const importSchoolLogoFromUrl = async (url: string): Promise<SchoolIdentity> => {
  const response = await apiClient.post<SchoolIdentity>(`${IDENTITY_BASE}/logo/from-url`, { url }, { timeout: UPLOAD_TIMEOUT_MS })
  return response.data
}

export const deleteSchoolLogo = async (): Promise<SchoolIdentity> => {
  const response = await apiClient.delete<SchoolIdentity>(`${IDENTITY_BASE}/logo`)
  return response.data
}
