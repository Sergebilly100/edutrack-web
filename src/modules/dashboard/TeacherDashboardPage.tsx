import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { fetchConductTeacherActions, fetchTeacherAcademicContext, listTeacherReportCardClaims, TEACHER_CLAIMS_QUERY_KEY } from "@/modules/academic/academic.api"
import { useTeacherClassProgress } from "@/modules/academic/useTeacherClassProgress"
import { usePlannedEvaluations } from "@/modules/academic/usePlannedEvaluations"
import { defaultEntryPeriodId } from "@/modules/academic/teacher-class-progress.logic"
import { businessToday } from "@/shared/lib/academic-calendar"
import { useRollCallStore } from "@/shared/store/rollCall.store"
import { teacherScheduleApi } from "@/modules/attendance/attendance.api"
import { fetchTeacherSchedule, type TeacherSchedule } from "@/modules/schedule/schedule.api"
import { getTeacherDayState } from "@/modules/dashboard/teacher-day-state"
import { fromDashboard } from "@/modules/lesson-log/lesson-log-return"
import { buildTeacherTodo, formatStartsIn, getCourseStatus, getRollCallState, rollCallDeadlineLabel } from "@/modules/dashboard/teacher-today.logic"
import {
  ClassesSection,
  DayDoneCard,
  FocusCourseCard,
  FocusCourseSkeleton,
  FreeDayCard,
  PlanningSection,
  TodoSection,
} from "@/modules/dashboard/components/TeacherTodayParts"
import { TEACHER_BAND_OVERLAP, TeacherBandBridge, TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { useAuthStore } from "@/shared/store/auth.store"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { teacherDashboardTourSteps } from "@/shared/lib/tour-steps"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { fetchTeacherLessonLogSummary } from "@/modules/lesson-log/lesson-log.api"
import { LessonLogTodayRow } from "@/modules/lesson-log/components/LessonLogTodayRow"
import { teacherLessonLogAlert } from "@/modules/lesson-log/lesson-log.logic"
import { usePermissions } from "@/shared/hooks/usePermissions"

const formatToday = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Abidjan" }).format(date)

/** « Bonjour, Koffi » : le premier mot du nom affiché du professeur. */
const greetingOf = (name: string | undefined) => {
  const first = name?.trim().split(/\s+/)[0]
  return first ? `Bonjour, ${first}` : "Bonjour"
}

const courseRefOf = (schedule: TeacherSchedule, date: string) =>
  ({ classId: schedule.class_id, subjectId: schedule.subject_id, date, startTime: schedule.start_at.slice(11, 16) })

export default function TeacherDashboardPage() {
  const { isOnline } = useNetworkStatus()
  const userName = useAuthStore((state) => state.user?.name)
  const navigate = useNavigate()
  const tour = useTourGuide("teacher-dashboard", true)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const businessDate = now.toISOString().slice(0, 10)
  const scheduleQuery = useQuery({
    queryKey: ["teacher-schedule", "me", businessDate],
    queryFn: fetchTeacherSchedule,
    refetchOnMount: "always",
    refetchInterval: isOnline ? 60_000 : false,
  })
  // Appel des élèves : `student_rollcall_done` par cours, pour proposer l'appel seulement tant que son délai court.
  const attendanceQuery = useQuery({
    queryKey: ["teacher-attendance", businessDate],
    queryFn: () => teacherScheduleApi.getMyAttendanceForDate(businessDate),
    staleTime: 60_000,
    refetchInterval: isOnline ? 60_000 : false,
  })
  const academicQuery = useQuery({ queryKey: ["academic", "teacher-context"], queryFn: fetchTeacherAcademicContext })
  // Réclamations de bulletin : la direction attend une vérification de note (en tête, c'est une demande).
  const claimsQuery = useQuery({ queryKey: TEACHER_CLAIMS_QUERY_KEY, queryFn: listTeacherReportCardClaims })
  const conductQuery = useQuery({
    queryKey: ["conduct", "teacher-actions"], queryFn: fetchConductTeacherActions,
    refetchOnMount: "always", refetchOnWindowFocus: "always", refetchInterval: 60_000,
  })
  const { hasPermission } = usePermissions()
  const canWriteLessonLog = hasPermission("cahier_textes.saisir")
  const lessonLogQuery = useQuery({
    queryKey: ["lesson-log", "teacher", "summary"],
    queryFn: fetchTeacherLessonLogSummary,
    enabled: canWriteLessonLog,
    refetchInterval: isOnline ? 120_000 : false,
  })
  const sessionKeyOf = (session: { scheduleId: string; sessionDate: string }) => `${session.scheduleId}_${session.sessionDate}`
  const pendingLessonLog = new Set((lessonLogQuery.data?.pendingSessions ?? []).map(sessionKeyOf))
  const correctionLessonLog = new Set((lessonLogQuery.data?.correctionSessions ?? []).map(sessionKeyOf))
  const lessonLogAlert = lessonLogQuery.data ? teacherLessonLogAlert(lessonLogQuery.data) : null
  const progress = useTeacherClassProgress(academicQuery.data)
  const closedCourses = useRollCallStore((state) => state.closed)

  const schedules = scheduleQuery.data ?? []
  // Cours terminés par le prof (fin enregistrée côté serveur ou envoyée depuis cet appareil),
  // même avant l'heure de fin prévue : ils ne sont plus « en cours ».
  const checkedOut = new Set((attendanceQuery.data ?? []).filter((entry) => entry.checked_out_at).map((entry) => entry.schedule_id))
  const isFinished = (schedule: (typeof schedules)[number]) =>
    checkedOut.has(schedule.id) || closedCourses[`${schedule.id}:${businessDate}`] != null
  const dayState = getTeacherDayState(schedules, now, isFinished)
  const focusSchedule = dayState.kind === "current" || dayState.kind === "next" ? dayState.schedule : null
  const dayCourses = schedules.map((schedule) => courseRefOf(schedule, businessDate))
  const evaluationReminderOf = usePlannedEvaluations(academicQuery.data, dayCourses)
  const entryPeriods = academicQuery.data?.gradingPeriods ?? []
  const entryPeriodId = defaultEntryPeriodId(entryPeriods, businessToday())
  const currentPeriod = entryPeriods.find((period) => period.id === entryPeriodId)
  const notesUrl = focusSchedule && currentPeriod
    ? `/academic/notes?classId=${encodeURIComponent(focusSchedule.class_id)}&gradingPeriodId=${encodeURIComponent(currentPeriod.id)}`
    : "/academic/notes"
  const periodLabel = progress.rows.find((row) => row.periodLabel)?.periodLabel ?? currentPeriod?.label ?? ""
  // « Saisir les notes » seulement si la classe du cours a des notes dues (devoir passé dont des notes manquent).
  const focusClassHasGradesToEnter = (progress.rows.find((row) => row.classId === focusSchedule?.class_id)?.dueMissing ?? 0) > 0

  const rollCallDone = new Set((attendanceQuery.data ?? []).filter((entry) => entry.student_rollcall_done).map((entry) => entry.schedule_id))
  const rollCallOf = (schedule: (typeof schedules)[number]) => getRollCallState(schedule, rollCallDone.has(schedule.id), now)

  const todo = buildTeacherTodo({
    rollCalls: attendanceQuery.isSuccess
      ? schedules.map((schedule) => ({
        id: schedule.id, className: schedule.class_name, subjectName: schedule.subject_name,
        state: rollCallOf(schedule), deadline: rollCallDeadlineLabel(schedule),
      }))
      : [],
    claims: claimsQuery.data ?? [],
    conduct: conductQuery.isFetchedAfterMount ? (conductQuery.data?.teacherActions ?? []) : [],
    classes: progress.rows,
  })
  const absences = schedules.filter((schedule) => schedule.attendance_status === "absent").length
  const showSummary = !scheduleQuery.isLoading && !scheduleQuery.isError
  const goPlanning = () => navigate("/attendance")

  return (
    <>
      {!isOnline ? <OfflineIndicator forceState="offline" offlineCapable /> : <OfflineIndicator offlineCapable />}
      <TourGuide
        steps={teacherDashboardTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />

      <TeacherPageBand title={greetingOf(userName)} subtitle={formatToday(now)} tourId="teacher-dashboard-header" />
      {/* La première carte (cours, journée terminée ou libre) chevauche le bas du bandeau. */}
      {!scheduleQuery.isError ? <TeacherBandBridge /> : null}

      <div className="space-y-6">
        {scheduleQuery.isLoading ? <FocusCourseSkeleton className={TEACHER_BAND_OVERLAP} /> : null}
        {scheduleQuery.isError ? <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>Vos cours ne sont pas disponibles. Vérifiez la connexion puis réessayez.</span><Button type="button" variant="outline" className="min-h-12" onClick={() => void scheduleQuery.refetch()}>Réessayer</Button></AlertDescription></Alert> : null}

        {showSummary && focusSchedule ? (
          <FocusCourseCard
            className={TEACHER_BAND_OVERLAP}
            kind={dayState.kind === "current" ? "current" : "next"}
            schedule={focusSchedule}
            evaluationReminder={evaluationReminderOf(courseRefOf(focusSchedule, businessDate))}
            startsIn={formatStartsIn(new Date(focusSchedule.start_at), now)}
            onOpenCourse={goPlanning}
            onEnterNotes={() => navigate(notesUrl)}
            canEnterNotes={focusClassHasGradesToEnter}
          />
        ) : null}
        {showSummary && dayState.kind === "finished" ? <DayDoneCard className={TEACHER_BAND_OVERLAP} total={dayState.count} absences={absences} onOpenPlanning={goPlanning} /> : null}
        {showSummary && dayState.kind === "free" ? <FreeDayCard className={TEACHER_BAND_OVERLAP} onOpenPlanning={goPlanning} /> : null}

        {/* Cahier de textes à jour : pas d'alerte. Séances à rédiger ou correction demandée : l'alerte le dit. */}
        {lessonLogQuery.data && lessonLogAlert ? <LessonLogTodayRow toWrite={lessonLogQuery.data.toWrite} late={lessonLogQuery.data.late} corrections={lessonLogQuery.data.corrections} /> : null}

        {conductQuery.isError ? <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-2"><span>Impossible de charger les avis de conduite à renseigner.</span><Button type="button" variant="outline" className="min-h-12" onClick={() => void conductQuery.refetch()}>Réessayer</Button></AlertDescription></Alert> : null}
        <TodoSection items={todo} onOpen={(href) => navigate(href)} />

        {/* Journée libre : la carte « Journée libre » suffit, pas de planning du jour vide. */}
        {showSummary && dayState.kind !== "free" ? (
          <PlanningSection
            schedules={schedules}
            statusOf={(schedule) => getCourseStatus(schedule, now, focusSchedule?.id ?? null, schedule.id, attendanceQuery.isSuccess ? rollCallOf(schedule) : "upcoming", isFinished(schedule))}
            highlightId={focusSchedule?.id ?? null}
            onOpenPlanning={goPlanning}
            lessonLogOf={canWriteLessonLog ? (schedule) => {
              const held = schedule.attendance_status === "present" || schedule.attendance_status === "late"
              if (!held) return null
              const key = sessionKeyOf({ scheduleId: schedule.id, sessionDate: businessDate })
              if (pendingLessonLog.has(key)) return "pending"
              return correctionLessonLog.has(key) ? "correction" : "open"
            } : undefined}
            onOpenLessonLog={(schedule) => navigate(`/cahier-de-textes/${schedule.id}/${businessDate}`, { state: { from: fromDashboard } })}
          />
        ) : null}

        {academicQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger vos classes pour le moment.</AlertDescription></Alert> : null}
        {!academicQuery.isError ? (
          <ClassesSection
            rows={progress.rows}
            periodLabel={periodLabel}
            isLoading={academicQuery.isLoading}
            onOpen={(row) => navigate(`/academic/notes?classId=${encodeURIComponent(row.classId)}${row.periodId ? `&gradingPeriodId=${encodeURIComponent(row.periodId)}` : ""}`)}
          />
        ) : null}
      </div>
    </>
  )
}
