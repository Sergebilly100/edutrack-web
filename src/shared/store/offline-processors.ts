// Registry global des processors offline pour les mutations critiques.
//
// Pourquoi ce fichier existe : useOfflineMutation enregistre son processor via
// useEffect côté composant. Si l'utilisateur quitte la page entre la mise en
// file et le retour réseau, le processor est désinscrit et l'item reste en
// queue sans pouvoir être rejoué (voir offline.store.ts:134 - warning).
//
// Pour les actions critiques (paiements, planning), on enregistre les
// processors au démarrage de l'app, indépendamment de la vie des composants.
import { queryClient } from "@/shared/api/query-client"
import type {
  BulkStudentsPayload,
  BulkStudentsResponse,
  CheckOutPayload,
  CheckOutResponse,
  CheckInPayload,
  CheckInResponse,
  QrScanPayload,
  QrScanResponse,
  QrSkipPayload,
} from "@/modules/attendance/attendance.api"
import type { UpdateSalaryStatusInput } from "@/modules/salaries/salaries.api"
import type { SaveEntryInput } from "@/modules/lesson-log/lesson-log.api"
import type { ScheduleDeleteScope, ScheduleUpdatePayload } from "@/modules/schedule/schedule.api"
import { useAuthStore } from "@/shared/store/auth.store"
import {
  registerGlobalOfflineProcessor,
  setCurrentOwnerResolver,
} from "@/shared/store/offline.store"

// Les queueKey sont des constantes partagées entre composant et processor
// pour éviter les typos silencieux. À chaque ajout, déclarer ici puis
// l'importer dans le composant qui appelle useOfflineMutation.
export const OFFLINE_QUEUE_KEYS = {
  salaryMarkPaid: "salary-mark-paid",
  salaryCompute: "salary-compute",
  scheduleUpdate: "schedule-update",
  scheduleDelete: "schedule-delete",
  scheduleDeleteFromDate: "schedule-delete-from-date",
  // Attendance : les 3 étapes prof. TeacherCheckInFlow utilise ces queueKey via
  // teacherScheduleApi.* ; le rejeu passe par les fonctions standalone, qui visent
  // les mêmes endpoints HTTP, donc rejouer avec la version standalone est sûr.
  attendanceCheckin: "attendance-checkin",
  attendanceQrScan: "attendance-qr-scan",
  attendanceQrSkip: "attendance-qr-skip",
  attendanceQrEndScan: "attendance-qr-end-scan",
  attendanceQrEndSkip: "attendance-qr-end-skip",
  attendanceStudentsBulk: "attendance-students-bulk",
  attendanceCheckout: "attendance-checkout",
  validationApprove: "validation-approve",
  validationReject: "validation-reject",
  studentAbsenceExcuse: "student-absence-excuse",
  // Cahier de textes : séance enregistrée hors ligne, envoyée au retour du réseau.
  lessonLogSave: "lesson-log-save",
} as const

export type ScheduleUpdateOfflinePayload = {
  scheduleId: string
  payload: ScheduleUpdatePayload
}

export type ScheduleDeleteFromDateOfflinePayload = {
  scheduleId: string
  effectiveFrom: string
  deleteScope?: ScheduleDeleteScope
}

export type StudentAbsenceExcuseOfflinePayload = {
  id: string
  reason: string
}

// F2-U8 / budget du chargement initial : les modules d'API (et zod avec eux) ne sont plus importés au démarrage.
// L'ENREGISTREMENT des processors reste synchrone (condition de l'offline-first : aucun item ne reste sans processor) ;
// seul le CODE de rejeu est chargé à la demande, au moment où un item est rejoué (réseau revenu, chunk précaché par le SW).
const attendanceApi = () => import("@/modules/attendance/attendance.api")
const salariesApi = () => import("@/modules/salaries/salaries.api")
const scheduleApi = () => import("@/modules/schedule/schedule.api")
const studentsApi = () => import("@/modules/students/students.api")
const validationsApi = () => import("@/modules/validations/validations.api")
const lessonLogApi = () => import("@/modules/lesson-log/lesson-log.api")

let installed = false

export function installOfflineProcessors(): void {
  if (installed) return
  installed = true

  // Identité du user connecté pour le filtrage de la file offline : la sync ne
  // rejoue un item que sous l'identité qui l'a créé (sûreté appareil partagé).
  setCurrentOwnerResolver(() => useAuthStore.getState().user?.id)

  registerGlobalOfflineProcessor<unknown, SaveEntryInput & { entryId?: string | null }>(
    OFFLINE_QUEUE_KEYS.lessonLogSave,
    {
      mutationFn: async (input) => (await lessonLogApi()).saveTeacherEntry(input),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["lesson-log"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<void, UpdateSalaryStatusInput>(
    OFFLINE_QUEUE_KEYS.salaryMarkPaid,
    {
      mutationFn: async (input) => (await salariesApi()).updateSalaryStatus(input),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["salaries"], refetchType: "active" })
        void queryClient.invalidateQueries({ queryKey: ["salaries-stats"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<{ month: string; updatedCount: number }, string>(
    OFFLINE_QUEUE_KEYS.salaryCompute,
    {
      mutationFn: async (month) => (await salariesApi()).computeSalaries(month),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["salaries"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<{ id: string }, ScheduleUpdateOfflinePayload>(
    OFFLINE_QUEUE_KEYS.scheduleUpdate,
    {
      mutationFn: async ({ scheduleId, payload }) => (await scheduleApi()).updateScheduleSlot(scheduleId, payload),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["schedule"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<void, string>(
    OFFLINE_QUEUE_KEYS.scheduleDelete,
    {
      mutationFn: async (scheduleId) => (await scheduleApi()).deleteScheduleSlot(scheduleId),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["schedule"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<void, ScheduleDeleteFromDateOfflinePayload>(
    OFFLINE_QUEUE_KEYS.scheduleDeleteFromDate,
    {
      mutationFn: async ({ scheduleId, effectiveFrom, deleteScope }) =>
        (await scheduleApi()).deleteScheduleSlotFromDate(scheduleId, effectiveFrom, deleteScope),
      onSync: () => {
        void queryClient.invalidateQueries({ queryKey: ["schedule"], refetchType: "active" })
      },
      maxRetries: 3,
    }
  )

  // ── Attendance : 3 étapes prof + scans de fin ─────────────────────────
  // refetchType: "active" → invalidate + refetch des composants montés en un
  // seul appel. Sans ça, les listes/dashboards ne se rafraichissent qu'au
  // prochain mount ou via un refresh manuel.
  const invalidateAttendance = () => {
    const queryKeys = [
      ["teacher-attendance"],
      ["teacher-compliance"],
      ["teacher-schedule"],
      ["attendance"],
      ["dashboard"],
      ["validations"],
      ["teachers"],
      ["teacher"],
      ["salaries"],
      ["rooms"],
      ["students"],
      ["schedule"],
    ]

    for (const queryKey of queryKeys) {
      void queryClient.invalidateQueries({ queryKey, refetchType: "active" })
    }
  }

  registerGlobalOfflineProcessor<CheckInResponse, CheckInPayload>(
    OFFLINE_QUEUE_KEYS.attendanceCheckin,
    {
      mutationFn: async (payload) => (await attendanceApi()).checkIn(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<QrScanResponse, QrScanPayload>(
    OFFLINE_QUEUE_KEYS.attendanceQrScan,
    {
      mutationFn: async (payload) => (await attendanceApi()).qrScan(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<{ success: true }, QrSkipPayload>(
    OFFLINE_QUEUE_KEYS.attendanceQrSkip,
    {
      mutationFn: async (payload) => (await attendanceApi()).qrSkip(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  // Scan de fin partage les mêmes endpoints (qr-scan / qr-skip avec
  // scan_type = "end") mais avec des queueKey distincts pour permettre
  // au composant de différencier les toasts.
  registerGlobalOfflineProcessor<QrScanResponse, QrScanPayload>(
    OFFLINE_QUEUE_KEYS.attendanceQrEndScan,
    {
      mutationFn: async (payload) => (await attendanceApi()).qrScan(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<{ success: true }, QrSkipPayload>(
    OFFLINE_QUEUE_KEYS.attendanceQrEndSkip,
    {
      mutationFn: async (payload) => (await attendanceApi()).qrSkip(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<BulkStudentsResponse, BulkStudentsPayload>(
    OFFLINE_QUEUE_KEYS.attendanceStudentsBulk,
    {
      mutationFn: async (payload) => (await attendanceApi()).bulkStudents(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<CheckOutResponse, CheckOutPayload>(
    OFFLINE_QUEUE_KEYS.attendanceCheckout,
    {
      mutationFn: async (payload) => (await attendanceApi()).checkOut(payload),
      onSync: invalidateAttendance,
      maxRetries: 3,
    }
  )

  // ── Validations ────────────────────────────────────────────────────────
  const invalidateValidations = () => {
    void queryClient.invalidateQueries({ queryKey: ["validations"], refetchType: "active" })
    void queryClient.invalidateQueries({ queryKey: ["dashboard"], refetchType: "active" })
    void queryClient.invalidateQueries({ queryKey: ["salaries"], refetchType: "active" })
    void queryClient.invalidateQueries({ queryKey: ["attendance"], refetchType: "active" })
  }

  registerGlobalOfflineProcessor<void, { attendanceId: string; validatedHours?: number }>(
    OFFLINE_QUEUE_KEYS.validationApprove,
    {
      mutationFn: async (input) => (await validationsApi()).approveValidation(input),
      onSync: invalidateValidations,
      maxRetries: 3,
    }
  )

  registerGlobalOfflineProcessor<void, { attendanceId: string; reason: string }>(
    OFFLINE_QUEUE_KEYS.validationReject,
    {
      mutationFn: async (input) => (await validationsApi()).rejectValidation(input),
      onSync: invalidateValidations,
      maxRetries: 3,
    }
  )

  // ── Justification d'absence élève ──────────────────────────────────────
  registerGlobalOfflineProcessor<
    { id: string; status: string; excuseReason: string },
    StudentAbsenceExcuseOfflinePayload
  >(OFFLINE_QUEUE_KEYS.studentAbsenceExcuse, {
    mutationFn: async ({ id, reason }) => (await studentsApi()).excuseAbsence(id, reason),
    onSync: () => {
      void queryClient.invalidateQueries({ queryKey: ["students"], refetchType: "active" })
      void queryClient.invalidateQueries({ queryKey: ["attendance"], refetchType: "active" })
    },
    maxRetries: 3,
  })
}
