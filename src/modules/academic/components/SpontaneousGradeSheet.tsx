import { useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowUpDown, CheckCircle2, Loader2, Minus, PenLine, Plus, Search } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import { describePointsAdjustment, formatScoreFr, retainedScore } from "@/shared/lib/grade-points"
import { statusToneText } from "@/shared/utils/status-tone"
import { formatPersonName } from "@/shared/utils/person-name"
import { hasValidatedTeacherPresence, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import type { StudentItem } from "@/modules/students/students.api"
import {
  createSpontaneousGrade,
  fetchEntryPeriod,
  fetchEvaluationsScope,
  type EvaluationWithGrades,
  type SpontaneousGradePayload,
} from "../academic.api"
import { invalidateAcademicReportScope } from "../academic-report-cache"
import { classRosterQueryKey, listClassRoster } from "../class-roster"
import {
  QUICK_POINTS,
  REASON_SUGGESTIONS,
  SPONTANEOUS_MAX,
  loadPreferredMode,
  parseCoefficient,
  parsePoints,
  parseScore,
  pastEvaluations,
  savePreferredMode,
  studentPointsOn,
  upcomingEvaluation,
  type BonusTarget,
  type SpontaneousMode,
} from "../spontaneous-grade.logic"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type Props = {
  open: boolean
  slot: ScheduleSlot | null
  attendance?: TeacherAttendance
  onOpenChange: (open: boolean) => void
}

const formatDay = (value: string | null) =>
  value ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(new Date(`${value}T00:00:00`)) : ""
const studentName = (student: StudentItem) => formatPersonName({ lastName: student.lastName, firstName: student.firstName })
/** Valeur des champs écrite à la française (« 1,5 »), comme le reste de l'application. */
const toFrenchDecimal = (value: number) => String(value).replace(".", ",")
const errorMessage = (error: unknown) => (userMessageOf(error))

/**
 * Note spontanée depuis la carte du cours : panneau du bas, pensé pour le téléphone en classe.
 * Le panneau reste ouvert après l'enregistrement pour noter plusieurs élèves à la suite.
 */
export function SpontaneousGradeSheet({ open, slot, attendance, onOpenChange }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto flex max-h-[92dvh] w-full max-w-xl flex-col gap-0 rounded-t-lg p-0 sm:bottom-4 sm:rounded-lg sm:border"
        // Pas de focus automatique : sur téléphone, le clavier masquerait la moitié du panneau.
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {/* Le contenu est remonté à chaque cours : aucun brouillon ne passe d'un cours à l'autre. */}
        {slot ? <SheetBody key={`${slot.id}-${slot.date ?? ""}`} slot={slot} attendance={attendance} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function SheetBody({ slot, attendance }: { slot: ScheduleSlot; attendance?: TeacherAttendance }) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const classId = slot.class_id
  const subjectId = slot.subject_id ?? ""
  const lessonDate = slot.date ?? ""

  const [studentId, setStudentId] = useState("")
  const [search, setSearch] = useState("")
  const [mode, setModeState] = useState<SpontaneousMode>(() => loadPreferredMode(classId, subjectId))
  const [score, setScore] = useState("")
  const [coefficient, setCoefficient] = useState("1")
  const [points, setPoints] = useState("1")
  const [target, setTarget] = useState<BonusTarget>("next")
  const [pastEvaluationId, setPastEvaluationId] = useState("")
  const [comment, setComment] = useState("")
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const setMode = (next: SpontaneousMode) => {
    setModeState(next)
    savePreferredMode(classId, subjectId, next)
    setComment("")
  }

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

  const students = useMemo(
    () => [...(studentsQuery.data?.data ?? [])].sort((a, b) => studentName(a).localeCompare(studentName(b), "fr")),
    [studentsQuery.data],
  )
  const selectedStudent = students.find((student) => student.id === studentId) ?? null
  const evaluations = useMemo(() => scopeQuery.data?.evaluations ?? [], [scopeQuery.data])
  const adjustments = scopeQuery.data?.adjustments ?? []
  const upcoming = upcomingEvaluation(evaluations, subjectId, lessonDate)
  const past = pastEvaluations(evaluations, subjectId, lessonDate)
  const targetEvaluation: EvaluationWithGrades | null = target === "next"
    ? upcoming
    : past.find((evaluation) => evaluation.id === pastEvaluationId) ?? null

  const parsedScore = parseScore(score)
  const parsedCoefficient = parseCoefficient(coefficient)
  const parsedPoints = parsePoints(points)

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
    if (studentsQuery.isError) return `Impossible de charger les ${studentLabels.pluralLower} de cette classe. Réessayez.`
    if (!subjectId) return "La matière officielle de ce créneau doit être confirmée par la direction."
    return null
  })()
  const locked = Boolean(unavailableReason)

  const valueReady = mode === "grade"
    ? parsedScore !== null && parsedCoefficient !== null
    : parsedPoints !== null && (target === "next" || Boolean(pastEvaluationId))
  const canSave = !locked && Boolean(gradingPeriod && selectedStudent && comment.trim()) && valueReady

  const mutation = useMutation({
    mutationFn: () => {
      if (!gradingPeriod || !selectedStudent) throw new Error(`Cours ou ${studentLabels.singularLower} indisponible`)
      const context = {
        lessonSlotId: slot.id,
        subjectId,
        classId,
        gradingPeriodId: gradingPeriod.id,
        evaluationDate: lessonDate,
        studentId: selectedStudent.id,
        comment: comment.trim(),
      }
      const payload: SpontaneousGradePayload = mode === "grade"
        ? { ...context, kind: "grade", score: parsedScore!, coefficient: parsedCoefficient! }
        : { ...context, kind: "bonus", points: parsedPoints!, evaluationId: target === "previous" ? pastEvaluationId : null }
      return createSpontaneousGrade(payload)
    },
    onSuccess: async (result) => {
      if (gradingPeriod) await invalidateAcademicReportScope(queryClient, classId, gradingPeriod.id)
      const name = selectedStudent ? studentName(selectedStudent) : `l’${studentLabels.singularLower}`
      const detail = result.kind === "bonus"
        ? result.target ? `Appliqué à « ${result.target.label} ».` : "En attente du prochain devoir."
        : "Compte dans la moyenne comme un devoir."
      setLastSaved(`${name} : ${mode === "grade" ? `${formatScoreFr(parsedScore!)}/20` : describePointsAdjustment(parsedPoints!).text}. ${detail}`)
      toast({ title: "Note spontanée enregistrée", description: `${name} · ${detail}` })
      // Le panneau reste ouvert : le mode et le devoir visé sont conservés pour l'élève suivant.
      setStudentId("")
      setSearch("")
      setScore("")
      setComment("")
      // Retour en haut : la confirmation et la recherche de l'élève suivant sont visibles.
      bodyRef.current?.scrollTo?.({ top: 0, behavior: "smooth" })
    },
    onError: (error) => toast({ title: "Enregistrement impossible", description: errorMessage(error), variant: "destructive" }),
  })

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr")
    if (!query) return students
    return students.filter((student) =>
      `${studentName(student)} ${student.matricule ?? ""}`.toLocaleLowerCase("fr").includes(query))
  }, [search, students])

  const summary = (() => {
    if (!selectedStudent) return `Choisissez un ${studentLabels.singularLower}.`
    const name = studentName(selectedStudent)
    if (mode === "grade") {
      return parsedScore === null ? `${name} : saisissez une note entre 0 et 20.`
        : `${name} : ${formatScoreFr(parsedScore)}/20, coefficient ${formatScoreFr(parsedCoefficient ?? 1)}.`
    }
    if (parsedPoints === null) return `${name} : choisissez un nombre de points.`
    const text = describePointsAdjustment(parsedPoints).text
    if (!targetEvaluation) {
      return target === "previous" ? `${name} : ${text}. Choisissez le devoir.` : `${name} : ${text}, en attente du prochain devoir.`
    }
    const grade = targetEvaluation.grades.find((item) => item.studentId === selectedStudent.id)
    if (!grade) return `${name} : ${text} sur « ${targetEvaluation.label} », dès que la note sera saisie.`
    const existing = studentPointsOn(adjustments, targetEvaluation.id, selectedStudent.id)
    const before = retainedScore(grade.score, grade.maxScore, existing)
    const after = retainedScore(grade.score, grade.maxScore, [...existing, parsedPoints])
    return `${name} : ${text} sur « ${targetEvaluation.label} », ${formatScoreFr(before)} → ${formatScoreFr(after)}/${grade.maxScore}.`
  })()

  const actionLabel = mode === "grade"
    ? parsedScore === null ? "Enregistrer la note" : `Enregistrer ${formatScoreFr(parsedScore)}/20`
    : parsedPoints === null ? "Enregistrer" : parsedPoints > 0
      ? `Ajouter ${describePointsAdjustment(parsedPoints).text.replace("+", "")}`
      : `Retirer ${describePointsAdjustment(parsedPoints).text.replace("−", "")}`

  const pointsTone = parsedPoints === null ? "neutral" : describePointsAdjustment(parsedPoints).tone
  const stepPoints = (delta: number) => {
    const current = parsePoints(points) ?? 0
    let next = current + delta
    if (next === 0) next += delta
    setPoints(toFrenchDecimal(Math.max(-SPONTANEOUS_MAX, Math.min(SPONTANEOUS_MAX, next))))
  }
  const stepCoefficient = (delta: number) => {
    const current = parseCoefficient(coefficient) ?? 1
    setCoefficient(toFrenchDecimal(Math.max(0.5, Math.min(SPONTANEOUS_MAX, current + delta))))
  }

  return (
    <>
      <SheetHeader className="border-b px-4 pb-3 pt-4 text-left sm:px-6">
        <SheetTitle>Note spontanée</SheetTitle>
        <SheetDescription>
          {slot.subject_name} · {slot.class_name} · {slot.start_time.slice(0, 5)}-{slot.end_time.slice(0, 5)}
        </SheetDescription>
      </SheetHeader>

      <div ref={bodyRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4 sm:px-6">
        {entryPeriodQuery.isLoading || studentsQuery.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />Chargement de la classe…
          </p>
        ) : null}
        {unavailableReason ? (
          <Alert className="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertDescription>{unavailableReason}</AlertDescription>
          </Alert>
        ) : null}
        {lastSaved ? (
          <p className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 animate-in fade-in duration-200 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{lastSaved}</span>
          </p>
        ) : null}

        <section aria-labelledby="spontaneous-student" className="space-y-2">
          <h3 id="spontaneous-student" className="text-sm font-medium">{studentLabels.singular}</h3>
          {selectedStudent ? (
            <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{studentName(selectedStudent)}</p>
                {selectedStudent.matricule ? <p className="text-xs text-muted-foreground">Matricule {selectedStudent.matricule}</p> : null}
              </div>
              <Button type="button" variant="ghost" className="min-h-12 shrink-0" onClick={() => setStudentId("")}>Changer</Button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  type="search"
                  aria-label={`Rechercher un ${studentLabels.singularLower}`}
                  placeholder="Nom, prénom ou matricule"
                  className="min-h-12 pl-9"
                  disabled={locked}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="max-h-56 overflow-y-auto rounded-lg border">
                {!studentsQuery.isLoading && filteredStudents.length === 0 ? (
                  <EmptyState
                    icon="none"
                    classNameRendu="py-6"
                    title={students.length === 0 ? `Aucun ${studentLabels.singularLower} confirmé` : `Aucun ${studentLabels.singularLower} trouvé`}
                    description={students.length === 0 ? `La classe n’a pas encore d’${studentLabels.singularLower} inscrit.` : "Vérifiez l’orthographe ou le matricule."}
                  />
                ) : (
                  <ul className="divide-y">
                    {filteredStudents.map((student) => (
                      <li key={student.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={locked}
                          className="h-auto min-h-12 w-full justify-between gap-3 rounded-none px-3 py-2 text-left font-normal"
                          onClick={() => { setStudentId(student.id); setLastSaved(null) }}
                        >
                          <span className="truncate font-medium">{studentName(student)}</span>
                          {student.matricule ? <span className="shrink-0 text-xs text-muted-foreground">{student.matricule}</span> : null}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        <section aria-labelledby="spontaneous-kind" className="space-y-3">
          <h3 id="spontaneous-kind" className="text-sm font-medium">Type de note</h3>
          <Tabs value={mode} onValueChange={(value) => setMode(value as SpontaneousMode)}>
            <TabsList aria-label="Type de note spontanée" className="grid h-auto w-full grid-cols-2">
              <TabsTrigger value="grade" disabled={locked} className="min-h-12 gap-2"><PenLine className="h-4 w-4" aria-hidden="true" />Note sur 20</TabsTrigger>
              <TabsTrigger value="bonus" disabled={locked} className="min-h-12 gap-2"><ArrowUpDown className="h-4 w-4" aria-hidden="true" />Bonus / malus</TabsTrigger>
            </TabsList>
          </Tabs>

          {mode === "grade" ? (
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
                <div className="space-y-2">
                  <Label htmlFor="spontaneous-score">Note</Label>
                  <div className="flex items-baseline gap-2">
                    <Input
                      id="spontaneous-score"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="–"
                      disabled={locked}
                      aria-invalid={score !== "" && parsedScore === null}
                      className="h-14 w-28 text-center text-2xl font-semibold tabular-nums"
                      value={score}
                      onChange={(event) => setScore(event.target.value)}
                    />
                    <span className="text-lg text-muted-foreground">/ 20</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label id="spontaneous-coefficient-label">Coefficient</Label>
                  <div className="flex items-center gap-2" role="group" aria-labelledby="spontaneous-coefficient-label">
                    <Button type="button" variant="outline" className="h-12 w-12 p-0" aria-label="Diminuer le coefficient" disabled={locked || (parsedCoefficient ?? 1) <= 0.5} onClick={() => stepCoefficient(-0.5)}><Minus className="h-4 w-4" /></Button>
                    <Input
                      aria-labelledby="spontaneous-coefficient-label"
                      inputMode="decimal"
                      disabled={locked}
                      aria-invalid={parsedCoefficient === null}
                      className="h-12 w-16 text-center text-lg font-semibold tabular-nums"
                      value={coefficient}
                      onChange={(event) => setCoefficient(event.target.value)}
                    />
                    <Button type="button" variant="outline" className="h-12 w-12 p-0" aria-label="Augmenter le coefficient" disabled={locked} onClick={() => stepCoefficient(0.5)}><Plus className="h-4 w-4" /></Button>
                  </div>
                </div>
              </div>
              {score !== "" && parsedScore === null ? <p className="text-sm text-destructive" role="alert">La note doit être comprise entre 0 et 20.</p> : null}
              <p className="text-xs text-muted-foreground">Elle compte dans la moyenne de la matière comme un devoir de ce coefficient.</p>
            </div>
          ) : (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="space-y-2">
                <Label htmlFor="spontaneous-points">Points</Label>
                <div className="flex items-center gap-3">
                  <Button type="button" variant="outline" className="h-14 w-14 shrink-0 p-0" aria-label="Retirer un point" disabled={locked} onClick={() => stepPoints(-1)}><Minus className="h-5 w-5" /></Button>
                  <Input
                    id="spontaneous-points"
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={locked}
                    aria-invalid={parsedPoints === null}
                    aria-describedby="spontaneous-points-hint"
                    className={cn("h-14 min-w-0 flex-1 text-center text-3xl font-semibold tabular-nums", statusToneText[pointsTone])}
                    value={points}
                    onChange={(event) => setPoints(event.target.value)}
                  />
                  <Button type="button" variant="outline" className="h-14 w-14 shrink-0 p-0" aria-label="Ajouter un point" disabled={locked} onClick={() => stepPoints(1)}><Plus className="h-5 w-5" /></Button>
                </div>
                <div className="grid grid-cols-4 gap-2" aria-label="Raccourcis de points">
                  {QUICK_POINTS.map((value) => (
                    <Button
                      key={value}
                      type="button"
                      variant={parsedPoints === value ? "secondary" : "outline"}
                      aria-pressed={parsedPoints === value}
                      disabled={locked}
                      className={cn("min-h-12 tabular-nums", statusToneText[value > 0 ? "success" : "danger"], parsedPoints === value && "border-primary ring-1 ring-primary")}
                      onClick={() => setPoints(String(value))}
                    >
                      {value > 0 ? `+${value}` : `−${Math.abs(value)}`}
                    </Button>
                  ))}
                </div>
                <p id="spontaneous-points-hint" className="text-xs text-muted-foreground">
                  {parsedPoints === null ? "Entre −20 et +20, différent de 0." : "Ajoutés à la note du devoir ou retirés, sans dépasser 0 ni 20."}
                </p>
              </div>

              <fieldset className="space-y-2" disabled={locked}>
                <legend className="text-sm font-medium">S’applique à</legend>
                <RadioGroup value={target} onValueChange={(value) => setTarget(value as BonusTarget)} className="grid gap-2">
                  <TargetOption
                    value="next"
                    checked={target === "next"}
                    title="Prochain devoir"
                    description={upcoming
                      ? `« ${upcoming.label} » du ${formatDay(upcoming.evaluationDate)}`
                      : "Aucun devoir à venir : il attendra le prochain que vous programmerez."}
                  />
                  <TargetOption
                    value="previous"
                    checked={target === "previous"}
                    disabled={past.length === 0}
                    title="Un devoir passé"
                    description={past.length === 0
                      ? "Aucun devoir passé dans cette période."
                      : `${past.length} devoir${past.length > 1 ? "s" : ""} de cette période`}
                  />
                </RadioGroup>
                {target === "previous" && past.length > 0 ? (
                  <RadioGroup
                    aria-label="Devoir concerné"
                    value={pastEvaluationId}
                    onValueChange={setPastEvaluationId}
                    className="max-h-48 gap-0 divide-y overflow-y-auto rounded-lg border animate-in fade-in duration-150"
                  >
                    {past.map((evaluation) => {
                      const grade = selectedStudent ? evaluation.grades.find((item) => item.studentId === selectedStudent.id) : undefined
                      return (
                        <Label key={evaluation.id} htmlFor={`past-${evaluation.id}`} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 font-normal">
                          <RadioGroupItem id={`past-${evaluation.id}`} value={evaluation.id} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{evaluation.label}</span>
                            <span className="block text-xs text-muted-foreground">{[formatDay(evaluation.evaluationDate), `coef. ${formatScoreFr(evaluation.coefficient)}`].filter(Boolean).join(" · ")}</span>
                          </span>
                          {selectedStudent ? (
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                              {grade ? `${formatScoreFr(grade.score)}/${grade.maxScore}` : "pas encore notée"}
                            </span>
                          ) : null}
                        </Label>
                      )
                    })}
                  </RadioGroup>
                ) : null}
              </fieldset>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <Label htmlFor="spontaneous-comment">Justificatif</Label>
          <div className="flex flex-wrap gap-2">
            {REASON_SUGGESTIONS[mode].map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant={comment === suggestion ? "secondary" : "outline"}
                aria-pressed={comment === suggestion}
                disabled={locked}
                className={cn("min-h-12", comment === suggestion && "border-primary ring-1 ring-primary")}
                onClick={() => setComment(suggestion)}
              >
                {suggestion}
              </Button>
            ))}
          </div>
          <Input
            id="spontaneous-comment"
            className="min-h-12"
            disabled={locked}
            maxLength={2000}
            placeholder="Ou écrivez le motif"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Le parent voit ce justificatif.</p>
        </section>
      </div>

      <div className="space-y-2 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <p className="text-sm" aria-live="polite" data-testid="spontaneous-summary">{summary}</p>
        <Button type="button" className="min-h-12 w-full" disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Enregistrement…</> : actionLabel}
        </Button>
      </div>
    </>
  )
}

function TargetOption({ value, checked, disabled = false, title, description }: {
  value: BonusTarget
  checked: boolean
  disabled?: boolean
  title: string
  description: string
}) {
  const id = `spontaneous-target-${value}`
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors duration-150",
        checked ? "border-primary bg-blue-50 dark:bg-blue-950/40" : "bg-background",
        disabled && "cursor-not-allowed opacity-100 text-muted-foreground",
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-0.5" />
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
    </Label>
  )
}
