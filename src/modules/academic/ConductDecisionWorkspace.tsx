import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useSearchParams } from "react-router-dom"
import { ChevronRight, Loader2, Lock } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { useAuthStore } from "@/shared/store/auth.store"
import { decideConductGrade, fetchConductDecisionStudents, fetchConductOverview, fetchConductDecisionWorkspace, type ConductDecisionScope } from "./academic.api"

import { PageHeader } from "@/shared/components/PageHeader"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { describePointsAdjustment, formatScoreFr } from "@/shared/lib/grade-points"
import { statusToneText } from "@/shared/utils/status-tone"
import { cn } from "@/lib/utils"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const formatNote = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

export default function ConductDecisionWorkspace() {
  const role = useAuthStore((state) => state.user?.role)
  const [params, setParams] = useSearchParams()
  const yearId = params.get("schoolYearId") ?? ""
  const levelId = params.get("levelId") ?? ""
  const classId = params.get("classId") ?? ""
  const periodId = params.get("gradingPeriodId") ?? ""
  const workspaceQuery = useQuery({
    queryKey: ["conduct", "decision-workspace"], queryFn: fetchConductDecisionWorkspace,
    refetchOnMount: "always", refetchOnWindowFocus: "always", refetchInterval: 30_000,
  })
  const scopes = workspaceQuery.data?.decisionScopes ?? []
  const years = Array.from(new Map(scopes.map((item) => [item.schoolYearId, item.schoolYearLabel])).entries())
  const levels = Array.from(new Map(scopes.filter((item) => !yearId || item.schoolYearId === yearId).map((item) => [item.levelId, item.levelName])).entries())
  const classes = Array.from(new Map(scopes.filter((item) => (!yearId || item.schoolYearId === yearId) && (!levelId || item.levelId === levelId)).map((item) => [item.classId, item.className])).entries())
  const periods = scopes.filter((item) => item.classId === classId)
  const currentScope = scopes.find((item) => item.classId === classId && item.gradingPeriodId === periodId)
  const setFilter = (key: string, value: string) => {
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.set(key, value)
      if (key === "schoolYearId") { next.delete("levelId"); next.delete("classId"); next.delete("gradingPeriodId") }
      if (key === "levelId") { next.delete("classId"); next.delete("gradingPeriodId") }
      if (key === "classId") next.delete("gradingPeriodId")
      return next
    })
  }
  return <div className="min-w-0 space-y-4">
    <PageHeader title="Conduite" subtitle="Décisions des classes qui vous sont confiées." />
    <MenuActionBanner />
    {workspaceQuery.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement des classes…</p> : null}
    {workspaceQuery.isError ? <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-2"><span>Impossible de charger les décisions de conduite. Vérifiez la connexion ou les migrations de l’école.</span><Button type="button" variant="outline" className="min-h-12" onClick={() => void workspaceQuery.refetch()}>Réessayer</Button></AlertDescription></Alert> : null}
    {workspaceQuery.isSuccess && scopes.length === 0 ? <div className="space-y-3"><EmptyState headingLevel={2} title="Aucune décision autorisée" description="Vérifiez le mode de décision de l’année dans Paramètres → Personnel. L’entrée Conduite apparaît pendant la revue lorsqu’une classe vous est autorisée." />{role === "director" ? <Button asChild variant="outline" className="min-h-12"><Link to="/settings?tab=personnel">Ouvrir les paramètres de conduite</Link></Button> : null}</div> : null}
    {scopes.length > 0 ? <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2"><Label htmlFor="conduct-year">Année</Label><Select value={yearId} onValueChange={(value) => setFilter("schoolYearId", value)}><SelectTrigger id="conduct-year" className="min-h-12"><SelectValue placeholder="Toutes les années" /></SelectTrigger><SelectContent>{years.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="conduct-level">Niveau</Label><Select value={levelId} onValueChange={(value) => setFilter("levelId", value)}><SelectTrigger id="conduct-level" className="min-h-12"><SelectValue placeholder="Tous les niveaux" /></SelectTrigger><SelectContent>{levels.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="conduct-class">Classe</Label><Select value={classId} onValueChange={(value) => setFilter("classId", value)}><SelectTrigger id="conduct-class" className="min-h-12"><SelectValue placeholder="Choisir une classe" /></SelectTrigger><SelectContent>{classes.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="conduct-period">Période</Label><Select value={periodId} onValueChange={(value) => setFilter("gradingPeriodId", value)}><SelectTrigger id="conduct-period" className="min-h-12"><SelectValue placeholder="Choisir une période" /></SelectTrigger><SelectContent>{periods.map((item) => <SelectItem key={item.gradingPeriodId} value={item.gradingPeriodId}>{item.gradingPeriodLabel}</SelectItem>)}</SelectContent></Select></div>
      </div>
      {!currentScope ? <EmptyState headingLevel={2} title="Choisissez une classe et une période" description="L’avancement des décisions apparaîtra ici." /> : <>
        <ConductDecisionPanel key={`${currentScope.classId}-${currentScope.gradingPeriodId}`} scope={currentScope} refreshing={workspaceQuery.isFetching || !workspaceQuery.isSuccess} />
      </>}
    </> : null}
  </div>
}

/** Liste des élèves, dossier d'avis et décision finale d'une classe/période (direction, éducateur, prof principal). */
export function ConductDecisionPanel({ scope, refreshing = false }: { scope: ConductDecisionScope; refreshing?: boolean }) {
  const studentLabels = useStudentLabels()
  const classId = scope.classId
  const periodId = scope.gradingPeriodId
  const isDesktop = useMediaQuery("(min-width: 768px)")
  const [prefilledFor, setPrefilledFor] = useState("")
  const [studentId, setStudentId] = useState("")
  const [note, setNote] = useState("")
  const [justSaved, setJustSaved] = useState(false)
  const [confirmLock, setConfirmLock] = useState(false)
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const rosterQuery = useQuery({
    queryKey: ["conduct", "decision-students", classId, periodId],
    queryFn: () => fetchConductDecisionStudents(classId, periodId),
  })
  const overviewQuery = useQuery({
    queryKey: ["conduct-overview", studentId, periodId],
    queryFn: () => fetchConductOverview(studentId, periodId),
    enabled: Boolean(studentId),
  })
  const saveMutation = useMutation({
    mutationFn: () => decideConductGrade({ student_id: studentId, grading_period_id: periodId, note: Number(note.replace(",", ".")) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conduct-overview", studentId, periodId] }),
        queryClient.invalidateQueries({ queryKey: ["conduct", "decision-workspace"] }),
        queryClient.invalidateQueries({ queryKey: ["conduct", "teacher-actions"] }),
        queryClient.invalidateQueries({ queryKey: ["conduct", "decision-students", classId, periodId] }),
      ])
      setNote("")
      setConfirmLock(false)
      setJustSaved(true)
      toast({ title: "Note de conduite arrêtée" })
    },
    onError: (error) => toast({ title: "Décision impossible", description: userMessageOf(error), variant: "destructive" }),
  })
  const parsedNote = Number(note.replace(",", "."))
  const canSave = Boolean(!refreshing && scope.reviewOpen && !scope.isClosed && studentId && note !== "" && Number.isFinite(parsedNote) && parsedNote >= 0 && parsedNote <= 20)
  const overview = overviewQuery.data
  // Une note déjà arrêtée est reprise dans le champ : le décideur la corrige au lieu de la ressaisir.
  if (overview && overview.student.id === studentId && prefilledFor !== studentId) {
    setPrefilledFor(studentId)
    if (overview.finalGrade) setNote(String(overview.finalGrade.note))
  }
  // Raccourci : moyenne des avis reçus, arrondie au demi-point comme la saisie.
  const submittedNotes = (overview?.teacherInputs ?? []).filter((input) => input.isSubmitted && typeof input.note === "number").map((input) => input.note as number)
  const inputsAverage = submittedNotes.length ? Math.round((submittedNotes.reduce((sum, value) => sum + value, 0) / submittedNotes.length) * 2) / 2 : null
  // Arrêter la note verrouille les avis : les professeurs qui n'ont pas répondu ne pourront plus le faire.
  const missingInputs = overview && !overview.finalGrade ? overview.inputSummary.expectedCount - overview.inputSummary.submittedCount : 0
  const requestSave = () => { if (missingInputs > 0) setConfirmLock(true); else saveMutation.mutate() }
  const roster = rosterQuery.data?.students ?? []
  const currentIndex = roster.findIndex((student) => student.id === studentId)
  const nextPendingStudent = [...roster.slice(currentIndex + 1), ...roster.slice(0, Math.max(0, currentIndex))]
    .find((student) => typeof student.finalNote !== "number" && student.id !== studentId)


  const dossier = <>
        {!studentId ? (
          <p className="text-sm text-muted-foreground">Choisissez un {studentLabels.singularLower} pour consulter les avis et arrêter sa note.</p>
        ) : overviewQuery.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement du dossier…</p>
        ) : overviewQuery.isError ? (
          <Alert variant="destructive"><AlertDescription>Impossible de charger ce dossier.</AlertDescription></Alert>
        ) : overview ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{overview.student.fullName}</h2>
              {overview.finalGrade ? <StatusBadge tone="success">{overview.finalGrade.note}/20 arrêtée</StatusBadge> : <StatusBadge tone="warning">À décider</StatusBadge>}
            </div>
            <p className="text-sm text-muted-foreground">{overview.inputSummary.submittedCount}/{overview.inputSummary.expectedCount} avis de professeurs reçus</p>
            {overview.teacherInputs.length ? (
              <ul className="divide-y rounded-lg border">
                {overview.teacherInputs.map((input) => (
                  <li key={input.teacherId} className="p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <strong className="block truncate">{input.teacherName}</strong>
                        {/* La matière dit qui connaît l'élève et sur quoi : plus utile que le matricule du professeur. */}
                        <span className="block truncate text-xs text-muted-foreground">{input.subjectLabel ?? "Matière non précisée"}</span>
                      </div>
                      {input.isSubmitted
                        ? <StatusBadge tone="success">{input.note}/20</StatusBadge>
                        : <StatusBadge tone="warning">Avis manquant</StatusBadge>}
                    </div>
                    {input.observation ? <p className="mt-1 text-muted-foreground">{input.observation}</p> : null}
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="Aucun avis reçu" description="Vous pouvez arrêter la note finale." />}
            {overview.spontaneousEvaluations.length ? (
              <div className="space-y-1">
                <p className="text-sm font-medium">Notes spontanées de la période</p>
                <ul className="space-y-1 text-sm">
                  {overview.spontaneousEvaluations.map((item) => {
                    const points = item.kind === "bonus" ? describePointsAdjustment(item.score) : null
                    return (
                      <li key={item.id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className={cn("font-semibold tabular-nums", points ? statusToneText[points.tone] : "text-foreground")}>
                          {points ? points.text : `${formatScoreFr(item.score)}/${item.maxScore ?? 20}`}
                        </span>
                        <span className="text-muted-foreground">{item.label}</span>
                        {item.comment ? <span className="w-full break-words">{item.comment}</span> : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="conduct-final-note" className="text-sm font-semibold">Note finale / 20</Label>
                {inputsAverage !== null && !scope.isClosed && scope.reviewOpen ? (
                  <Button type="button" variant="outline" className="min-h-12 rounded-full px-4 text-sm" onClick={() => { setNote(String(inputsAverage)); setJustSaved(false) }}>
                    Reprendre la moyenne des avis ({formatNote(inputsAverage)}/20)
                  </Button>
                ) : null}
              </div>
              <Input id="conduct-final-note" type="number" inputMode="decimal" min={0} max={20} step={0.5} placeholder="/20" className="h-14 text-center text-2xl font-semibold" value={note} onChange={(event) => { setNote(event.target.value); setJustSaved(false) }} disabled={scope.isClosed || !scope.reviewOpen} />
              <AlertDialog open={confirmLock} onOpenChange={setConfirmLock}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Arrêter la note sans tous les avis ?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {missingInputs} professeur{missingInputs > 1 ? "s n’ont" : " n’a"} pas encore donné d’avis pour {overview.student.fullName}.
                      Une fois la note arrêtée, {missingInputs > 1 ? "ils ne pourront" : "il ne pourra"} plus en donner.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="min-h-12">Attendre les avis</AlertDialogCancel>
                    <Button type="button" className="min-h-12" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                      {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Arrêter la note
                    </Button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </>
        ) : null}
  </>
  // Actions du dossier : élève suivant à gauche, décision à droite, toujours au même endroit.
  const followingStudent = nextPendingStudent ?? roster[currentIndex + 1]
  const actions = overview && studentId ? (
    <div className="grid grid-cols-2 gap-3">
      {followingStudent ? (
        <Button type="button" variant="outline" className="min-h-12 gap-1 text-sm font-semibold" aria-label={`${studentLabels.singular} suivant${nextPendingStudent ? " à décider" : ""} : ${followingStudent.fullName}`}
          onClick={() => { setStudentId(followingStudent.id); setNote(""); setJustSaved(false) }}>
          {studentLabels.singular} suivant<ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      ) : (
        <Button type="button" variant="outline" className="min-h-12 text-sm font-semibold" onClick={() => setStudentId("")}>Fermer</Button>
      )}
      <Button type="button" className="min-h-12 text-sm font-semibold" onClick={requestSave} disabled={!canSave || saveMutation.isPending}>
        {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{overview.finalGrade ? "Corriger la note" : "Arrêter la note"}
      </Button>
    </div>
  ) : null
  return <div className="min-w-0 space-y-4">
  <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3"><strong>{scope.className}</strong><StatusBadge tone="neutral" icon={null}>{scope.gradingPeriodLabel}</StatusBadge>{scope.isClosed ? <StatusBadge tone="neutral" icon={Lock}>Revue clôturée, lecture seule</StatusBadge> : !scope.reviewOpen ? <StatusBadge tone="neutral">Revue à venir</StatusBadge> : scope.pendingCount === 0 ? <StatusBadge tone="success">Toutes les notes sont arrêtées</StatusBadge> : <StatusBadge tone="warning">{scope.pendingCount} note{scope.pendingCount > 1 ? "s" : ""} à arrêter</StatusBadge>}</div>
  {rosterQuery.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement des {studentLabels.pluralLower}…</p> : null}
  {rosterQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger les {studentLabels.pluralLower} confirmés.</AlertDescription></Alert> : null}
  {rosterQuery.isSuccess && rosterQuery.data.students.length === 0 ? <EmptyState headingLevel={2} title={`Aucun ${studentLabels.singularLower} confirmé`} description="Aucune décision à prendre pour cette classe." /> : null}
  {rosterQuery.data?.students.length ? (
    <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      {/* Retour Serge (14/11) : la liste dit qui est déjà décidé, sans ouvrir chaque dossier. */}
      <div className="max-h-[28rem] overflow-y-auto rounded-lg border bg-card" aria-label={`${studentLabels.plural} de la classe`}>
        {rosterQuery.data.students.map((student) => {
          const statusId = `conduct-student-status-${student.id}`
          const decided = typeof student.finalNote === "number"
          return (
            <Button
              key={student.id}
              type="button"
              variant={studentId === student.id ? "secondary" : "ghost"}
              aria-label={student.fullName}
              aria-describedby={statusId}
              aria-current={studentId === student.id ? "true" : undefined}
              className="min-h-12 w-full justify-between gap-3 rounded-none border-b text-left last:border-b-0"
              onClick={() => { setStudentId(student.id); setNote(""); setJustSaved(false) }}
            >
              <span className="min-w-0 truncate">{student.fullName}{student.matricule ? <span className="block text-xs font-normal text-muted-foreground">{student.matricule}</span> : null}</span>
              <span id={statusId} className="shrink-0">
                {decided ? <StatusBadge tone="success">{formatNote(student.finalNote as number)}/20</StatusBadge> : <StatusBadge tone="warning">À décider</StatusBadge>}
              </span>
            </Button>
          )
        })}
      </div>
      {isDesktop ? <section aria-label="Dossier de conduite" className="min-w-0 space-y-4 rounded-lg border bg-card p-4">{dossier}{actions}</section> : null}
    </div>
  ) : null}
  {/* Sur mobile, le dossier s'ouvre par-dessus la liste : plus besoin de faire défiler. */}
  {!isDesktop ? (
    <Sheet open={Boolean(studentId)} onOpenChange={(open) => { if (!open) setStudentId("") }}>
      <SheetContent side="bottom" className="flex max-h-[92dvh] flex-col gap-0 rounded-t-2xl p-0">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <SheetHeader className="text-left">
            <SheetTitle>Dossier de conduite</SheetTitle>
            <SheetDescription>Avis des professeurs et note finale.</SheetDescription>
          </SheetHeader>
          {dossier}
        </div>
        {actions ? <div className="border-t bg-background p-4">{actions}</div> : null}
      </SheetContent>
    </Sheet>
  ) : null}
  </div>
}
