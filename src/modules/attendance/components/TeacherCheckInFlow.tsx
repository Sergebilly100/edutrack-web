import { useEffect, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import QRScanner from "@/modules/attendance/QRScanner"
import { teacherScheduleApi, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import {
  OfflineMutationQueuedError,
  useOfflineMutation,
} from "@/shared/hooks/useOfflineMutation"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { useStudentLabels, type StudentLabels } from "@/shared/hooks/useStudentLabel"
import { useRollCallStore, type FlowState } from "@/shared/store/rollCall.store"
import { OFFLINE_QUEUE_KEYS } from "@/shared/store/offline-processors"
import { syncOfflineQueue } from "@/shared/store/offline.store"
import { apiErrorCode, userMessageOf } from "@/shared/api/api-error"
import { getRoomByToken } from "@/shared/utils/indexedDB"
import { isSameRoomScan } from "@/shared/utils/roomQrCode"
import { AbsentIcon, CheckIcon, PresentIcon } from "@/shared/components/icons"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"

interface TeacherCheckInFlowProps {
  open: boolean
  onClose: () => void
  slot: ScheduleSlot
  /** Ouvre directement à l'étape d'appel (étape 3) pour corriger un pointage. */
  editRollCall?: boolean
  /** Pointage serveur du créneau : reprend au bon endroit sans état local (autre appareil, cache vidé). */
  attendance?: TeacherAttendance
}

// "excused" : absence justifiée par la vie scolaire, non modifiable par le prof (audit F-T7-02).
type StudentRollCallStatus = "unmarked" | "present" | "absent" | "excused"


const formatTime = (time: string) => {
  const [hours, minutes] = time.split(":")
  return `${String(hours).padStart(2, "0")}h${String(minutes).padStart(2, "0")}`
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const motivationalMessages = [
  "Le directeur verra que vous faites partie des meilleurs de l'équipe",
  "Votre sérieux est valorisé. Terminez le cours pour le confirmer",
  "Les profs qui scannent la fin sont prioritaires lors des renouvellements",
  "Votre taux de conformité est visible par la direction. Gardez le cap",
]

const ROLLCALL_GRACE_AFTER_END_MS = 15 * 60 * 1000

const buildMotivationalByStep = (labels: StudentLabels): Record<1 | 2 | 3 | 4, string> => ({
  1: "Votre ponctualité est notée par la direction. Bonne séance !",
  2: "La vérification de salle protège votre dossier. Encore une étape.",
  3: `L'appel des ${labels.pluralLower} complète votre dossier. Vous êtes presque au bout !`,
  4: motivationalMessages[Math.floor(Math.random() * motivationalMessages.length)],
})

const getGeoPosition = async (enabled: boolean) => {
  if (!enabled || !("geolocation" in navigator)) {
    return {}
  }

  return new Promise<{ latitude?: number; longitude?: number; accuracy?: number }>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        })
      },
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    )
  })
}

const isOfflineQueued = (error: unknown): error is OfflineMutationQueuedError =>
  error instanceof OfflineMutationQueuedError

export const shouldMarkCheckinQrDoneOnSheetClose = ({
  step,
  isRollCallPending,
  isReadyToFinish,
}: {
  step: 1 | 2 | 3 | 4
  isRollCallPending: boolean
  isReadyToFinish: boolean
}) => step === 3 && !isRollCallPending && !isReadyToFinish

/**
 * Étape d'ouverture du flow. Retour terrain : sans état local (store vidé, autre
 * appareil, fin de cours déjà effacée), « Terminer le cours » rouvrait l'étape 1
 * et se comportait comme un check-in. L'état serveur fait foi en dernier recours.
 */
export const resolveInitialStep = ({
  editRollCall,
  flowState,
  attendance,
}: {
  editRollCall: boolean
  flowState: FlowState | null
  attendance?: Pick<TeacherAttendance, "status" | "student_rollcall_done" | "checked_out_at">
}): 1 | 2 | 3 | 4 => {
  if (editRollCall) return 3
  if (flowState === "ready_to_finish" || flowState === "ready_to_finish_without_rollcall") return 4
  if (flowState === "rollcall_pending" || flowState === "checkin_qr_done") return 3
  const checkedIn = attendance?.status === "present" || attendance?.status === "late"
  if (checkedIn && !attendance?.checked_out_at) return attendance?.student_rollcall_done ? 4 : 3
  return 1
}

const isCheckoutAlreadyRecorded = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; response?: { data?: { code?: unknown } } } | null
  return candidate?.code === "CHECKOUT_ALREADY_RECORDED" || candidate?.response?.data?.code === "CHECKOUT_ALREADY_RECORDED"
}

export default function TeacherCheckInFlow({ open, onClose, slot, editRollCall = false, attendance }: TeacherCheckInFlowProps) {
  const studentLabels = useStudentLabels()
  const motivationalByStep = useMemo(() => buildMotivationalByStep(studentLabels), [studentLabels])
  const attendanceDate = slot.date ?? ""

  const rollCallStore = useRollCallStore()
  const flowState = rollCallStore.getFlowState(slot.id, attendanceDate)
  const isRollCallPending = flowState === "rollcall_pending"
  const isCheckinQrDone = flowState === "checkin_qr_done"
  const isReadyToFinish = flowState === "ready_to_finish"
  const isReadyToFinishWithoutRollCall = flowState === "ready_to_finish_without_rollcall"

  const initialStep = resolveInitialStep({ editRollCall, flowState, attendance })

  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialStep)

  /**
   * Point 4 - La présence n'est confirmée qu'après l'étape 2 (QR).
   * On stocke les données de check-in localement jusqu'à la validation QR.
   * checkInScheduled = true signifie que le prof a cliqué "Je suis présent(e)"
   * mais que la mutation n'a pas encore été envoyée au backend.
   */
  const [checkInScheduled, setCheckInScheduled] = useState(false)
  const [lateMinutes, setLateMinutes] = useState<number | null>(null)
  // Le serveur enregistre « absent » un pointage arrivé après la fin du cours :
  // on ne doit alors ni annoncer une présence confirmée ni le laisser croire.
  const [checkedInAfterEnd, setCheckedInAfterEnd] = useState(false)
  const [qrWarning, setQrWarning] = useState<string | null>(null)
  const [qrValidated, setQrValidated] = useState(false)
  // Le scan de fin ne vaut que pour cette ouverture : s'il n'est pas suivi de
  // « Terminer le cours » avant fermeture, le prof doit scanner à nouveau
  // (la fin de cours doit correspondre à un scan fait au même moment).
  const [endQrScanned, setEndQrScanned] = useState(false)
  const [studentStatuses, setStudentStatuses] = useState<Map<string, StudentRollCallStatus>>(
    new Map()
  )
  const [showRollCallPrompt, setShowRollCallPrompt] = useState(false)

  const { toast } = useToast()
  const { isOnline } = useNetworkStatus()
  const queryClient = useQueryClient()

  // Reset à la fermeture
  useEffect(() => {
    if (!open) {
      setLateMinutes(null)
      setCheckedInAfterEnd(false)
      setQrWarning(null)
      setQrValidated(false)
      setStudentStatuses(new Map())
      setShowRollCallPrompt(false)
      setCheckInScheduled(false)
      setEndQrScanned(false)
      setStep(resolveInitialStep({
        editRollCall: false,
        flowState: rollCallStore.getFlowState(slot.id, attendanceDate),
        attendance,
      }))
    }
  }, [open, slot.id, attendanceDate, rollCallStore, attendance])

  const checkInMutation = useOfflineMutation(teacherScheduleApi.checkIn, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceCheckin,
  })

  const qrMutation = useOfflineMutation(teacherScheduleApi.scanQr, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceQrScan,
  })

  const studentsQuery = useQuery({
    queryKey: ["students", slot.class_id],
    queryFn: () => teacherScheduleApi.getStudentsByClass(slot.class_id),
    enabled: open && step === 3,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
  })

  // Statuts déjà enregistrés pour ce cours/jour : sert à pré-cocher l'appel quand
  // le prof le rouvre pour corriger (élève absent → présent). Toujours frais.
  const rollCallQuery = useQuery({
    queryKey: ["student-roll-call", slot.id, attendanceDate],
    queryFn: () => teacherScheduleApi.getStudentRollCall(slot.id, attendanceDate),
    enabled: open && step === 3,
    staleTime: 0,
    gcTime: 1000 * 60 * 30,
    refetchOnMount: "always",
  })

  const submitStudentsMutation = useOfflineMutation(teacherScheduleApi.submitStudentAttendance, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceStudentsBulk,
  })
  const qrSkipMutation = useOfflineMutation(teacherScheduleApi.skipQr, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceQrSkip,
  })
  const attendancePolicyQuery = useQuery({
    queryKey: ["attendance-policy", "teacher"],
    queryFn: teacherScheduleApi.getTeacherAttendancePolicy,
    staleTime: 0,
    gcTime: 1000 * 60 * 30,
    refetchOnMount: "always",
  })
  const canSkipQrStep = attendancePolicyQuery.data?.allow_teacher_qr_skip ?? false
  const geoCheckEnabled = attendancePolicyQuery.data?.geo_check_enabled ?? false

  const { absentCount, presentCount, excusedCount, unmarkedCount } = useMemo(() => {
    let absent = 0; let present = 0; let excused = 0; let unmarked = 0
    for (const s of studentStatuses.values()) {
      if (s === "absent") absent++
      else if (s === "present") present++
      else if (s === "excused") excused++
      else unmarked++
    }
    return { absentCount: absent, presentCount: present, excusedCount: excused, unmarkedCount: unmarked }
  }, [studentStatuses])

  // Élèves notés pendant ce cours (note spontanée, bonus / malus) : ils étaient présents,
  // l'absence annulerait leur note. Le serveur refuse aussi (STUDENT_GRADED_DURING_LESSON).
  const gradedStudentIds = useMemo(
    () => new Set((rollCallQuery.data ?? []).filter((r) => r.has_spontaneous_grade).map((r) => r.student_id)),
    [rollCallQuery.data]
  )

  // Tous les élèves marqués = présents + absents = total
  const totalStudents = studentsQuery.data?.length ?? 0
  const allStudentsMarked = totalStudents > 0 && unmarkedCount === 0

  useEffect(() => {
    if (!studentsQuery.data) return
    // Pré-remplissage depuis les statuts déjà enregistrés (réouverture pour
    // correction). Sans données roll-call (premier appel), tout est "unmarked".
    const byId = new Map(
      (rollCallQuery.data ?? []).map((r) => [r.student_id, r.status])
    )
    setStudentStatuses(
      new Map(
        studentsQuery.data.map((s) => {
          const status = byId.get(s.id)
          // Une absence justifiée reste affichée comme telle et n'est pas modifiable.
          const mapped: StudentRollCallStatus =
            status === "absent" || status === "present" || status === "excused" ? status : "unmarked"
          // Noté pendant le cours sans être encore marqué : il était présent.
          return [s.id, mapped === "unmarked" && gradedStudentIds.has(s.id) ? "present" : mapped]
        })
      )
    )
  }, [studentsQuery.data, rollCallQuery.data, gradedStudentIds])

  // ── Étape 1 - Le prof indique sa présence (local uniquement) ─────────────
  /**
   * Point 4 : on ne fait PAS encore la mutation vers le backend ici.
   * On marque juste l'intention localement → passage à l'étape 2.
   * La mutation réelle se fait dans handleQrSuccess après validation QR.
   */
  const handleCheckIn = async () => {
    setCheckInScheduled(true)
    toast({
      title: "Présence notée",
      description: "Scannez maintenant le QR code de votre salle pour confirmer.",
    })
    await wait(800)
    setStep(2)
  }

  // ── Étape 2 - Scan QR + envoi checkIn vers backend ───────────────────────
  /**
   * Point 4 : c'est ici que la présence est réellement confirmée.
   * On chaîne : checkIn (backend) → qrScan (backend) → résultat.
   *
   * On enregistre aussi `startScanContext` (token + roomId résolu via cache)
   * - c'est la source de vérité locale pour valider le QR de fin **hors ligne**.
   */
  const handleQrSubmit = async (token: string) => {
    const qrToken = token.trim()
    if (!qrToken) return

    try {
      // ── 1. Envoyer le checkIn au backend (présence confirmée) ──
      const geo = await getGeoPosition(geoCheckEnabled)
      // Capture l'heure réelle du pointage AVANT toute attente réseau : si la
      // mutation est mise en queue offline et rejouée plus tard, on garde la
      // bonne heure d'arrivée du prof (sinon il serait marqué en retard/absent).
      const eventTimestamp = new Date().toISOString()
      let checkInQueued = false
      let qrQueued = false
      const checkInResult = await checkInMutation
        .mutateAsync({
          schedule_id: slot.id,
          date: attendanceDate,
          client_timestamp: eventTimestamp,
          ...geo,
        })
        .catch((error: unknown) => {
          if (isOfflineQueued(error)) {
            checkInQueued = true
            return null
          }
          throw error
        })
      const resolvedLateMinutes = checkInResult?.late_minutes ?? null
      const afterEnd = checkInResult?.status === "absent"
      setLateMinutes(resolvedLateMinutes)
      setCheckedInAfterEnd(afterEnd)

      // ── 2. Valider le scan QR ──
      const qrResult = await qrMutation
        .mutateAsync({
          qr_token: qrToken,
          scan_type: "start",
          schedule_id: slot.id,
          date: attendanceDate,
          client_timestamp: eventTimestamp,
        })
        .catch((error: unknown) => {
          if (isOfflineQueued(error)) {
            qrQueued = true
            return null
          }
          throw error
        })

      // ── 3. Mémoriser le contexte du scan début pour valider le scan fin ──
      // On résout `roomId` via IndexedDB (cache à jour grâce à fetchRooms /
      // cacheRooms dans TeacherFlow). En cas d'échec, on garde au moins le
      // token brut - la comparaison string suffira à détecter un mismatch.
      let resolvedRoomId: string | null = null
      try {
        const cachedRoom = await getRoomByToken(qrToken)
        resolvedRoomId = cachedRoom?.id ?? null
      } catch (cacheError) {
        console.warn("[TeacherCheckInFlow] failed to resolve room from cache", cacheError)
      }
      rollCallStore.setStartScanContext(slot.id, attendanceDate, {
        qrToken,
        roomId: resolvedRoomId,
        scannedAt: Date.now(),
      })

      setQrWarning(qrResult?.room_mismatch ? "Vous n'êtes pas dans la bonne salle." : null)
      setQrValidated(true)
      await queryClient.invalidateQueries({ queryKey: ["teacher-attendance", attendanceDate] })

      const lateMsg =
        resolvedLateMinutes && resolvedLateMinutes > 0
          ? ` En retard de ${resolvedLateMinutes} min.`
          : ""

      if (afterEnd) {
        toast({
          title: "Pointage après la fin du cours",
          description: "Votre arrivée est enregistrée après l'heure de fin : elle est comptée comme une absence. Vous pouvez tout de même faire l'appel.",
          variant: "destructive",
        })
      } else {
        toast({
          title: checkInQueued || qrQueued ? "Présence en attente de synchronisation" : "Présence confirmée",
          description:
            checkInQueued || qrQueued
              ? "La présence et le QR seront envoyés dès le retour de la connexion."
              : `Salle vérifiée.${lateMsg}${!isOnline ? " (hors ligne, sync auto)" : ""}`,
        })
      }

      await wait(800)
      setShowRollCallPrompt(true)
    } catch {
      toast({
        title: "Validation impossible",
        description: "Impossible de confirmer votre présence ou de valider la salle. Réessayez dans quelques instants.",
        variant: "destructive",
      })
    }
  }

  // Passer l'étape QR sans scanner (bouton "Passer cette étape")
  const handleSkipQr = async () => {
    if (!canSkipQrStep) {
      return
    }

    // Le prof saute le QR : on envoie quand même le checkIn si pas encore fait
    if (checkInScheduled && !checkInMutation.isSuccess) {
      try {
        const result = await checkInMutation.mutateAsync({
          schedule_id: slot.id,
          date: attendanceDate,
          client_timestamp: new Date().toISOString(),
        })
        setLateMinutes(result?.late_minutes ?? null)
        setCheckedInAfterEnd(result?.status === "absent")
      } catch (error) {
        if (!isOfflineQueued(error)) {
          toast({
            title: "Pointage non enregistré",
            description: "Impossible de confirmer votre présence. Réessayez dans quelques instants.",
            variant: "destructive",
          })
          return
        }
        toast({
          title: "Pointage en attente",
          description: "Le pointage sera synchronisé automatiquement.",
        })
      }
    }

    try {
      await qrSkipMutation.mutateAsync({
        scan_type: "start",
        schedule_id: slot.id,
        date: attendanceDate,
        client_timestamp: new Date().toISOString(),
      })
      // Le prof a sauté le QR début : pas de token de référence. On enregistre
      // un contexte "vide" pour que le scan de fin sache qu'aucune validation
      // start↔end n'est possible (alignement avec le comportement backend).
      rollCallStore.setStartScanContext(slot.id, attendanceDate, {
        qrToken: null,
        roomId: null,
        scannedAt: Date.now(),
      })
      setQrWarning(null)
      setQrValidated(true)
      await queryClient.invalidateQueries({ queryKey: ["teacher-attendance", attendanceDate] })
    } catch (error) {
      if (isOfflineQueued(error)) {
        rollCallStore.setStartScanContext(slot.id, attendanceDate, {
          qrToken: null,
          roomId: null,
          scannedAt: Date.now(),
        })
        setQrWarning(null)
        setQrValidated(true)
        setShowRollCallPrompt(true)
        toast({
          title: "Validation sans QR en attente",
          description: "L'action sera synchronisée automatiquement.",
        })
        return
      }
      toast({
        title: "Validation sans QR impossible",
        description: "Impossible de confirmer la salle sans QR pour le moment.",
        variant: "destructive",
      })
      return
    }

    setShowRollCallPrompt(true)
  }

  // ── Modale appel maintenant / plus tard ──────────────────────────────────

  const handleRollCallNow = () => {
    setShowRollCallPrompt(false)
    setStep(3)
  }

  const handleRollCallLater = () => {
    setShowRollCallPrompt(false)
    rollCallStore.markRollCallPending(slot.id, attendanceDate)
    const endTime = new Date()
    const [hours, minutes] = slot.end_time.split(":")
    endTime.setHours(Number(hours) || 0, Number(minutes) || 0, 0, 0)
    const deadline = new Date(endTime.getTime() + ROLLCALL_GRACE_AFTER_END_MS)
    const deadlineStr = deadline.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    toast({
      title: "Appel reporté",
      description: `Terminez le pointage avant ${deadlineStr} (15 min après fin du cours).`,
    })
    onClose()
  }

  /**
   * Point 5 - Fermeture du sheet AVANT la fin du process.
   * On marque "checkin_qr_done" uniquement si l'enseignant est déjà entré
   * dans l'étape d'appel (étape 3) puis ferme le sheet sans terminer.
   * CourseCard affichera "Poursuivre le pointage".
   */
  const handleSheetClose = () => {
    if (step === 4 || isReadyToFinish) {
      onClose()
      return
    }

    if (shouldMarkCheckinQrDoneOnSheetClose({ step, isRollCallPending, isReadyToFinish })) {
      rollCallStore.markCheckinQrDone(slot.id, attendanceDate)
    }
    // Si rollcall_pending déjà dans le store → laisser tel quel
    onClose()
  }

  // ── Étape 3 - Appel élèves ────────────────────────────────────────────────

  const markStudent = (studentId: string, status: StudentRollCallStatus) => {
    if (status === "absent" && gradedStudentIds.has(studentId)) return
    setStudentStatuses((prev) => {
      if (prev.get(studentId) === "excused") return prev
      const next = new Map(prev)
      next.set(studentId, prev.get(studentId) === status ? "unmarked" : status)
      return next
    })
  }

  const handleSubmitStudents = async () => {
    /**
     * Point 3 - Impossible d'envoyer si des élèves sont encore "unmarked".
     * Le bouton est désactivé si unmarkedCount > 0, mais on double-vérifie ici.
     */
    if (unmarkedCount > 0) {
      toast({
        title: "Appel incomplet",
        description: `${unmarkedCount} ${unmarkedCount > 1 ? studentLabels.pluralLower : studentLabels.singularLower} non marqué${unmarkedCount > 1 ? "s" : ""}. Marquez tous les ${studentLabels.pluralLower} avant de valider.`,
        variant: "destructive",
      })
      return
    }

    const students = studentsQuery.data ?? []
    const absentStudentIds = students
      .filter((s) => studentStatuses.get(s.id) === "absent")
      .map((s) => s.id)

    try {
      let queued = false
      const eventTimestamp = new Date().toISOString()
      await submitStudentsMutation.mutateAsync({
        schedule_id: slot.id,
        date: attendanceDate,
        absent_student_ids: absentStudentIds,
        client_timestamp: eventTimestamp,
      }).catch((error: unknown) => {
        if (isOfflineQueued(error)) {
          queued = true
          return null
        }
        throw error
      })

      rollCallStore.markReadyToFinish(slot.id, attendanceDate)
      toast({
        title: queued
          ? `Appel en attente - ${absentCount} absent(s)`
          : `Appel enregistré - ${absentCount} absent(s)`,
        description: queued
          ? "La liste sera envoyée dès le retour de la connexion. Vous pouvez terminer le cours normalement."
          : "Terminez le cours à la fin pour confirmer les heures effectuées.",
      })
      // Si la mutation a été mise en queue mais que le réseau est revenu
      // entre-temps (blip, captive portal résolu), on déclenche une sync
      // immédiate. Sans cette ligne, on dépend uniquement du useAutoSync de
      // App qui peut ne pas re-fire si pendingCount n'a changé que d'un cran
      // (1→1 si une autre mutation est déjà en queue).
      if (queued && navigator.onLine) {
        void syncOfflineQueue().catch((error) => {
          console.warn("[TeacherCheckInFlow] best-effort sync after queue failed", error)
        })
      }
      void queryClient.invalidateQueries({ queryKey: ["teacher-attendance", attendanceDate] })
      onClose()
    } catch (error) {
      toast({
        title: "Appel non envoyé",
        description: apiErrorCode(error) === "STUDENT_GRADED_DURING_LESSON"
          ? userMessageOf(error, "Un élève noté pendant ce cours ne peut pas être marqué absent.")
          : "Impossible d'envoyer la liste des absents. Vérifiez la connexion, puis réessayez.",
        variant: "destructive",
      })
    }
  }

  const finishCourseMutation = useOfflineMutation(teacherScheduleApi.checkOut, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceCheckout,
  })
  // useOfflineMutation : si hors ligne, le scan de fin est mis en queue et
  // sera envoyé automatiquement au retour réseau, évitant le blocage en fin de cours.
  const endQrMutation = useOfflineMutation(teacherScheduleApi.scanQr, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceQrEndScan,
  })
  const endQrSkipMutation = useOfflineMutation(teacherScheduleApi.skipQr, {
    queueKey: OFFLINE_QUEUE_KEYS.attendanceQrEndSkip,
  })

  const handleEndQrDetected = async (token: string) => {
    const trimmedToken = token.trim()
    if (!trimmedToken) return

    /**
     * Validation locale start↔end AVANT toute mise en queue.
     *
     * Pourquoi ici et pas seulement côté backend : en offline, la mutation est
     * mise en queue sans appel serveur → un mismatch n'est jamais signalé et
     * le prof peut clôturer un cours dans une salle différente de celle où il
     * a commencé. Le backend refuse ce cas (attendance.service.ts:428-444) ;
     * on duplique la garde côté client pour le comportement offline.
     *
     * Comparaison par salle (isSameRoomScan) : le début peut avoir été saisi au
     * code de secours et la fin scannée à la caméra (jeton complet), ou l'inverse.
     * Si le scan début a été *skip* (qrToken=null) ou si l'appareil ne peut pas
     * trancher, on laisse le serveur décider (mode dégradé conforme au backend).
     */
    const startContext = rollCallStore.getStartScanContext(slot.id, attendanceDate)
    if (startContext?.qrToken && (await isSameRoomScan(startContext.qrToken, trimmedToken)) === false) {
      toast({
        title: "QR incorrect",
        description:
          "Ce QR ne correspond pas à celui scanné en début de cours. Scannez exactement le même QR code que pour commencer.",
        variant: "destructive",
      })
      return
    }

    try {
      const result = await endQrMutation.mutateAsync({
        qr_token: trimmedToken,
        scan_type: "end",
        schedule_id: slot.id,
        date: attendanceDate,
        client_timestamp: new Date().toISOString(),
      })

      // Online : le backend confirme. Offline (result undefined) : on a déjà
      // validé localement contre startContext, donc on peut accepter.
      if (result && result.room_mismatch) {
        toast({
          title: "QR incorrect",
          description: "Ce QR ne correspond pas à celui scanné en début de cours. Scannez le même QR code que pour commencer le cours.",
          variant: "destructive",
        })
        return
      }

      setEndQrScanned(true)
      toast({
        title: "QR fin validé",
        description: "Vous pouvez maintenant terminer le cours.",
      })
    } catch (error) {
      if (isOfflineQueued(error)) {
        setEndQrScanned(true)
        toast({
          title: "QR fin en attente",
          description: "Le scan sera envoyé dès le retour de la connexion.",
        })
        return
      }
      toast({
        title: "QR non reconnu",
        description: "Ce QR ne correspond pas à la salle prévue. Réessayez.",
        variant: "destructive",
      })
    }
  }

  const handleSkipEndQr = async () => {
    try {
      await endQrSkipMutation.mutateAsync({
        scan_type: "end",
        schedule_id: slot.id,
        date: attendanceDate,
        client_timestamp: new Date().toISOString(),
      })
    } catch {
      // skip silencieux - le checkout reste possible
    }
    setEndQrScanned(true)
  }

  const handleFinishCourse = async () => {
    try {
      const geo = await getGeoPosition(geoCheckEnabled)
      // Heure réelle de fin du cours : doit être préservée même si le réseau
      // revient bien après (sinon `actualMinutes` serait surévalué et le prof
      // pourrait passer à côté de la fenêtre de validation use_real_hours).
      const eventTimestamp = new Date().toISOString()
      let queued = false
      let alreadyClosed = false
      const result = await finishCourseMutation
        .mutateAsync({
          schedule_id: slot.id,
          date: attendanceDate,
          client_timestamp: eventTimestamp,
          ...geo,
        })
        .catch((error: unknown) => {
          if (isOfflineQueued(error)) {
            queued = true
            return null
          }
          // Double appui ou fin déjà rejouée : le cours est clos, ce n'est pas une erreur.
          if (isCheckoutAlreadyRecorded(error)) {
            alreadyClosed = true
            return null
          }
          throw error
        })

      rollCallStore.markClosed(slot.id, attendanceDate)
      // La carte se met à jour tout de suite, sans attendre le rechargement.
      queryClient.setQueryData<TeacherAttendance[]>(["teacher-attendance", attendanceDate], (entries) =>
        entries?.map((entry) =>
          entry.schedule_id === slot.id && !entry.checked_out_at ? { ...entry, checked_out_at: eventTimestamp } : entry
        )
      )
      toast({
        title: queued ? "Fin de cours en attente" : alreadyClosed ? "Cours déjà terminé" : "Cours terminé",
        description: queued
          ? "La clôture sera synchronisée automatiquement."
          : alreadyClosed
            ? "La fin de ce cours était déjà enregistrée."
            : `${result?.actual_minutes ?? 0} min enregistrées.`,
      })
      // Même logique que handleSubmitStudents : si on est revenu en ligne
      // pendant le workflow, on vide la queue tout de suite plutôt que
      // d'attendre le prochain événement réseau.
      if (queued && navigator.onLine) {
        void syncOfflineQueue().catch((error) => {
          console.warn("[TeacherCheckInFlow] best-effort sync after queue failed", error)
        })
      }
      void queryClient.invalidateQueries({ queryKey: ["teacher-attendance", attendanceDate] })
      onClose()
    } catch {
      toast({
        title: "Clôture impossible",
        description: "Impossible d'enregistrer la fin du cours. Réessayez avant de quitter la salle.",
        variant: "destructive",
      })
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const stepIndex = useMemo(() => [1, 2, 3] as const, [])
  const isResuming = isRollCallPending || isCheckinQrDone || isReadyToFinish || isReadyToFinishWithoutRollCall || step === 4
  const rollCallDeadlineLabel = useMemo(() => {
    const endTime = new Date()
    const [hours, minutes] = slot.end_time.split(":")
    endTime.setHours(Number(hours) || 0, Number(minutes) || 0, 0, 0)
    return new Date(endTime.getTime() + ROLLCALL_GRACE_AFTER_END_MS).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    })
  }, [slot.end_time])

  return (
    <>
      {/* Le sheet de scan se ferme pendant la question « appel maintenant ou plus tard » :
          le composant reste monté (état conservé), la caméra et la saisie manuelle disparaissent. */}
      <Sheet
        open={open && !showRollCallPrompt}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) handleSheetClose()
        }}
      >
        <SheetContent
          side="bottom"
          data-testid="teacher-checkin-flow"
          className="max-h-[calc(100dvh-0.5rem)] space-y-4 overflow-y-auto rounded-t-2xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-0 md:mx-auto md:max-w-3xl lg:max-w-5xl [&>[data-sheet-close]]:hidden"
        >
          <SheetHeader className="sticky top-0 z-10 -mx-4 flex flex-row items-start justify-between gap-3 space-y-0 border-b border-border bg-background px-4 pb-3 pt-4 text-left">
            <div className="min-w-0 space-y-1">
            <SheetTitle>
              {isRollCallPending
                ? `Pointage des ${studentLabels.pluralLower}`
                : isReadyToFinishWithoutRollCall
                  ? "Terminer sans pointage"
                : isReadyToFinish || step === 4
                  ? "Terminer le cours"
                : isCheckinQrDone
                  ? "Poursuivre le pointage"
                  : "Pointage du cours"}
            </SheetTitle>
            <SheetDescription>
              {slot.subject_name} - {slot.class_name} ({formatTime(slot.start_time)} -{" "}
              {formatTime(slot.end_time)})
            </SheetDescription>
            </div>
            <SheetClose asChild>
              <Button variant="ghost" size="icon" className="min-h-12 min-w-12 shrink-0" aria-label="Fermer">
                <X className="h-5 w-5" aria-hidden="true" />
              </Button>
            </SheetClose>
          </SheetHeader>

          {/* Indicateur d'étapes - masqué en mode reprise */}
          {!isResuming ? (
            <div className="flex items-center justify-between gap-2 py-1">
              {stepIndex.map((item) => {
                const completed = item < step
                const current = item === step
                return (
                  <div key={item} className="flex flex-1 items-center gap-2">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium transition-colors duration-200",
                        current && "bg-primary text-primary-foreground",
                        completed && "bg-green-100 text-green-700",
                        !current && !completed && "bg-muted text-muted-foreground"
                      )}
                    >
                      <span className="sr-only">
                        {item === 1 ? "Présence" : item === 2 ? "Salle" : `Appel ${studentLabels.pluralLower}`}
                      </span>
                      {completed ? <CheckIcon className="h-4 w-4" /> : item}
                    </div>
                    {item < 3 ? <div className="h-px flex-1 bg-border" /> : null}
                  </div>
                )
              })}
            </div>
          ) : null}

          {/* ── Step 1 - Déclaration de présence (local) ────────────────── */}
          {step === 1 ? (
            <section
              className="space-y-4 rounded-xl border p-2"
              data-testid="teacher-checkin-step-1"
            >
              <div className="space-y-1 text-sm">
                <p><span className="font-medium">Matière :</span> {slot.subject_name}</p>
                <p><span className="font-medium">Classe :</span> {slot.class_name}</p>
                <p>
                  <span className="font-medium">Heure :</span> {formatTime(slot.start_time)} -{" "}
                  {formatTime(slot.end_time)}
                </p>
              </div>

              {/* Note explicative sur le process 2 étapes */}
              <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                Votre présence sera confirmée après la vérification de la salle.
              </p>

              <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
                {motivationalByStep[1]}
              </p>

              <Button
                type="button"
                size="lg"
                className="w-full min-h-[72px] active:scale-95 transition-transform"
                data-testid="teacher-checkin-submit"
                disabled={checkInScheduled}
                onClick={() => { void handleCheckIn() }}
              >
                {checkInScheduled ? "Prêt pour le QR" : "Je suis présent(e)"}
              </Button>
            </section>
          ) : null}

          {/* ── Step 2 - Scan QR + confirmation présence ────────────────── */}
          {step === 2 ? (
            <section
              className="space-y-4 rounded-xl border p-2"
              data-testid="teacher-checkin-step-2"
            >
              {/* Rappel : le check-in sera envoyé ICI */}
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
                <p className="text-xs font-medium text-blue-800">
                  Scannez le QR code de la salle pour confirmer votre présence.
                </p>
              </div>

              <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
                {motivationalByStep[2]}
              </p>

              {/* La saisie manuelle est portée par QRScanner (toujours proposée ici, déjà
                  ouverte si la caméra est refusée) : un seul champ, jamais en double. */}
              <QRScanner
                scheduleId={slot.id}
                scanType="start"
                showManualFallback
                isSubmitting={checkInMutation.isPending || qrMutation.isPending}
                onTokenDetected={(token) => { void handleQrSubmit(token) }}
              />

              {qrWarning ? (
                <Alert className="border-amber-300 bg-amber-50 text-amber-800">
                  <AlertDescription>{qrWarning}</AlertDescription>
                </Alert>
              ) : null}

              {qrValidated ? (
                checkedInAfterEnd ? (
                  <StatusBadge tone="danger">Pointage après la fin du cours</StatusBadge>
                ) : (
                  <StatusBadge tone={lateMinutes && lateMinutes > 0 ? "warning" : "success"}>
                    {lateMinutes && lateMinutes > 0
                      ? `Présence confirmée - retard ${lateMinutes}min`
                      : "Présence confirmée"}
                  </StatusBadge>
                )
              ) : null}

              {canSkipQrStep ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full bg-primary"
                  data-testid="teacher-checkin-skip-qr"
                  disabled={checkInMutation.isPending || qrSkipMutation.isPending}
                  onClick={() => { void handleSkipQr() }}
                >
                  Valider sans QR
                </Button>
              ) : null}
            </section>
          ) : null}

          {/* ── Step 3 - Appel élèves ────────────────────────────────────── */}
          {step === 3 ? (
            <section
              className="space-y-4 rounded-xl border p-2"
              data-testid="teacher-checkin-step-3"
            >
              {/* Compteurs */}
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone="success">{presentCount} présent{presentCount > 1 ? "s" : ""}</StatusBadge>
                <StatusBadge tone="danger">{absentCount} absent{absentCount > 1 ? "s" : ""}</StatusBadge>
                {excusedCount > 0 ? <StatusBadge tone="neutral">{excusedCount} justifié{excusedCount > 1 ? "s" : ""}</StatusBadge> : null}
                {unmarkedCount > 0
                  ? <StatusBadge tone="warning">{unmarkedCount} à marquer</StatusBadge>
                  : <StatusBadge tone="success">Tous marqués</StatusBadge>}
              </div>

              {studentsQuery.isLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-[52px] w-full rounded-xl" />
                  ))}
                </div>
              ) : null}

              {!studentsQuery.isLoading && !studentsQuery.data?.length ? (
                <Alert>
                  <AlertDescription>{`Aucun ${studentLabels.singularLower} trouvé pour cette classe. Vérifiez la liste des ${studentLabels.pluralLower} avant de valider l'appel.`}</AlertDescription>
                </Alert>
              ) : null}

              {studentsQuery.data?.length ? (
                <div
                  className="max-h-[60dvh] space-y-2 overflow-y-auto pr-1"
                  data-testid="teacher-student-list"
                >
                  {studentsQuery.data.map((student) => {
                    const status = studentStatuses.get(student.id) ?? "unmarked"
                    const isPresent = status === "present"
                    const isAbsent = status === "absent"
                    const isExcused = status === "excused"
                    const isGraded = gradedStudentIds.has(student.id)

                    return (
                      <div
                        key={student.id}
                        data-testid={`teacher-student-row-${student.id}`}
                        className={cn(
                          "flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors duration-150",
                          isPresent && "border-green-200 bg-green-50",
                          isAbsent && "border-red-200 bg-red-50",
                          isExcused && "border-border bg-muted",
                          !isPresent && !isAbsent && !isExcused && "border-amber-200 bg-amber-50/60"
                        )}
                      >
                        <span
                          className={cn(
                            "flex-1 text-sm font-medium",
                            isPresent && "text-green-800",
                            isAbsent && "text-red-800",
                            isExcused && "text-muted-foreground",
                            !isPresent && !isAbsent && !isExcused && "text-amber-800"
                          )}
                        >
                          {student.full_name}
                          {isGraded ? (
                            <span data-testid={`teacher-student-graded-${student.id}`} className="block text-xs font-normal text-muted-foreground">
                              Noté pendant le cours
                            </span>
                          ) : null}
                        </span>

                        {isExcused ? (
                          <span
                            data-testid={`teacher-student-excused-${student.id}`}
                            className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground"
                          >
                            Absence justifiée
                          </span>
                        ) : (
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            data-testid={`teacher-student-present-${student.id}`}
                            className={cn(
                              "min-h-[40px] min-w-[72px] rounded-lg border text-xs font-semibold transition-all duration-150 active:scale-95 dark:text-black",
                              isPresent
                                ? "border-green-300 bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-700 dark:text-green-300 dark:hover:bg-green-600"
                                : "border-border text-muted-foreground hover:border-green-300 hover:bg-green-50 hover:text-green-700"
                            )}
                            onClick={() => markStudent(student.id, "present")}
                          >
                            <PresentIcon className="mr-1 h-3.5 w-3.5" />
                            Présent
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            data-testid={`teacher-student-absent-${student.id}`}
                            className={cn(
                              "min-h-[40px] min-w-[68px] rounded-lg border text-xs font-semibold transition-all duration-150 active:scale-95 dark:text-black",
                              isAbsent
                                ? "border-red-300 bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-700 dark:text-red-300 dark:hover:bg-red-600"
                                : "border-border text-muted-foreground hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                            )}
                            disabled={isGraded}
                            aria-label={isGraded ? `${student.full_name} : noté pendant le cours, ne peut pas être absent` : undefined}
                            onClick={() => markStudent(student.id, "absent")}
                          >
                            <AbsentIcon className="mr-1 h-3.5 w-3.5" />
                            Absent
                          </Button>
                        </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : null}

              <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
                {motivationalByStep[3]}
              </p>

              {/* Point 3 - Bouton désactivé tant que tous les élèves ne sont pas marqués */}
              <Button
                type="button"
                size="lg"
                className="w-full min-h-[56px]"
                data-testid="teacher-students-submit"
                disabled={submitStudentsMutation.isPending || !allStudentsMarked}
                onClick={() => { void handleSubmitStudents() }}
              >
                {submitStudentsMutation.isPending
                  ? "Envoi en cours..."
                  : !allStudentsMarked
                    ? `Marquer encore ${unmarkedCount} ${unmarkedCount > 1 ? studentLabels.pluralLower : studentLabels.singularLower}`
                    : `Valider l'appel - ${absentCount} absent${absentCount > 1 ? "s" : ""}`}
              </Button>
            </section>
          ) : null}

          {/* ── Step 4 - Fin du cours + scan QR de fin ────────────────────────── */}
          {step === 4 ? (
            <section className="space-y-4 rounded-xl border p-2" data-testid="teacher-checkin-step-4">
              <div className="space-y-2 rounded-lg border border-green-200 bg-green-50 px-3 py-3">
                <p className="text-sm font-medium text-green-800">
                  {isReadyToFinishWithoutRollCall ? `Cours sans pointage ${studentLabels.pluralLower}` : "Cours en cours"} : {slot.subject_name} {slot.class_name}
                </p>
                <p className="text-xs text-green-700">
                  Début : {formatTime(slot.start_time)} - Salle {slot.room_name}
                </p>
                <p className="text-xs text-green-700">
                  {isReadyToFinishWithoutRollCall
                    ? `L'appel des ${studentLabels.pluralLower} n'a pas été soumis dans le délai. Clôturez le cours avant la fin de la fenêtre autorisée.`
                    : motivationalByStep[4]}
                </p>
              </div>

              {!endQrScanned ? (
                <>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
                    <p className="text-xs font-medium text-blue-800">
                      Scannez le QR code de la salle {slot.room_name} pour confirmer la fin du cours.
                      {canSkipQrStep ? null : " Ce scan est obligatoire."}
                    </p>
                  </div>

                  <QRScanner
                    scheduleId={slot.id}
                    scanType="end"
                    onTokenDetected={(token) => { void handleEndQrDetected(token) }}
                  />

                  {endQrMutation.isError ? (
                    <Alert variant="destructive">
                      <AlertDescription>
                        QR non reconnu. Scannez exactement le même QR code qu'au début du cours.
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {canSkipQrStep ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      data-testid="teacher-end-skip-qr"
                      disabled={endQrSkipMutation.isPending}
                      onClick={() => { void handleSkipEndQr() }}
                    >
                      {endQrSkipMutation.isPending ? "..." : "Terminer sans scanner"}
                    </Button>
                  ) : null}
                </>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  className="w-full min-h-[72px] bg-red-600 text-white hover:bg-red-700"
                  data-testid="teacher-finish-course-submit"
                  disabled={finishCourseMutation.isPending}
                  onClick={() => { void handleFinishCourse() }}
                >
                  {finishCourseMutation.isPending ? "Clôture en cours..." : "Terminer le cours"}
                </Button>
              )}
            </section>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ── Modale "appel maintenant ou plus tard ?" ─────────────────── */}
      <AlertDialog open={showRollCallPrompt} onOpenChange={setShowRollCallPrompt}>
        {/* Choix explicite : Échap ne doit pas fermer la question sans enregistrer « plus tard ». */}
        <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{`Faire le pointage des ${studentLabels.pluralLower} maintenant ?`}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  {`${checkedInAfterEnd ? "Votre pointage est arrivé après la fin du cours (compté absent). " : "Votre présence est confirmée. "}Souhaitez-vous faire le pointage des ${studentLabels.pluralLower} maintenant ou plus tard ?`}
                </p>
                <p className="font-medium text-amber-900">
                  Le pointage doit être effectué avant {rollCallDeadlineLabel} (15 min après la fin du cours).
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleRollCallLater}>Le faire plus tard</AlertDialogCancel>
            <AlertDialogAction onClick={handleRollCallNow}>Faire l'appel maintenant</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
