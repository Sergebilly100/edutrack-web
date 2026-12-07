import { apiClient } from "@/shared/api/client"

/** Cahier de textes : toutes les requêtes du module (direction, professeur, parent). */

export type LessonLogSessionStatus = "late" | "to_write" | "to_validate" | "published"
export type LessonLogEntryStatus = "draft" | "submitted" | "published"
export type HomeworkType = "exercises" | "lesson" | "research" | "presentation"

export type Homework = { type: HomeworkType; description: string | null; dueDate: string | null }

export type LessonLogSession = {
  scheduleId: string
  sessionDate: string
  teacherId: string
  teacherName: string
  classId: string
  className: string
  levelId: string | null
  subjectId: string | null
  subjectName: string
  startTime: string
  endTime: string
  roomName: string | null
  checkedInAt: string | null
  status: LessonLogSessionStatus
  daysSinceSession: number
  lastReminderAt: string | null
  entry: null | {
    id: string
    status: LessonLogEntryStatus
    content: string
    homework: Homework | null
    attachmentCount: number
    correctionRequested: boolean
    correctionComment: string | null
    modifiedAfterPublication: boolean
    publishedAt: string | null
    submittedAt: string | null
  }
}

export type LessonLogAttachment = { id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string }

export type LessonLogEntry = {
  id: string
  scheduleId: string
  sessionDate: string
  classId: string
  className: string
  subjectId: string | null
  subjectName: string
  teacherId: string
  teacherName: string
  startTime: string
  endTime: string
  roomName: string | null
  content: string
  homework: Homework | null
  status: LessonLogEntryStatus
  groupId: string | null
  submittedAt: string | null
  publishedAt: string | null
  validatedAt: string | null
  validatedByName: string | null
  correctionRequested: boolean
  correctionRequestedAt: string | null
  correctionComment: string | null
  modifiedAfterPublication: boolean
  createdAt: string
  updatedAt: string
  attachments: LessonLogAttachment[]
}

export type SessionKey = { scheduleId: string; sessionDate: string }

// ── Direction ───────────────────────────────────────────────────────────────

export type DirectionFilters = { schoolYearId?: string; gradingPeriodId?: string; classId?: string; month?: string; search?: string }

export type LessonLogSummary = {
  schoolYearId: string | null
  gradingPeriodId: string | null
  /** Mois (AAAA-MM) de l'année scolaire pour le filtre, du plus récent au plus ancien. */
  months: string[]
  held: number
  written: number
  writtenRate: number | null
  toWrite: number
  late: number
  toValidate: number
  published: number
  correctionRequested: number
  modifiedAfterPublication: number
  teachersToRemind: number
  lateThresholdHours: number
  validationRequired: boolean
  autoReminderEnabled: boolean
  autoReminderTime: string
}

export type LessonLogDetail = {
  session: LessonLogSession
  entry: LessonLogEntry | null
  history: Array<{ action: string; actorName: string | null; createdAt: string }>
  steps: { held: boolean; reminderSent: boolean; written: boolean; published: boolean }
  lastReminder: null | { sentAt: string | null; sentByName: string | null; isAutomatic: boolean; message: string }
  reminderCount: number
  teacherRecentEntries: Array<{ id: string; className: string; subjectName: string; sessionDate: string; content: string }>
  validationRequired: boolean
  /** Notes spontanées données pendant la séance (note sur 20 ou bonus / malus) : vide s'il n'y en a pas eu. */
  spontaneousGrades?: LessonSpontaneousGrade[]
}

export type LessonSpontaneousGrade = {
  studentId: string
  studentName: string
  kind: "grade" | "bonus"
  score: number | null
  maxScore: number | null
  points: number | null
  comment: string | null
}

export type ReminderHistoryItem = {
  id: string
  message: string
  template: string
  status: "scheduled" | "sent" | "cancelled"
  isAutomatic: boolean
  scheduledFor: string | null
  sentAt: string | null
  sentByName: string | null
  createdAt: string
}

export type LessonLogSettings = {
  lateThresholdHours: number
  validationRequired: boolean
  autoReminderEnabled: boolean
  autoReminderTime: string
  trackingStartDate: string
  timezone: string
  allowedMimeTypes: string[]
  maxFileSizeMb: number
  maxFilesPerEntry: number
  contentSuggestions: string[]
  quietHoursStart: string
  quietHoursEnd: string
  digestTimes: string[]
  dailyCapPerChild: number
  evaluationGroupMinutes: number
  updatedAt: string | null
}

const clean = <T extends Record<string, unknown>>(params: T) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== "")) as Partial<T>

export const fetchLessonLogSummary = async (filters: DirectionFilters): Promise<LessonLogSummary> =>
  (await apiClient.get("/cahier-textes/summary", { params: clean(filters) })).data

export const fetchLessonLogLateBadge = async (): Promise<{ late: number }> =>
  (await apiClient.get("/cahier-textes/late-badge")).data

export const fetchLessonLogSessions = async (
  filters: DirectionFilters & { status: LessonLogSessionStatus; page?: number; limit?: number },
): Promise<{ items: LessonLogSession[]; page: number; limit: number; hasMore: boolean }> =>
  (await apiClient.get("/cahier-textes/sessions", { params: clean(filters) })).data

export const fetchLessonLogDetail = async (key: SessionKey): Promise<LessonLogDetail> =>
  (await apiClient.get(`/cahier-textes/sessions/${key.scheduleId}/${key.sessionDate}`)).data

export const publishLessonLogEntries = async (entryIds: string[]): Promise<{ published: number; skipped: Array<{ entryId: string; reason: string }> }> =>
  (await apiClient.post("/cahier-textes/entries/publish", { entryIds })).data

export const requestLessonLogCorrection = async (input: { entryId: string; comment: string }) =>
  (await apiClient.post(`/cahier-textes/entries/${input.entryId}/request-correction`, { comment: input.comment })).data

export const archiveLessonLogEntry = async (entryId: string) =>
  (await apiClient.post(`/cahier-textes/entries/${entryId}/archive`)).data

export type ReminderTemplate = "courteous" | "urgent" | "period_end" | "general"

export const sendLessonLogReminders = async (input: {
  sessions: SessionKey[]
  template: ReminderTemplate
  message: string
  sendAt: "now" | "tomorrow_morning"
}): Promise<{ teachers: number; sessions: number; scheduledFor: string | null; skipped: SessionKey[] }> =>
  (await apiClient.post("/cahier-textes/reminders", input)).data

export const fetchReminderHistory = async (key: SessionKey): Promise<ReminderHistoryItem[]> =>
  (await apiClient.get("/cahier-textes/reminders", { params: key })).data.items

export const fetchLessonLogSettings = async (): Promise<LessonLogSettings> =>
  (await apiClient.get("/cahier-textes/settings")).data

export const updateLessonLogSettings = async (input: Partial<Omit<LessonLogSettings, "updatedAt">>): Promise<LessonLogSettings> =>
  (await apiClient.put("/cahier-textes/settings", input)).data

export const downloadAsStaff = async (attachmentId: string): Promise<{ url: string; fileName: string }> =>
  (await apiClient.get(`/cahier-textes/attachments/${attachmentId}/download`)).data

// ── Professeur ──────────────────────────────────────────────────────────────

export type TeacherLessonLogList = {
  schoolYearId: string | null
  periods: Array<{ id: string; label: string; startDate: string; endDate: string }>
  /** Mois (AAAA-MM) de l'année scolaire pour le filtre, du plus récent au plus ancien. */
  months: string[]
  classes: Array<{ id: string; name: string }>
  gradingPeriodId: string | null
  classId: string | null
  pending: LessonLogSession[]
  entries: LessonLogSession[]
  validationRequired: boolean
}

export type TeacherSessionContext = {
  session: LessonLogSession
  entry: LessonLogEntry | null
  previousEntry: { id: string; sessionDate: string; content: string } | null
  nextCourseDate: string | null
  otherClasses: Array<{ classId: string; className: string; scheduleId: string; sessionDate: string; startTime: string }>
  settings: {
    validationRequired: boolean
    contentSuggestions: string[]
    maxFileSizeMb: number
    maxFilesPerEntry: number
    allowedMimeTypes: string[]
  }
}

export type SaveEntryInput = {
  scheduleId: string
  sessionDate: string
  content: string
  homework: { type: HomeworkType; description: string; dueDate: string | null } | null
  action: "draft" | "submit"
  alsoFor: SessionKey[]
}

export type SaveEntryResult = {
  entry: LessonLogEntry
  duplicated: Array<{ entryId: string; className: string }>
  skipped: Array<{ scheduleId: string; sessionDate: string; reason: string }>
}

export type TeacherLessonLogSummary = {
  held?: number
  toWrite: number
  late: number
  pendingSessions: SessionKey[]
  /** Séances dont la direction a demandé la correction (absent d'une réponse en cache d'une version antérieure). */
  corrections?: number
  correctionSessions?: SessionKey[]
}

export const fetchTeacherLessonLogSummary = async (): Promise<TeacherLessonLogSummary> =>
  (await apiClient.get("/cahier-textes/teacher/summary")).data

export const fetchTeacherLessonLog = async (query: { gradingPeriodId?: string; classId?: string; month?: string }): Promise<TeacherLessonLogList> =>
  (await apiClient.get("/cahier-textes/teacher/sessions", { params: clean(query) })).data

export const fetchTeacherSessionContext = async (key: SessionKey): Promise<TeacherSessionContext> =>
  (await apiClient.get(`/cahier-textes/teacher/sessions/${key.scheduleId}/${key.sessionDate}`)).data

export const saveTeacherEntry = async (input: SaveEntryInput & { entryId?: string | null }): Promise<SaveEntryResult> => {
  const { entryId, ...body } = input
  return entryId
    ? (await apiClient.put(`/cahier-textes/teacher/entries/${entryId}`, body)).data
    : (await apiClient.post("/cahier-textes/teacher/entries", body)).data
}

export const deleteTeacherDraft = async (entryId: string): Promise<void> => {
  await apiClient.delete(`/cahier-textes/teacher/entries/${entryId}`)
}

export const uploadTeacherAttachment = async (entryId: string, file: Blob, fileName: string): Promise<LessonLogAttachment> => {
  const form = new FormData()
  form.append("file", file, fileName)
  return (await apiClient.post(`/cahier-textes/teacher/entries/${entryId}/attachments`, form)).data.attachment
}

export const deleteTeacherAttachment = async (entryId: string, attachmentId: string): Promise<void> => {
  await apiClient.delete(`/cahier-textes/teacher/entries/${entryId}/attachments/${attachmentId}`)
}

export const downloadAsTeacher = async (attachmentId: string): Promise<{ url: string; fileName: string }> =>
  (await apiClient.get(`/cahier-textes/teacher/attachments/${attachmentId}/download`)).data

// ── Parent ──────────────────────────────────────────────────────────────────

export type ParentLessonLogEntry = {
  id: string
  sessionDate: string
  startTime: string
  endTime: string
  subjectName: string
  teacherName: string
  content: string
  homework: Homework | null
  attachmentCount: number
}

export type ParentLessonLogList = {
  student: { id: string; firstName: string; lastName: string; className: string | null } | null
  /** Périodes et mois de l'année scolaire active (options des filtres) ; période/mois effectivement appliqués. */
  periods: Array<{ id: string; label: string; startDate: string; endDate: string }>
  months: string[]
  gradingPeriodId: string | null
  month: string | null
  weekHomeworkCount: number
  nextDueDate: string | null
  counts: { all: number; homework: number; attachments: number }
  entries: ParentLessonLogEntry[]
}

export type ParentLessonLogDetail = Omit<ParentLessonLogEntry, "attachmentCount"> & { attachments: LessonLogAttachment[] }

export const fetchParentLessonLog = async (
  studentId: string,
  filter: "all" | "homework" | "attachments",
  range: { gradingPeriodId?: string; month?: string } = {},
): Promise<ParentLessonLogList> =>
  (await apiClient.get(`/parent/students/${studentId}/cahier-textes`, { params: { filter, ...clean(range) } })).data

export const fetchParentLessonLogEntry = async (studentId: string, entryId: string): Promise<ParentLessonLogDetail> =>
  (await apiClient.get(`/parent/students/${studentId}/cahier-textes/${entryId}`)).data

export const downloadAsParent = async (studentId: string, attachmentId: string): Promise<{ url: string; fileName: string }> =>
  (await apiClient.get(`/parent/students/${studentId}/cahier-textes/attachments/${attachmentId}/download`)).data

export type ParentNotificationPreferences = { evaluations: boolean; grades: boolean; lessonLog: boolean }

export const fetchParentNotificationPreferences = async (): Promise<ParentNotificationPreferences> =>
  (await apiClient.get("/parent/notification-preferences")).data

export const updateParentNotificationPreferences = async (input: ParentNotificationPreferences): Promise<ParentNotificationPreferences> =>
  (await apiClient.put("/parent/notification-preferences", input)).data

export const markParentNotificationsReadForTarget = async (input: { studentId: string; target: "grades" | "lesson_log" }): Promise<void> => {
  await apiClient.post("/parent/notifications/read-target", input)
}
