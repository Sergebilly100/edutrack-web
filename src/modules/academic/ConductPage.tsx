import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Lock } from "lucide-react"
import { useSearchParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { cn } from "@/lib/utils"
import { ConductDecisionPanel } from "./ConductDecisionWorkspace"
import {
  type ConductDecisionScope,
  type ConductReviewAction,
  type TeacherConductScopeItem,
  fetchTeacherConductScope,
  submitConductInput,
} from "./academic.api"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const CONDUCT_MAX = 20
/** Raccourcis de saisie en masse : ils remplissent le champ, le professeur reste libre d'une autre note. */
const QUICK_NOTES = [14, 15, 16, 17]

type ConductClassChoice = { classId: string; className: string; decides: boolean }

/**
 * Onglet Conduite du professeur (décision de Serge, nov. 2026) : un seul onglet.
 * Selon la classe choisie, il donne son avis (classes enseignées) ou arrête la note finale
 * (classes dont il est le professeur principal décideur).
 */
export default function ConductPage({ openScopes, decisionScopes = [] }: { openScopes: ConductReviewAction[]; decisionScopes?: ConductDecisionScope[] }) {
  const studentLabels = useStudentLabels()
  const [searchParams] = useSearchParams()
  const [classId, setClassId] = useState(searchParams.get("classId") ?? "")
  const [gradingPeriodId, setGradingPeriodId] = useState(searchParams.get("gradingPeriodId") ?? "")
  const decisionClassIds = new Set(decisionScopes.map((scope) => scope.classId))
  const choices: ConductClassChoice[] = [...new Map<string, ConductClassChoice>([
    ...openScopes.filter((scope) => !decisionClassIds.has(scope.classId))
      .map((scope) => [scope.classId, { classId: scope.classId, className: scope.className, decides: false }] as const),
    ...decisionScopes.map((scope) => [scope.classId, { classId: scope.classId, className: scope.className, decides: true }] as const),
  ]).values()]
  const selected = choices.find((choice) => choice.classId === classId) ?? choices[0]
  const periods = selected
    ? (selected.decides ? decisionScopes : openScopes).filter((scope) => scope.classId === selected.classId)
    : []
  const selectedPeriod = periods.find((scope) => scope.gradingPeriodId === gradingPeriodId) ?? periods[0]
  const decisionScope = selected?.decides ? decisionScopes.find((scope) => scope.classId === selected.classId && scope.gradingPeriodId === selectedPeriod?.gradingPeriodId) : undefined
  const reviewScope = selected && !selected.decides ? openScopes.find((scope) => scope.classId === selected.classId && scope.gradingPeriodId === selectedPeriod?.gradingPeriodId) : undefined
  const subtitle = decisionScopes.length > 0 && openScopes.length > 0
    ? "Donnez votre avis dans vos classes et arrêtez la note finale de la classe dont vous êtes professeur principal."
    : decisionScopes.length > 0
      ? "Arrêtez la note de conduite finale de la classe dont vous êtes professeur principal."
      : `Donnez votre avis de conduite pour chaque ${studentLabels.singularLower} de vos classes.`

  return (
    <div className="space-y-3">
      {/* L'aide est déjà proposée par l'en-tête de l'espace d'enseignement. */}
      <p className="text-xs text-muted-foreground">{subtitle}</p>
      {choices.length === 0 ? <EmptyState headingLevel={2} title="Fenêtre de revue terminée" description="Les avis de conduite ne sont plus modifiables pour cette période." /> : null}
      {choices.length > 0 ? (
        <div className="grid grid-cols-2 gap-2" data-tour="conduct-filters">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Classe</Label>
            <Select value={selected?.classId ?? "none"} onValueChange={(value) => { setClassId(value === "none" ? "" : value); setGradingPeriodId("") }}>
              <SelectTrigger className="min-h-10 text-sm font-semibold rounded-button" aria-label="Classe"><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
              <SelectContent>
                {choices.map((choice) => (
                  <SelectItem key={choice.classId} value={choice.classId}>{choice.className}{choice.decides ? " · note finale" : " · avis"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Période</Label>
            <Select value={selectedPeriod?.gradingPeriodId ?? "none"} onValueChange={(value) => setGradingPeriodId(value === "none" ? "" : value)}>
              <SelectTrigger className="min-h-10 text-sm font-semibold rounded-button" aria-label="Période"><SelectValue placeholder="Choisir une période" /></SelectTrigger>
              <SelectContent>
                {periods.map((period) => (
                  <SelectItem key={period.gradingPeriodId} value={period.gradingPeriodId}>{period.gradingPeriodLabel}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
      {decisionScope ? (
        <>
          <p className="rounded-card bg-brand-tint p-3 text-sm text-muted-foreground">
            Vous êtes professeur principal de cette classe : vous arrêtez la note finale à partir des avis de vos collègues.
          </p>
          <ConductDecisionPanel key={`${decisionScope.classId}-${decisionScope.gradingPeriodId}`} scope={decisionScope} />
        </>
      ) : null}
      {reviewScope ? <TeacherConductSection key={`${reviewScope.classId}-${reviewScope.gradingPeriodId}`} scope={reviewScope} /> : null}
    </div>
  )
}

type ConductDraft = { note: string; observation: string }

const parseConductNote = (value: string): number | null => {
  const trimmed = value.trim()
  if (trimmed === "") return null
  const parsed = Number(trimmed.replace(",", "."))
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= CONDUCT_MAX ? parsed : null
}

function TeacherConductSection({ scope }: { scope: ConductReviewAction }) {
  const studentLabels = useStudentLabels()
  const [searchParams] = useSearchParams()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<string, ConductDraft>>({})
  const [bulkNote, setBulkNote] = useState("")
  const [bulkObservation, setBulkObservation] = useState("")
  const [rowFilter, setRowFilter] = useState<"all" | "todo" | "locked">(searchParams.get("filter") === "todo" ? "todo" : "all")
  const selectedClassId = scope.classId
  const selectedPeriodId = scope.gradingPeriodId
  const selectedPeriod = scope
  const scopeQuery = useQuery({
    queryKey: ["conduct-input-scope", selectedClassId, selectedPeriodId],
    queryFn: () => fetchTeacherConductScope(selectedClassId, selectedPeriodId),
  })

  const students = scopeQuery.data?.students ?? []
  const savedDraft = (student: TeacherConductScopeItem): ConductDraft => ({
    note: student.input ? String(student.input.note) : "",
    observation: student.input?.observation ?? "",
  })
  const currentDraft = (student: TeacherConductScopeItem): ConductDraft => drafts[student.studentId] ?? savedDraft(student)
  const isDirty = (student: TeacherConductScopeItem): boolean => {
    const draft = drafts[student.studentId]
    if (!draft) return false
    const saved = savedDraft(student)
    return draft.note.trim() !== saved.note || draft.observation.trim() !== saved.observation
  }
  const updateDraft = (student: TeacherConductScopeItem, patch: Partial<ConductDraft>) =>
    setDrafts((current) => ({ ...current, [student.studentId]: { ...(current[student.studentId] ?? savedDraft(student)), ...patch } }))

  const dirtyStudents = students.filter((student) => !student.isLocked && isDirty(student))
  const pendingEntries = dirtyStudents
    .map((student) => ({ student, note: parseConductNote(currentDraft(student).note) }))
    .filter((entry): entry is { student: TeacherConductScopeItem; note: number } => entry.note !== null)
  const incompleteCount = dirtyStudents.length - pendingEntries.length

  const saveMutation = useMutation({
    // Un avis après l'autre : un échec n'efface pas les avis déjà enregistrés, les autres restent affichés.
    mutationFn: async (entries: Array<{ student: TeacherConductScopeItem; note: number }>) => {
      const saved: string[] = []
      try {
        for (const entry of entries) {
          await submitConductInput({
            student_id: entry.student.studentId,
            grading_period_id: selectedPeriodId,
            note: entry.note,
            observation: currentDraft(entry.student).observation.trim() || undefined,
          })
          saved.push(entry.student.studentId)
        }
      } finally {
        setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !saved.includes(id))))
        setSelectedStudentIds((current) => current.filter((id) => !saved.includes(id)))
      }
      return saved
    },
    onSuccess: async (saved) => {
      await refresh(saved)
      toast({ title: `${saved.length} avis de conduite enregistré${saved.length > 1 ? "s" : ""}`, duration: 3000 })
    },
    onError: async (error) => {
      await refresh([])
      toast({
        title: "Enregistrement interrompu",
        description: `${userMessageOf(error, "")} Les avis non enregistrés restent affichés.`.trim(),
        variant: "destructive",
        duration: 6000,
      })
    },
  })

  async function refresh(savedIds: string[]) {
    await queryClient.invalidateQueries({ queryKey: ["conduct-input-scope", selectedClassId, selectedPeriodId] })
    await queryClient.invalidateQueries({ queryKey: ["conduct", "teacher-actions"] })
    savedIds.forEach((id) => void queryClient.invalidateQueries({ queryKey: ["conduct-overview", id] }))
  }

  const givenCount = students.filter((student) => student.input).length
  const lockedCount = students.filter((student) => student.isLocked).length
  const todoCount = students.filter((student) => !student.isLocked && !student.input).length
  const visibleStudents = students.filter((student) =>
    rowFilter === "todo" ? !student.isLocked && !student.input : rowFilter === "locked" ? student.isLocked : true)
  const availableStudents = (scopeQuery.data?.students ?? []).filter((student) => !student.isLocked)
  // « Tout sélectionner » vise d'abord les élèves sans avis : les avis déjà donnés ne sont pas écrasés par mégarde.
  const studentsWithoutInput = availableStudents.filter((student) => !student.input)
  const bulkTargets = studentsWithoutInput.length > 0 ? studentsWithoutInput : availableStudents
  const overwrittenCount = availableStudents.filter((student) => student.input && selectedStudentIds.includes(student.studentId)).length
  const bulkNoteValue = parseConductNote(bulkNote)
  // « Appliquer » remplit les lignes cochées ; rien n'est enregistré avant le bouton « Enregistrer ».
  const applyBulk = () => {
    if (bulkNoteValue === null) return
    setDrafts((current) => {
      const next = { ...current }
      for (const student of students) {
        if (!selectedStudentIds.includes(student.studentId) || student.isLocked) continue
        next[student.studentId] = {
          note: String(bulkNoteValue),
          observation: bulkObservation.trim() || (current[student.studentId] ?? savedDraft(student)).observation,
        }
      }
      return next
    })
    setSelectedStudentIds([])
    setBulkNote("")
    setBulkObservation("")
  }
  return (
      <div className="space-y-4 ">
        <section aria-label="Avancement des avis" className="space-y-2 rounded-card bg-card p-4 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Avis donnés</p>
            <p className="text-sm font-semibold tabular-nums">{givenCount} / {students.length}</p>
          </div>
          <Progress value={students.length > 0 ? Math.round((givenCount / students.length) * 100) : 0} aria-label="Avis donnés" className="h-1.5" />
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="info" icon={null}>Revue ouverte</StatusBadge>
            {selectedPeriod.pendingCount === 0
              ? <StatusBadge tone="success">Aucun avis restant à renseigner</StatusBadge>
              : <StatusBadge tone="warning">{selectedPeriod.pendingCount} avis à donner</StatusBadge>}
            {lockedCount > 0 ? <span className="text-xs text-muted-foreground">{lockedCount} note{lockedCount > 1 ? "s" : ""} finale{lockedCount > 1 ? "s" : ""} déjà arrêtée{lockedCount > 1 ? "s" : ""}</span> : null}
          </div>
        </section>
        {selectedClassId && selectedPeriodId ? scopeQuery.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement des {studentLabels.pluralLower}…</p>
        ) : scopeQuery.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive"><span>Impossible de charger les {studentLabels.pluralLower} de cette classe.</span><Button type="button" variant="outline" className="min-h-12" onClick={() => void scopeQuery.refetch()}>Réessayer</Button></div>
        ) : scopeQuery.data?.isAvailable === false ? (
          <EmptyState headingLevel={2}
            title="Revue de conduite indisponible"
            description="Les avis sont accessibles dès l’ouverture de la revue de conduite."
          />
        ) : (
          <div className="space-y-3">
            {availableStudents.length > 0 ? (
              <div className="space-y-2 rounded-card bg-card p-4 shadow-soft" data-tour="conduct-bulk">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Checkbox
                      aria-label={studentsWithoutInput.length > 0 ? `Sélectionner les ${studentLabels.pluralLower} sans avis` : `Sélectionner tous les ${studentLabels.pluralLower}`}
                      checked={bulkTargets.every((student) => selectedStudentIds.includes(student.studentId))}
                      onCheckedChange={(checked) => setSelectedStudentIds(checked === true
                        ? bulkTargets.map((student) => student.studentId)
                        : [])}
                    />
                    <p className="text-sm font-semibold">Même note pour plusieurs {studentLabels.pluralLower}</p>
                    <StatusBadge tone={selectedStudentIds.length > 0 ? "info" : "neutral"} icon={null}>{selectedStudentIds.length} sélectionné{selectedStudentIds.length > 1 ? "s" : ""}</StatusBadge>
                  </div>
                  {selectedStudentIds.length === 0 ? <p className="text-xs text-muted-foreground">{studentsWithoutInput.length > 0
                    ? `Cochez la case pour sélectionner les ${studentsWithoutInput.length} ${studentLabels.singularLower}(s) sans avis.`
                    : `Tous les ${studentLabels.pluralLower} ont un avis : cochez la case pour les corriger tous.`}</p> : null}
                  {overwrittenCount > 0 ? <p className="text-sm font-medium text-amber-900">{overwrittenCount} avis déjà donné{overwrittenCount > 1 ? "s seront remplacés" : " sera remplacé"}.</p> : null}
                  {selectedStudentIds.length > 0 ? <p className="text-xs text-muted-foreground">Les notes sont reportées dans les lignes; enregistrez ensuite avec le bouton du bas.</p> : null}
                </div>
                {selectedStudentIds.length > 0 ? (
                  <div role="group" aria-label="Notes rapides" className="-mx-1 -my-1.5 flex gap-2 overflow-x-auto px-1 py-1.5">
                    {QUICK_NOTES.map((value) => (
                      <Button key={value} type="button" variant="outline" aria-pressed={bulkNoteValue === value}
                        className={cn("min-h-11 min-w-12 shrink-0 rounded-full bg-card px-4 text-sm font-bold shadow-none hover:translate-y-0", bulkNoteValue === value && "border-ink bg-ink text-ink-foreground hover:bg-ink hover:text-ink-foreground")}
                        onClick={() => setBulkNote(String(value))}>{value}</Button>
                    ))}
                  </div>
                ) : null}
                {selectedStudentIds.length > 0 ? (
                  <div className="grid grid-cols-[5.5rem_1fr] gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-end">
                    <div className="space-y-1"><Label htmlFor="bulk-conduct-note">Note / 20</Label><Input id="bulk-conduct-note" type="number" inputMode="decimal" min={0} max={20} step={0.5} className="min-h-10" value={bulkNote} onChange={(event) => setBulkNote(event.target.value)} /></div>
                    <div className="space-y-1"><Label htmlFor="bulk-conduct-observation">Observation commune</Label><Input id="bulk-conduct-observation" placeholder="Optionnel" className="min-h-10" value={bulkObservation} onChange={(event) => setBulkObservation(event.target.value)} /></div>
                    <Button type="button" variant="outline" className="col-span-2 min-h-12 sm:col-span-1" disabled={bulkNoteValue === null} onClick={applyBulk}>Appliquer à la sélection</Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {students.length > 0 ? (
              <div role="group" aria-label={`Filtrer les ${studentLabels.pluralLower}`} className="grid grid-cols-3 gap-2">
                {([["all", `Tous · ${students.length}`], ["todo", `À renseigner · ${todoCount}`], ["locked", `Arrêtées · ${lockedCount}`]] as const).map(([id, label]) => (
                  <Button key={id} type="button" variant="outline" aria-pressed={rowFilter === id}
                    className={cn("h-10 min-h-10 min-w-0 shrink rounded-full bg-card px-2 text-[13px] font-bold shadow-none hover:translate-y-0 min-[400px]:text-sm", rowFilter === id && "border-ink bg-ink text-ink-foreground hover:bg-ink hover:text-ink-foreground")}
                    onClick={() => setRowFilter(id)}>{label}</Button>
                ))}
              </div>
            ) : null}
            {visibleStudents.map((student) => {
              const draft = currentDraft(student)
              return <ConductInputRow
                key={student.studentId}
                fullName={student.fullName}
                matricule={student.matricule}
                existingInput={student.input}
                readOnly={student.isLocked}
                note={draft.note}
                observation={draft.observation}
                dirty={isDirty(student)}
                invalid={draft.note.trim() !== "" && parseConductNote(draft.note) === null}
                onChange={(patch) => updateDraft(student, patch)}
                selected={selectedStudentIds.includes(student.studentId)}
                onSelectedChange={(selected) => setSelectedStudentIds((current) => selected
                  ? [...current, student.studentId]
                  : current.filter((id) => id !== student.studentId))}
              />
            })}
            {students.length === 0 ? (
              <EmptyState headingLevel={2} title={`Aucun ${studentLabels.singularLower} confirmé`} description="Aucune inscription confirmée dans cette classe pour l’année scolaire de la saisie." />
            ) : null}
          </div>
        ) : null}
        {students.length > 0 && !scopeQuery.isLoading ? (
          <div className="sticky -bottom-3 z-10 -mx-3 flex flex-wrap items-center gap-2 border-t bg-background/95 px-3 py-3 backdrop-blur sm:-bottom-6 sm:-mx-6 sm:px-6">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-live="polite">
              {pendingEntries.length > 0 ? <StatusBadge tone="info">{pendingEntries.length} non enregistré{pendingEntries.length > 1 ? "s" : ""}</StatusBadge> : null}
              {incompleteCount > 0 ? <StatusBadge tone="warning">{incompleteCount} sans note valide</StatusBadge> : null}
            </div>
            <Button type="button" className="min-h-12 w-full sm:w-auto" disabled={pendingEntries.length === 0 || saveMutation.isPending} onClick={() => saveMutation.mutate(pendingEntries)}>
              {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {saveMutation.isPending ? "Enregistrement…" : pendingEntries.length > 0 ? `Enregistrer ${pendingEntries.length} avis` : "Aucun avis à enregistrer"}
            </Button>
          </div>
        ) : null}
      </div>
  )
}

function ConductInputRow({
  fullName,
  matricule,
  existingInput,
  readOnly,
  note,
  observation,
  dirty,
  invalid,
  onChange,
  selected,
  onSelectedChange,
}: {
  fullName: string
  matricule?: string | null
  existingInput: { note: number; observation: string | null; createdAt: string } | null
  readOnly: boolean
  note: string
  observation: string
  dirty: boolean
  invalid: boolean
  onChange: (patch: Partial<ConductDraft>) => void
  selected: boolean
  onSelectedChange: (selected: boolean) => void
}) {
  return (
    <div className={cn(
      "space-y-2 rounded-card bg-card p-3 shadow-soft transition-colors duration-150",
    )}>
      <div className="flex min-h-10 items-center gap-2">
        <Checkbox aria-label={`Sélectionner ${fullName}`} checked={selected} disabled={readOnly} onCheckedChange={(checked) => onSelectedChange(checked === true)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-item font-bold">{fullName}</p>
          {matricule ? <p className="text-xs text-muted-foreground">Matricule {matricule}</p> : null}
        </div>
        {readOnly ? <StatusBadge tone="neutral" icon={Lock}>Note finale arrêtée</StatusBadge>
          : dirty ? <StatusBadge tone="info">Non enregistré</StatusBadge>
            : existingInput ? <StatusBadge tone="success">Avis donné · {existingInput.note}/{CONDUCT_MAX}</StatusBadge>
              : <StatusBadge tone="warning">Avis à donner</StatusBadge>}
      </div>
      {/* Note et observation sur la même ligne : un élève tient en deux lignes sur mobile. */}
      <div className="grid grid-cols-[5rem_1fr] gap-2">
        <Input
          aria-label={`Note de conduite de ${fullName} sur ${CONDUCT_MAX}`}
          aria-invalid={invalid}
          className="min-h-10 bg-background"
          type="number"
          inputMode="decimal"
          min={0}
          max={CONDUCT_MAX}
          step={0.5}
          placeholder={`/${CONDUCT_MAX}`}
          value={note}
          disabled={readOnly}
          onChange={(event) => onChange({ note: event.target.value })}
        />
        <Input
          aria-label={`Observation pour ${fullName}`}
          className="min-h-10 bg-background"
          placeholder="Observation (optionnel)"
          value={observation}
          disabled={readOnly}
          onChange={(event) => onChange({ observation: event.target.value })}
        />
      </div>
      {invalid ? <p className="text-xs text-destructive">Note entre 0 et {CONDUCT_MAX}.</p> : null}
    </div>
  )
}
