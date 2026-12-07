import { useEffect, useMemo, useState } from "react"
import { Navigate, useNavigate, useSearchParams } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { teacherScheduleApi, type ScheduleSlot } from "@/modules/attendance/attendance.api"
import CourseCard from "@/modules/attendance/components/CourseCard"
import DayPicker, { startOfWeekMonday, toDateKey } from "@/modules/attendance/components/DayPicker"
import TeacherCheckInFlow from "@/modules/attendance/components/TeacherCheckInFlow"
import { SpontaneousGradeSheet } from "@/modules/academic/components/SpontaneousGradeSheet"
import { fetchTeacherAcademicContext } from "@/modules/academic/academic.api"
import { usePlannedEvaluations } from "@/modules/academic/usePlannedEvaluations"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/shared/components/EmptyState"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { TEACHER_BAND_OVERLAP, TeacherBandBridge, TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { cn } from "@/lib/utils"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { teacherAppTourSteps } from "@/shared/lib/tour-steps"
import { CalendarIcon } from "@/shared/components/icons"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { useAuthStore } from "@/shared/store/auth.store"
import { useRollCallStore } from "@/shared/store/rollCall.store"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { attendanceTone } from "@/shared/utils/status-tone"
import { fetchTeacherLessonLogSummary } from "@/modules/lesson-log/lesson-log.api"
import { LessonLogTodayRow } from "@/modules/lesson-log/components/LessonLogTodayRow"
import { fromCourse } from "@/modules/lesson-log/lesson-log-return"
import { usePermissions } from "@/shared/hooks/usePermissions"

// JS getDay() : 0=Dim → remap ISO 1=Lun … 6=Sam, 7=Dim
const getDayOfWeek = (date: Date) => {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

const formatDateRange = (start: Date, end: Date) => {
  const formatter = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" })
  return `${formatter.format(start)} au ${formatter.format(end)}`
}

const formatSelectedDate = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "2-digit",
  }).format(date)

const sortByTime = (left: ScheduleSlot, right: ScheduleSlot) =>
  `${left.start_time}-${left.end_time}`.localeCompare(`${right.start_time}-${right.end_time}`)

const getDefaultTeachingDate = () => {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  if (date.getDay() === 0) {
    date.setDate(date.getDate() + 1)
  }
  return date
}

/** Jour demandé dans l'adresse (retour depuis le cahier de textes), sinon le prochain jour de cours. */
const parseRequestedDate = (value: string | null): Date | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

const getCurrentMonthKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  return `${year}-${month}`
}

const courseRefOf = (slot: ScheduleSlot) =>
  ({ classId: slot.class_id, subjectId: slot.subject_id, date: slot.date ?? "", startTime: slot.start_time })

export default function TeacherSchedulePage() {
  const user = useAuthStore((state) => state.user)
  const { isOnline } = useNetworkStatus()
  const tour = useTourGuide("teacher-app", true)
  const navigate = useNavigate()
  const { hasPermission } = usePermissions()
  const canWriteLessonLog = hasPermission("cahier_textes.saisir")
  const lessonLogQuery = useQuery({
    queryKey: ["lesson-log", "teacher", "summary"],
    queryFn: fetchTeacherLessonLogSummary,
    enabled: canWriteLessonLog,
  })
  const pendingLessonLog = new Set((lessonLogQuery.data?.pendingSessions ?? []).map((session) => `${session.scheduleId}_${session.sessionDate}`))

  const [searchParams] = useSearchParams()
  const returnCourseId = searchParams.get("cours")
  const [selectedDate, setSelectedDate] = useState(() => parseRequestedDate(searchParams.get("date")) ?? getDefaultTeachingDate())
  const [activeSlot, setActiveSlot] = useState<ScheduleSlot | null>(null)
  const [spontaneousGradeSlot, setSpontaneousGradeSlot] = useState<ScheduleSlot | null>(null)
  // true quand le flux est ouvert en mode « correction de l'appel » (étape 3 directe).
  const [editingRollCall, setEditingRollCall] = useState(false)
  // Tick horloge : force un re-render périodique pour que les états dépendant de
  // l'heure (statut des cours, auto-fermeture du bouton « Terminer le cours ») se
  // mettent à jour sans interaction. Sans ce minuteur, le bouton restait affiché
  // bien après l'heure prévue tant que la page n'était pas rechargée.
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 60_000)
    return () => clearInterval(interval)
  }, [])

  const selectedDateKey = toDateKey(selectedDate)
  const currentMonth = useMemo(() => getCurrentMonthKey(), [])

  /**
   * ── FIX créneaux infinis ────────────────────────────────────────────────
   *
   * Ancienne version (bug) :
   *   queryKey: ["teacher-schedule", "week"]  ← jamais invalidé
   *   queryFn: getMyScheduleWeek()            ← sans argument de date
   *   → backend résolvait la période active d'AUJOURD'HUI dans tous les cas
   *   → naviguer vers une autre semaine n'invalidait pas le cache
   *   → si la semaine naviguée n'est pas couverte par la période active d'aujourd'hui
   *     les créneaux d'aujourd'hui s'affichaient quand même à l'infini
   *
   * Correction :
   *   queryKey: ["teacher-schedule", "week", selectedDateKey]
   *   → React Query refetch automatiquement quand selectedDate change
   *   queryFn: getMyScheduleWeek(selectedDateKey)
   *   → backend résout la période active POUR LA DATE SÉLECTIONNÉE
   *   → si aucune période ne couvre cette date → résultat [] → EmptyState
   */
  const scheduleQuery = useQuery({
    queryKey: ["teacher-schedule", "week", selectedDateKey],
    queryFn: () => teacherScheduleApi.getMyScheduleWeek(selectedDateKey),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    // Changement de jour : on garde les cours affichés (atténués) au lieu de repasser par un squelette.
    placeholderData: keepPreviousData,
  })

  // Arrêt des notes de fin d'année : pas de « Note spontanée » dans les classes concernées.
  const teacherContextQuery = useQuery({
    queryKey: ["academic", "teacher-context"],
    queryFn: fetchTeacherAcademicContext,
    staleTime: 1000 * 60 * 5,
  })
  const closedClassIds = new Set((teacherContextQuery.data?.classes ?? []).filter((item) => item.newEvaluationsOpen === false).map((item) => item.id))

  const attendanceQuery = useQuery({
    queryKey: ["teacher-attendance", selectedDateKey],
    queryFn: () => teacherScheduleApi.getMyAttendanceForDate(selectedDateKey),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchInterval: (query) => query.state.data?.some((entry) => entry.validation_status === "pending") ? 30_000 : false,
    placeholderData: keepPreviousData,
  })
  // Vrai tant que les cours ou pointages affichés sont ceux du jour précédent : aucune action ne doit les viser.
  const isDaySwitching = scheduleQuery.isPlaceholderData || attendanceQuery.isPlaceholderData

  const complianceQuery = useQuery({
    queryKey: ["teacher-compliance", currentMonth],
    queryFn: () => teacherScheduleApi.getMyCompliance(currentMonth),
    staleTime: 1000 * 60,
    gcTime: 1000 * 60 * 30,
  })

  const attendanceBySchedule = useMemo(() => {
    return new Map((attendanceQuery.data ?? []).map((entry) => [entry.schedule_id, entry]))
  }, [attendanceQuery.data])

  // Permet de marquer un créneau comme « terminé » (flowState = "done") quand :
  // - soit l'enseignant a déjà effectué une action de pointage indiquant la fin du cours (checked_out_at, student_rollcall_done ou room_scan_end_at non null)
  // - soit l'heure de fin du cours est dépassée depuis plus de 30 minutes (pour éviter les oublis de l'enseignant à la fin du cours)
  const markFlowDone = useRollCallStore((state) => state.markDone)

  const selectedDayOfWeek = getDayOfWeek(selectedDate)
  const defaultTeachingDate = useMemo(() => getDefaultTeachingDate(), [])

  const daySlots = useMemo(() => {
    return (scheduleQuery.data ?? [])
      .filter((slot) => slot.day_of_week === selectedDayOfWeek)
      .map((slot) => ({ ...slot, date: selectedDateKey }))
      .sort(sortByTime)
  }, [scheduleQuery.data, selectedDateKey, selectedDayOfWeek])

  const evaluationReminderOf = usePlannedEvaluations(teacherContextQuery.data, daySlots.map(courseRefOf))
  // Retour sur un cours : on le replace au milieu de l'écran, une fois la liste affichée.
  const hasReturnCourse = daySlots.some((slot) => slot.id === returnCourseId)
  useEffect(() => {
    if (!hasReturnCourse) return
    const frame = requestAnimationFrame(() => {
      document.querySelector(`[data-course-id="${returnCourseId}"]`)?.scrollIntoView?.({ block: "center" })
    })
    return () => cancelAnimationFrame(frame)
  }, [hasReturnCourse, returnCourseId])

  useEffect(() => {
    // Les pointages du jour précédent ne disent rien du jour affiché : pas de fermeture automatique tant qu'ils sont là.
    if (isDaySwitching) return
    const now = new Date()

    for (const slot of daySlots) {
      const flowState = useRollCallStore.getState().getFlowState(slot.id, selectedDateKey)
      if (flowState !== "ready_to_finish" && flowState !== "ready_to_finish_without_rollcall") {
        continue
      }

      const attendance = attendanceBySchedule.get(slot.id)
      if (attendance?.checked_out_at || attendance?.room_scan_end_at) {
        markFlowDone(slot.id, selectedDateKey)
        continue
      }

      const [hours, minutes] = slot.end_time.split(":")
      const endDate = new Date(selectedDate)
      endDate.setHours(Number(hours) || 0, Number(minutes) || 0, 0, 0)
      const autoCloseAt = new Date(endDate.getTime() + 30 * 60 * 1000)
      if (now > autoCloseAt) {
        markFlowDone(slot.id, selectedDateKey)
      }
    }
    // nowTick : relance cette vérification à chaque tick d'horloge (60s) pour que
    // l'auto-fermeture s'applique à l'heure dite sans rechargement.
  }, [attendanceBySchedule, daySlots, isDaySwitching, markFlowDone, selectedDate, selectedDateKey, nowTick])

  /**
   * Les points highlighted dans le DayPicker = jours de la semaine affichée
   * qui ont au moins 1 cours dans la période active de cette semaine.
   * Si la semaine n'a pas de période → scheduleQuery.data = [] → aucun highlight.
   */
  const highlightDates = useMemo(() => {
    const weekStart = startOfWeekMonday(selectedDate)
    const days = Array.from({ length: 6 }, (_, index) => {
      const day = new Date(weekStart)
      day.setDate(weekStart.getDate() + index)
      day.setHours(0, 0, 0, 0)
      return day
    })
    const daySet = new Set((scheduleQuery.data ?? []).map((slot) => slot.day_of_week))
    return days.filter((day) => daySet.has(getDayOfWeek(day)))
  }, [scheduleQuery.data, selectedDate])

  const weekStart = startOfWeekMonday(selectedDate)
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekStart.getDate() + 5) // samedi

  if (!user) return <Navigate to="/" replace />

  if (user.role !== "teacher") {
    return (
      <Alert variant="destructive">
        <AlertDescription>Cette page est réservée aux enseignants.</AlertDescription>
      </Alert>
    )
  }

  return (
    <>
      <TourGuide
        steps={teacherAppTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
    <div className="space-y-3 pb-4" data-testid="teacher-schedule-page">

      {!isOnline ? (
        <OfflineIndicator forceState="offline" offlineCapable />
      ) : (
        <OfflineIndicator offlineCapable />
      )}

      <TeacherPageBand
        eyebrow="Aujourd'hui et semaine"
        title="Mon planning"
        subtitle={`Semaine du ${formatDateRange(weekStart, weekEnd)} · ${formatSelectedDate(selectedDate)}`}
        tourId="teacher-app-header"
      />
      <TeacherBandBridge />

      <section className={cn("rounded-card bg-card p-4 shadow-soft", TEACHER_BAND_OVERLAP)} data-tour="teacher-app-compliance" aria-label="Taux de conformité du mois">
          {complianceQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3 w-full rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
          ) : complianceQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>Impossible de charger votre taux de conformité.</AlertDescription>
            </Alert>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="mb-2 text-item font-bold">Taux de conformité du mois</p>
                {/* La couleur suit le taux (mêmes seuils que le tableau de bord) : un taux bas n'est plus affiché en vert. */}
                <StatusBadge tone={complianceQuery.data?.hasScheduledLessons ? attendanceTone(complianceQuery.data.complianceRate) : "neutral"} icon={null}>
                  {Math.round(complianceQuery.data?.complianceRate ?? 0)}%
                </StatusBadge>
              </div>
              <Progress value={complianceQuery.data?.complianceRate ?? 0} aria-label="Taux de conformité du mois" className="h-2 bg-border" />
              {complianceQuery.data && !complianceQuery.data.hasScheduledLessons ? (
                <p className="mt-2 text-xs text-muted-foreground">Aucun cours programmé ce mois</p>
              ) : null}
            </>
          )}
      </section>


      {/* Accès permanent au cahier de textes, même quand toutes les séances sont rédigées (« À jour »). */}
      {lessonLogQuery.data ? <LessonLogTodayRow toWrite={lessonLogQuery.data.toWrite} late={lessonLogQuery.data.late} corrections={lessonLogQuery.data.corrections} /> : null}

      <div data-tour="teacher-app-daypicker">
        <DayPicker
          selectedDate={selectedDate}
          onChange={setSelectedDate}
          highlightDates={highlightDates}
        />
      </div>

      {scheduleQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-[108px] rounded-card" />
          ))}
        </div>
      ) : null}

      {scheduleQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Impossible de charger votre planning. Vérifiez la connexion, puis réessayez.</AlertDescription>
        </Alert>
      ) : null}

      {!scheduleQuery.isLoading && attendanceQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Impossible de charger vos statuts de pointage. Les cours restent visibles, mais les badges peuvent être incomplets.</AlertDescription>
        </Alert>
      ) : null}

      {!scheduleQuery.isLoading && !scheduleQuery.isError && daySlots.length === 0 ? (
        <EmptyState
          icon={CalendarIcon}
          title="Pas de cours ce jour"
          description="Aucun créneau actif pour ce jour. Sélectionnez un autre jour de la semaine."
          action={
            toDateKey(selectedDate) !== toDateKey(defaultTeachingDate)
              ? { label: "Revenir au prochain jour de cours", onClick: () => setSelectedDate(defaultTeachingDate) }
              : undefined
          }
        />
      ) : null}

      {!scheduleQuery.isLoading && daySlots.length > 0 ? (
        <ul className={cn("space-y-2", busyZoneClass(isDaySwitching))} aria-busy={isDaySwitching} data-testid="teacher-schedule-list">
          {daySlots.map((slot, index) => (
            <CourseCard
              key={slot.id}
              tourAnchors={index === 0}
              slot={slot}
              evaluationReminder={evaluationReminderOf(courseRefOf(slot))}
              attendance={attendanceBySchedule.get(slot.id)}
              onStartCourse={(s) => { if (isDaySwitching) return; setEditingRollCall(false); setActiveSlot(s) }}
              onEditRollCall={(s) => { if (isDaySwitching) return; setEditingRollCall(true); setActiveSlot(s) }}
              onAddSpontaneousGrade={closedClassIds.has(slot.class_id) ? undefined : (s) => { if (!isDaySwitching) setSpontaneousGradeSlot(s) }}
              lessonLog={canWriteLessonLog && slot.date ? {
                pending: pendingLessonLog.has(`${slot.id}_${slot.date}`),
                onOpen: (course) => { if (!isDaySwitching && course.date) navigate(`/cahier-de-textes/${course.id}/${course.date}`, { state: { from: fromCourse(course.date, course.id) } }) },
              } : undefined}
            />
          ))}
        </ul>
      ) : null}

      {activeSlot ? (
        <TeacherCheckInFlow
          open={Boolean(activeSlot)}
          slot={activeSlot}
          editRollCall={editingRollCall}
          attendance={attendanceBySchedule.get(activeSlot.id)}
          onClose={() => { setActiveSlot(null); setEditingRollCall(false) }}
        />
      ) : null}
      <SpontaneousGradeSheet
        open={Boolean(spontaneousGradeSlot)}
        slot={spontaneousGradeSlot}
        attendance={spontaneousGradeSlot ? attendanceBySchedule.get(spontaneousGradeSlot.id) : undefined}
        onOpenChange={(open) => { if (!open) setSpontaneousGradeSlot(null) }}
      />
    </div>
    </>
  )
}
