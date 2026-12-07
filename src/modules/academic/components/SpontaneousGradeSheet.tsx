import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"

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
import { Button } from "@/components/ui/button"
import { Sheet } from "@/components/ui/sheet"
import { apiErrorCode, isNetworkUnavailable, userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatPersonName } from "@/shared/utils/person-name"
import { hasValidatedTeacherPresence, teacherScheduleApi, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import {
  createSpontaneousGrade,
  fetchEntryPeriod,
  fetchEvaluationsScope,
  type SpontaneousGradePayload,
} from "../academic.api"
import { invalidateAcademicReportScope } from "../academic-report-cache"
import { classRosterQueryKey, listClassRoster } from "../class-roster"
import {
  blockingReason,
  loadPreferredMode,
  parseCoefficient,
  parsePoints,
  parseScore,
  pastEvaluations,
  pointsAmount,
  resolveBonusChoice,
  savePreferredMode,
  upcomingEvaluation,
  type BonusTarget,
  type SpontaneousMode,
} from "../spontaneous-grade.logic"
import { ModeToggle, PointsCard, ReasonCard, ScoreCard, TargetCard } from "./spontaneous/FormCards"
import { StudentAvatar, StudentIdentity } from "./spontaneous/parts"
import { SavedConfirmation, type SavedNote } from "./spontaneous/SavedConfirmation"
import {
  FooterHint,
  SendError,
  SheetFooterBar,
  SheetScrollArea,
  SpontaneousSheetContent,
  primaryActionClass,
} from "./spontaneous/SheetFrame"
import { StudentPicker } from "./spontaneous/StudentPicker"

const NOT_SENT = "La note n’a pas été enregistrée. Vérifiez votre connexion et réessayez."

type Props = {
  open: boolean
  slot: ScheduleSlot | null
  attendance?: TeacherAttendance
  onOpenChange: (open: boolean) => void
}

/**
 * Note spontanée depuis la carte du cours : choix de l'élève, saisie, puis confirmation.
 * Fermer avec une saisie en cours demande confirmation.
 */
export function SpontaneousGradeSheet({ open, slot, attendance, onOpenChange }: Props) {
  const dirtyRef = useRef(false)
  const [confirmingClose, setConfirmingClose] = useState(false)
  const onDirtyChange = useCallback((dirty: boolean) => { dirtyRef.current = dirty }, [])
  const requestOpenChange = (next: boolean) => {
    if (!next && dirtyRef.current) setConfirmingClose(true)
    else onOpenChange(next)
  }

  return (
    <>
      <Sheet open={open} onOpenChange={requestOpenChange}>
        <SpontaneousSheetContent
          title="Note spontanée"
          subtitle={slot ? `${slot.subject_name} · ${slot.class_name} · ${slot.start_time.slice(0, 5)}-${slot.end_time.slice(0, 5)}` : ""}
        >
          {/* Le contenu est remonté à chaque cours : aucun brouillon ne passe d'un cours à l'autre. */}
          {slot ? (
            <SheetBody
              key={`${slot.id}-${slot.date ?? ""}`}
              slot={slot}
              attendance={attendance}
              onDirtyChange={onDirtyChange}
              onDone={() => onOpenChange(false)}
            />
          ) : null}
        </SpontaneousSheetContent>
      </Sheet>
      <AlertDialog open={confirmingClose} onOpenChange={setConfirmingClose}>
        <AlertDialogContent className="form-screen w-[calc(100%-2rem)] rounded-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Abandonner la saisie ?</AlertDialogTitle>
            <AlertDialogDescription>Ce que vous avez saisi n’a pas été enregistré.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="min-h-[3rem] rounded-field">Continuer la saisie</AlertDialogCancel>
            <AlertDialogAction className="min-h-[3rem] rounded-field" onClick={() => { dirtyRef.current = false; onOpenChange(false) }}>
              Abandonner
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

type Draft = {
  score: string
  coefficient: string
  points: string
  customPoints: boolean
  target: BonusTarget | null
  pastEvaluationId: string
  reason: string
  customReason: boolean
}

const EMPTY_DRAFT: Draft = {
  score: "", coefficient: "1", points: "1", customPoints: false, target: null,
  pastEvaluationId: "", reason: "", customReason: false,
}

/** Valeurs propres à un élève : jamais reportées sur le suivant. Coefficient, points et cible restent, bien visibles. */
const clearStudentValues = (draft: Draft): Draft => ({ ...draft, score: "", pastEvaluationId: "", reason: "", customReason: false })

function SheetBody({ slot, attendance, onDirtyChange, onDone }: {
  slot: ScheduleSlot
  attendance?: TeacherAttendance
  onDirtyChange: (dirty: boolean) => void
  onDone: () => void
}) {
  const labels = useStudentLabels()
  const queryClient = useQueryClient()
  const classId = slot.class_id
  const subjectId = slot.subject_id ?? ""
  const lessonDate = slot.date ?? ""

  const [studentId, setStudentId] = useState("")
  const [picking, setPicking] = useState(true)
  const [search, setSearch] = useState("")
  const [mode, setModeState] = useState<SpontaneousMode>(() => loadPreferredMode(classId, subjectId))
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState<SavedNote | null>(null)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  const entryPeriodQuery = useQuery({
    queryKey: ["evaluations", "entry-period", classId, lessonDate],
    queryFn: () => fetchEntryPeriod(classId, lessonDate),
    enabled: Boolean(classId && lessonDate),
  })
  const gradingPeriod = entryPeriodQuery.data?.period
  const studentsQuery = useQuery({
    queryKey: classRosterQueryKey(classId, gradingPeriod?.id ?? "", true),
    queryFn: () => listClassRoster(classId, gradingPeriod?.id ?? "", true),
    // La liste dépend de la période : on attend de la connaître.
    enabled: Boolean(classId) && !entryPeriodQuery.isLoading,
  })
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, gradingPeriod?.id ?? ""],
    queryFn: () => fetchEvaluationsScope(classId, gradingPeriod!.id),
    enabled: Boolean(gradingPeriod?.id),
  })

  // L'appel de ce cours : un élève absent ne peut pas recevoir de note spontanée (le serveur le refuse aussi).
  const rollCallQuery = useQuery({
    queryKey: ["student-roll-call", slot.id, lessonDate],
    queryFn: () => teacherScheduleApi.getStudentRollCall(slot.id, lessonDate),
    enabled: Boolean(slot.id && lessonDate),
    staleTime: 0,
    refetchOnMount: "always",
  })
  const absentIds = useMemo(
    () => new Set((rollCallQuery.data ?? []).filter((row) => row.status === "absent" || row.status === "excused").map((row) => row.student_id)),
    [rollCallQuery.data],
  )

  const students = useMemo(
    () => [...(studentsQuery.data?.data ?? [])].sort((a, b) => formatPersonName(a).localeCompare(formatPersonName(b), "fr")),
    [studentsQuery.data],
  )
  const student = students.find((item) => item.id === studentId) ?? null
  const studentName = student ? formatPersonName(student) : ""
  const evaluations = useMemo(() => scopeQuery.data?.evaluations ?? [], [scopeQuery.data])
  const upcoming = upcomingEvaluation(evaluations, subjectId, lessonDate)
  const past = pastEvaluations(evaluations, subjectId, lessonDate)
  const scopeStatus = scopeQuery.data ? "ready" : scopeQuery.isError ? "error" : "loading"
  const choice = resolveBonusChoice(draft.target, Boolean(upcoming), past.length)
  const pastTarget = past.find((evaluation) => evaluation.id === draft.pastEvaluationId) ?? null
  const targetEvaluation = choice === "next" ? upcoming : choice === "previous" ? pastTarget : null

  const parsedScore = parseScore(draft.score)
  const parsedCoefficient = parseCoefficient(draft.coefficient)
  const parsedPoints = parsePoints(draft.points)

  const unavailableReason = (() => {
    if (entryPeriodQuery.isLoading) return null
    if (!slot.date) return "La date de cette occurrence de cours est indisponible."
    if (!hasValidatedTeacherPresence(attendance)) return "Votre présence à ce cours doit être confirmée et validée avant toute note spontanée."
    if (entryPeriodQuery.isError) return "Impossible de vérifier la période de saisie. Réessayez."
    if (!gradingPeriod) return entryPeriodQuery.data?.code === "FINAL_PERIOD_CALCULATION_STARTED"
      ? "Le calcul des moyennes de la dernière période a commencé : les notes spontanées sont fermées pour cette année."
      : entryPeriodQuery.data?.code === "SCHOOL_YEAR_NOT_STARTED"
        ? "Cette année scolaire n’a pas encore commencé."
        : "Aucune période de saisie n’est ouverte pour cette date. Demandez à la direction de vérifier le calendrier."
    if (studentsQuery.isError) return `Impossible de charger les ${labels.pluralLower} de cette classe. Réessayez.`
    if (!subjectId) return "La matière officielle de ce créneau doit être confirmée par la direction."
    return null
  })()
  const locked = Boolean(unavailableReason)

  const reason = blockingReason({
    invalid: mode === "grade"
      ? draft.score !== "" && parsedScore === null ? "la note" : null
      : parsedPoints === null ? "les points" : null,
    needsDevoir: mode === "bonus" && scopeStatus === "ready" && choice === "previous" && !pastTarget,
    missing: [
      ...(mode === "grade" && draft.score === "" ? ["la note"] : []),
      ...(draft.reason.trim() ? [] : ["le justificatif"]),
    ],
  })
  const canSave = !locked && !reason && Boolean(gradingPeriod && student) && (mode === "grade" || scopeStatus === "ready")

  const mutation = useMutation({
    mutationFn: ({ payload }: { payload: SpontaneousGradePayload; studentName: string; matricule: string | null }) =>
      createSpontaneousGrade(payload),
    onSuccess: (result, { payload, studentName: name, matricule }) => {
      const base = { studentName: name, matricule, reason: payload.comment }
      setSaved(payload.kind === "grade"
        ? { ...base, kind: "grade", score: payload.score, coefficient: payload.coefficient }
        : {
          ...base, kind: "bonus", points: payload.points, later: Boolean(payload.attachLater),
          targetLabel: result.kind === "bonus" ? result.target?.label ?? null : null,
        })
      setDirty(false)
      void invalidateAcademicReportScope(queryClient, classId, payload.gradingPeriodId)
    },
    onError: (error) => {
      // Un devoir a été programmé entre-temps : la liste se recharge et propose de le choisir.
      if (apiErrorCode(error) === "ADJUSTMENT_ATTACH_LATER_UNAVAILABLE") void scopeQuery.refetch()
    },
  })
  const notSent = mutation.isError && isNetworkUnavailable(mutation.error)
  const sendError = !mutation.isError ? null : notSent ? NOT_SENT : userMessageOf(mutation.error, NOT_SENT)

  const patch = (values: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...values }))
    setDirty(true)
    if (mutation.isError) mutation.reset()
  }
  const setMode = (next: SpontaneousMode) => {
    if (next === mode) return
    setModeState(next)
    savePreferredMode(classId, subjectId, next)
    // Les motifs proposés diffèrent d'un type à l'autre : rien de masqué ne doit partir.
    setDraft((current) => ({ ...current, reason: "", customReason: false }))
    mutation.reset()
  }
  const pickStudent = (id: string) => {
    if (id !== studentId) setDraft(clearStudentValues)
    setStudentId(id)
    setPicking(false)
    setSearch("")
    mutation.reset()
  }
  const gradeAnother = () => {
    setDraft(clearStudentValues)
    setStudentId("")
    setPicking(true)
    setSaved(null)
    mutation.reset()
  }
  const save = () => {
    if (!canSave || mutation.isPending || !gradingPeriod || !student) return
    const context = {
      lessonSlotId: slot.id,
      subjectId,
      classId,
      gradingPeriodId: gradingPeriod.id,
      evaluationDate: lessonDate,
      studentId: student.id,
      comment: draft.reason.trim(),
    }
    const payload: SpontaneousGradePayload = mode === "grade"
      ? { ...context, kind: "grade", score: parsedScore!, coefficient: parsedCoefficient! }
      : {
        ...context, kind: "bonus", points: parsedPoints!,
        evaluationId: choice === "previous" ? pastTarget!.id : null,
        ...(choice === "later" ? { attachLater: true } : {}),
      }
    mutation.mutate({ payload, studentName, matricule: student.matricule ?? null })
  }

  const actionLabel = mode === "grade"
    ? parsedScore === null ? "Enregistrer la note" : `Enregistrer ${draft.score.trim()} / 20`
    : parsedPoints === null ? "Enregistrer les points" : `${parsedPoints > 0 ? "Ajouter" : "Retirer"} ${pointsAmount(parsedPoints)}`
  const reminder = mode === "grade"
    ? `${studentName} · coefficient ${draft.coefficient}`
    : `${studentName} · ${choice === "later" ? "à rattacher plus tard" : targetEvaluation?.label ?? ""}`

  if (saved) {
    return (
      <>
        <SheetScrollArea><SavedConfirmation saved={saved} /></SheetScrollArea>
        <SheetFooterBar>
          <Button type="button" className={primaryActionClass} onClick={gradeAnother}>{`Noter un autre ${labels.singularLower}`}</Button>
          <Button type="button" variant="ghost" className="min-h-[3rem] w-full rounded-field font-bold text-brand-strong hover:text-brand-strong" onClick={onDone}>Terminer</Button>
        </SheetFooterBar>
      </>
    )
  }

  const alert = unavailableReason ? (
    <Alert className="rounded-field border-warning-border bg-warning-tint text-warning-strong">
      <AlertDescription>{unavailableReason}</AlertDescription>
    </Alert>
  ) : null

  if (picking || !student || absentIds.has(student.id)) {
    return (
      <SheetScrollArea key="student">
        {alert}
        <StudentPicker
          students={students}
          absentIds={absentIds}
          className={slot.class_name}
          loading={entryPeriodQuery.isLoading || studentsQuery.isLoading || rollCallQuery.isLoading}
          disabled={locked}
          search={search}
          onSearch={setSearch}
          onPick={pickStudent}
        />
      </SheetScrollArea>
    )
  }

  const busy = mutation.isPending
  const disabled = locked || busy
  return (
    <>
      <SheetScrollArea key="form">
        {alert}
        <div className="flex items-center gap-3 rounded-card border bg-card p-3.5">
          <StudentAvatar student={student} />
          <StudentIdentity name={studentName} matricule={student.matricule} />
          <Button type="button" variant="outline" className="min-h-[2.75rem] shrink-0 rounded-field bg-card font-bold text-brand-strong" disabled={busy} onClick={() => setPicking(true)}>
            Changer
          </Button>
        </div>
        <ModeToggle mode={mode} disabled={disabled} onChange={setMode} />
        {mode === "grade" ? (
          <ScoreCard
            score={draft.score}
            coefficient={draft.coefficient}
            disabled={disabled}
            onScore={(score) => patch({ score })}
            onCoefficient={(coefficient) => patch({ coefficient })}
          />
        ) : (
          <>
            <PointsCard points={draft.points} custom={draft.customPoints} disabled={disabled} onChange={(points, customPoints) => patch({ points, customPoints })} />
            <TargetCard
              status={scopeStatus}
              choice={choice}
              upcoming={upcoming}
              past={past}
              pastEvaluationId={draft.pastEvaluationId}
              disabled={disabled}
              onChoice={(target) => patch({ target })}
              onPast={(pastEvaluationId) => patch({ pastEvaluationId })}
              onRetry={() => void scopeQuery.refetch()}
            />
          </>
        )}
        <ReasonCard mode={mode} reason={draft.reason} custom={draft.customReason} disabled={disabled} onChange={(value, customReason) => patch({ reason: value, customReason })} />
      </SheetScrollArea>
      <SheetFooterBar>
        {sendError ? <SendError message={sendError} /> : locked ? null : <FooterHint reason={reason} reminder={reminder} />}
        <Button type="button" className={primaryActionClass} disabled={!canSave || busy} aria-busy={busy} onClick={save}>
          {busy ? <><Loader2 className="animate-spin" aria-hidden="true" />Enregistrement…</> : notSent ? "Réessayer" : actionLabel}
        </Button>
      </SheetFooterBar>
    </>
  )
}
