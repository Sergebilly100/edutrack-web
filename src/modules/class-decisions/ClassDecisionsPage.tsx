import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import axios from "axios"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import {
  listFilteredClassDecisions,
  previewBulkClassDecisions,
  validateBulkClassDecisions,
  validateClassDecision,
  type BulkClassDecisionsPayload,
  type BulkClassDecisionsPreview,
  type ClassDecision,
  type ClassDecisionValue,
  type LevelOption,
} from "@/modules/class-decisions/class-decisions.api"
import { DataTable, EmptyState, PageLayout, QueryErrorState, Spinner } from "@/shared/components"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { endOfYearTourSteps } from "@/shared/lib/tour-steps"
import { StudentsIcon } from "@/shared/components/icons"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { cn } from "@/lib/utils"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const DECISIONS_KEY = ["class-decisions", "list"] as const
const NONE_LEVEL = "none"
const ALL_FILTER = "all"
const decisionLabels: Record<ClassDecisionValue, string> = {
  promoted: "Admis(e)",
  repeat: "Redouble",
  expelled: "Exclu(e)",
}
const formatGeneralAverage = (average: number | null | undefined): string =>
  typeof average === "number" ? `${average.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}/20` : "Non calculée"

type Draft = { finalDecision: ClassDecisionValue | ""; nextLevelId: string | null }
type BulkRuleDraft = { finalDecision: ClassDecisionValue; nextLevelId: string | null }
type BulkDecisionDraft = { threshold: string; atOrAbove: BulkRuleDraft; below: BulkRuleDraft }

const defaultBulkDecisionDraft: BulkDecisionDraft = {
  threshold: "10",
  atOrAbove: { finalDecision: "promoted", nextLevelId: null },
  below: { finalDecision: "repeat", nextLevelId: null },
}

function DecisionControls({
  decision,
  levels,
  draft,
  canValidate,
  isPending,
  onChange,
  onSave,
}: {
  decision: ClassDecision
  levels: LevelOption[]
  draft: Draft
  canValidate: boolean
  isPending: boolean
  onChange: (draft: Draft) => void
  onSave: () => void
}) {
  if (!canValidate) {
    return decision.finalDecision ? (
      <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
        {decisionLabels[decision.finalDecision]}
      </Badge>
    ) : <span className="text-sm text-muted-foreground">À valider</span>
  }

  // Aucune décision sans moyenne générale annuelle : c'est elle qui fonde le passage.
  if (decision.annualAverage === null || decision.annualAverage === undefined) {
    return decision.finalDecision
      ? <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">{decisionLabels[decision.finalDecision]}</Badge>
      : <span className="text-sm text-warning-strong">Moyenne annuelle indisponible</span>
  }

  const studentName = formatPersonName({ lastName: decision.studentLastName, firstName: decision.studentFirstName })
  // Retour Serge (14/11) : le niveau suivant suit la décision (exclusion : aucun ; redoublement :
  // niveau actuel ; admission : niveau déjà choisi, sinon à choisir), comme la décision automatique.
  const chooseDecision = (value: ClassDecisionValue) => onChange({
    finalDecision: value,
    nextLevelId: value === "expelled"
      ? null
      : value === "repeat"
        ? decision.currentLevelId
        : draft.nextLevelId === decision.currentLevelId ? null : draft.nextLevelId,
  })

  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(150px,1fr)_minmax(150px,1fr)_auto]">
      <Select value={draft.finalDecision} onValueChange={chooseDecision}>
        <SelectTrigger className="min-h-12" aria-label={`Décision finale de ${studentName}`}><SelectValue placeholder="Décision finale" /></SelectTrigger>
        <SelectContent>
          {Object.entries(decisionLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={draft.nextLevelId ?? NONE_LEVEL} disabled={draft.finalDecision === "expelled"} onValueChange={(value) => onChange({ ...draft, nextLevelId: value === NONE_LEVEL ? null : value })}>
        <SelectTrigger className="min-h-12" aria-label={`Niveau suivant de ${studentName}`}><SelectValue placeholder="Niveau suivant" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE_LEVEL}>Aucun niveau suivant</SelectItem>
          {levels.map((level) => <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="button" className="min-h-12" disabled={!draft.finalDecision || isPending} onClick={onSave}>
        {isPending ? <Spinner size="sm" className="mr-2" /> : null}
        {isPending ? "Validation…" : decision.finalDecision ? "Mettre à jour" : "Valider"}
      </Button>
    </div>
  )
}

function DecisionStatus({ decision }: { decision: ClassDecision }) {
  // Audit F2-U3-07 : la moyenne annuelle a changé depuis la décision (réclamation) ; la décision n'est pas modifiée d'office.
  if (decision.finalDecision && decision.decisionNeedsReview) {
    return (
      <Badge variant="outline" className="shrink-0 border-amber-200 bg-amber-50 text-amber-800"
        title={decision.annualAverageAtDecision != null ? `Décision prise sur une moyenne de ${formatGeneralAverage(decision.annualAverageAtDecision)}` : undefined}>
        À revoir · moyenne modifiée
      </Badge>
    )
  }
  return decision.finalDecision ? (
    <Badge variant="outline" className="shrink-0 border-green-200 bg-green-50 text-green-700">
      Validée · {decisionLabels[decision.finalDecision]}
    </Badge>
  ) : (
    <Badge variant="outline" className="shrink-0 border-amber-200 bg-amber-50 text-amber-800">À valider</Badge>
  )
}

function BulkRuleControls({
  label,
  rule,
  levels,
  onChange,
}: {
  label: string
  rule: BulkRuleDraft
  levels: LevelOption[]
  onChange: (rule: BulkRuleDraft) => void
}) {
  const idPrefix = label.includes("inférieure") ? "below" : "at-or-above"
  const requiresNextLevel = rule.finalDecision !== "expelled"

  return (
    <div className="space-y-3 rounded-md border bg-muted/20 p-3">
      <p className="text-sm font-medium text-foreground">{label}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor={`${idPrefix}-decision`}>Décision</label>
          <Select value={rule.finalDecision} onValueChange={(value: ClassDecisionValue) => onChange({
            finalDecision: value,
            nextLevelId: value === "expelled" ? null : rule.nextLevelId,
          })}>
            <SelectTrigger id={`${idPrefix}-decision`} className="min-h-10"><SelectValue aria-label={`Décision : ${label}`} /></SelectTrigger>
            <SelectContent>
              {Object.entries(decisionLabels).map(([value, decisionLabel]) => <SelectItem key={value} value={value}>{decisionLabel}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor={`${idPrefix}-next-level`}>Niveau de destination</label>
          <Select value={rule.nextLevelId ?? NONE_LEVEL} onValueChange={(value) => onChange({ ...rule, nextLevelId: value === NONE_LEVEL ? null : value })} disabled={!requiresNextLevel}>
            <SelectTrigger id={`${idPrefix}-next-level`} className="min-h-10"><SelectValue placeholder="Niveau de destination" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE_LEVEL}>Aucun niveau suivant</SelectItem>
              {levels.map((level) => <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}

export default function ClassDecisionsPage() {
  const studentLabels = useStudentLabels()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const tour = useTourGuide("end-of-year", true)
  const canValidate = hasPermission("class_decisions.validate")
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [levelFilter, setLevelFilter] = useState(ALL_FILTER)
  const [classFilter, setClassFilter] = useState(ALL_FILTER)
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "validated">("all")
  const [bulkDraft, setBulkDraft] = useState<BulkDecisionDraft>(defaultBulkDecisionDraft)
  const [bulkPreview, setBulkPreview] = useState<BulkClassDecisionsPreview | null>(null)
  const [isConfigDialogOpen, setConfigDialogOpen] = useState(false)
  const [isPreviewDialogOpen, setPreviewDialogOpen] = useState(false)
  const filters = { levelId: levelFilter === ALL_FILTER ? undefined : levelFilter, classId: classFilter === ALL_FILTER ? undefined : classFilter }
  const query = useQuery({
    queryKey: [...DECISIONS_KEY, filters],
    queryFn: () => listFilteredClassDecisions(filters),
    // Changement de niveau ou de classe : on garde la liste précédente (atténuée) au lieu d'un tableau vide.
    placeholderData: keepPreviousData,
  })
  const isScopeSwitching = query.isPlaceholderData
  const mutation = useMutation({
    mutationFn: ({ studentId, draft }: { studentId: string; draft: Draft }) => {
      if (!draft.finalDecision) throw new Error("Décision requise")
      return validateClassDecision(studentId, {
        finalDecision: draft.finalDecision,
        nextLevelId: draft.nextLevelId,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: DECISIONS_KEY })
      toast({ title: "Décision de fin d’année validée" })
    },
    onError: (error) => toast({
      title: "Validation impossible",
      description: userMessageOf(error, "Réessayez après avoir vérifié la décision."),
      variant: "destructive",
    }),
  })
  const bulkPayload = (): BulkClassDecisionsPayload => ({
    levelId: levelFilter === ALL_FILTER ? undefined : levelFilter,
    classId: classFilter === ALL_FILTER ? undefined : classFilter,
    threshold: Number(bulkDraft.threshold),
    atOrAbove: bulkDraft.atOrAbove,
    below: bulkDraft.below,
  })
  const isLevelSelected = levelFilter !== ALL_FILTER
  const isBulkConfigComplete = isLevelSelected
    && bulkDraft.threshold.trim() !== ""
    && Number.isFinite(Number(bulkDraft.threshold))
    && Number(bulkDraft.threshold) >= 0
    && Number(bulkDraft.threshold) <= 20
    && (bulkDraft.atOrAbove.finalDecision === "expelled" || bulkDraft.atOrAbove.nextLevelId !== null)
    && (bulkDraft.below.finalDecision === "expelled" || bulkDraft.below.nextLevelId !== null)
  const previewMutation = useMutation({
    mutationFn: () => previewBulkClassDecisions(bulkPayload()),
    onSuccess: (preview) => {
      setBulkPreview(preview)
      setConfigDialogOpen(false)
      setPreviewDialogOpen(true)
    },
    onError: (error) => toast({
      title: "Prévisualisation impossible",
      description: userMessageOf(error, "Vérifiez la configuration puis réessayez."),
      variant: "destructive",
      duration: 6000,
    }),
  })
  const bulkValidationMutation = useMutation({
    mutationFn: () => validateBulkClassDecisions(bulkPayload()),
    onSuccess: async (result) => {
      setBulkPreview(result)
      setPreviewDialogOpen(false)
      await queryClient.invalidateQueries({ queryKey: DECISIONS_KEY })
      toast({ title: `${result.eligibleCount} décision(s) de fin d’année validée(s)` })
    },
    onError: (error) => toast({
      title: "Validation groupée impossible",
      description: userMessageOf(error, "Réessayez après avoir vérifié les moyennes et la configuration."),
      variant: "destructive",
      duration: 6000,
    }),
  })

  const draftFor = (decision: ClassDecision): Draft => drafts[decision.studentId] ?? {
    finalDecision: decision.finalDecision ?? "",
    nextLevelId: decision.nextLevelId,
  }
  const classes = (query.data?.classes ?? []).filter((schoolClass) => levelFilter === ALL_FILTER || schoolClass.levelId === levelFilter)
  // Retour Serge (14/11) : avancement visible et filtre « à valider » pour finir la campagne.
  const allDecisions = query.data?.decisions ?? []
  const validatedCount = allDecisions.filter((decision) => decision.finalDecision !== null).length
  const missingAverageCount = allDecisions.filter((decision) => decision.finalDecision === null && (decision.annualAverage === null || decision.annualAverage === undefined)).length
  const visibleDecisions = allDecisions.filter((decision) => statusFilter === "all"
    || (statusFilter === "validated" ? decision.finalDecision !== null : decision.finalDecision === null))
  const progress = allDecisions.length === 0 ? 0 : Math.round((validatedCount / allDecisions.length) * 100)
  useEffect(() => {
    if (isScopeSwitching) return
    if (classFilter !== ALL_FILTER && !classes.some((schoolClass) => schoolClass.id === classFilter)) {
      setClassFilter(ALL_FILTER)
      setBulkPreview(null)
    }
  }, [classFilter, classes, isScopeSwitching])
  const controls = (decision: ClassDecision) => (
    <DecisionControls
      decision={decision}
      levels={query.data?.levels ?? []}
      draft={draftFor(decision)}
      canValidate={canValidate}
      isPending={mutation.isPending && mutation.variables?.studentId === decision.studentId}
      onChange={(draft) => setDrafts((current) => ({ ...current, [decision.studentId]: draft }))}
      onSave={() => mutation.mutate({ studentId: decision.studentId, draft: draftFor(decision) })}
    />
  )

  const columns: ColumnDef<ClassDecision>[] = [
    {
      id: "student",
      accessorFn: (row) => `${formatPersonName({ lastName: row.studentLastName, firstName: row.studentFirstName })} ${row.studentMatricule ?? ""}`.trim(),
      header: studentLabels.singular,
      cell: ({ row }) => (
        <div><p className="font-medium">{formatPersonName({ lastName: row.original.studentLastName, firstName: row.original.studentFirstName })}</p>{row.original.studentMatricule ? <p className="text-xs text-muted-foreground">{row.original.studentMatricule}</p> : null}</div>
      ),
    },
    { accessorKey: "className", header: "Classe" },
    {
      accessorKey: "annualAverage",
      header: "Moyenne annuelle",
      cell: ({ row }) => row.original.annualAverage === null || row.original.annualAverage === undefined
        ? <div><span className="text-sm text-muted-foreground">Non disponible</span>{row.original.annualAverageMissingReason ? <p className="text-xs text-warning-strong">{row.original.annualAverageMissingReason}</p> : null}</div>
        : <span className="font-medium tabular-nums">{formatGeneralAverage(row.original.annualAverage)}</span>,
    },
    // {
    //   id: "suggestion",
    //   header: "Suggestion",
    //   cell: ({ row }) => row.original.suggestedDecision
    //     ? <Badge variant="outline">{decisionLabels[row.original.suggestedDecision]}</Badge>
    //     : <span className="text-sm text-muted-foreground">Saisie manuelle</span>,
    // },
    {
      id: "status",
      header: "Statut",
      cell: ({ row }) => <DecisionStatus decision={row.original} />,
    },
    { id: "decision", header: "Décision finale", cell: ({ row }) => controls(row.original) },
  ]
  const previewColumns: ColumnDef<NonNullable<typeof bulkPreview>["items"][number]>[] = [
    {
      id: "student",
      accessorFn: (row) => `${formatPersonName({ lastName: row.studentLastName, firstName: row.studentFirstName })} ${row.studentMatricule ?? ""}`.trim(),
      header: studentLabels.singular,
      cell: ({ row }) => <div><p className="font-medium">{formatPersonName({ lastName: row.original.studentLastName, firstName: row.original.studentFirstName })}</p><p className="text-xs text-muted-foreground">{[row.original.studentMatricule, row.original.className].filter(Boolean).join(" · ")}</p></div>,
    },
    {
      accessorKey: "annualAverage",
      header: "Moyenne annuelle",
      cell: ({ row }) => <span className="font-medium tabular-nums">{formatGeneralAverage(row.original.annualAverage)}</span>,
    },
    {
      id: "proposedDecision",
      header: "Décision proposée",
      cell: ({ row }) => row.original.isEligible && row.original.proposedDecision ? (
        <div className="space-y-1"><Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">{decisionLabels[row.original.proposedDecision]}</Badge><p className="text-xs text-muted-foreground">{row.original.proposedNextLevelName ?? "Sans niveau suivant"}</p></div>
      ) : row.original.blockingReason === "ALREADY_RE_ENROLLED"
        ? <Badge variant="outline">Déjà réinscrit</Badge>
        : <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">Moyenne annuelle en attente</Badge>,
    },
  ]

  const updateScope = (nextLevelFilter: string, nextClassFilter: string) => {
    const scopeLevelId = nextClassFilter !== ALL_FILTER
      ? query.data?.classes.find((schoolClass) => schoolClass.id === nextClassFilter)?.levelId
      : nextLevelFilter === ALL_FILTER ? undefined : nextLevelFilter
    setLevelFilter(nextLevelFilter)
    setClassFilter(nextClassFilter)
    setBulkPreview(null)
    if (scopeLevelId) {
      setBulkDraft((current) => ({
        ...current,
        below: { ...current.below, nextLevelId: scopeLevelId },
      }))
    }
  }

  return (
    <>
    <TourGuide steps={endOfYearTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
    <PageLayout
      title="Fin d’année"
      subtitle={
        query.data
          ? `Validez les décisions des ${studentLabels.pluralLower} pour ${query.data.schoolYear.label}.`
          : "Validez les décisions de passage, redoublement ou exclusion."
      }
    >
      {query.isError ? (
        <QueryErrorState
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
          message="Impossible de charger les décisions de fin d’année."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2" data-tour="end-year-filters">
            <div className="space-y-2">
              <label
                className="text-sm font-medium"
                htmlFor="class-decisions-level"
              >
                Niveau
              </label>
              <Select
                value={levelFilter}
                onValueChange={(value) => updateScope(value, ALL_FILTER)}
              >
                <SelectTrigger id="class-decisions-level" className="min-h-10" data-tour="end-year-level">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER}>Tous les niveaux</SelectItem>
                  {query.data?.levels.map((level) => (
                    <SelectItem key={level.id} value={level.id}>
                      {level.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label
                className="text-sm font-medium"
                htmlFor="class-decisions-class"
              >
                Classe
              </label>
              <Select
                value={classFilter}
                onValueChange={(value) => updateScope(levelFilter, value)}
              >
                <SelectTrigger id="class-decisions-class" className="min-h-10" data-tour="end-year-class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER}>Toutes les classes</SelectItem>
                  {classes.map((schoolClass) => (
                    <SelectItem key={schoolClass.id} value={schoolClass.id}>
                      {schoolClass.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {query.data && allDecisions.length > 0 ? (
            <section aria-label="Avancement des décisions" className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  <span className="text-2xl font-semibold tabular-nums">{validatedCount}</span>
                  <span className="text-muted-foreground"> / {allDecisions.length} décisions validées</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {allDecisions.length - validatedCount} à valider
                  {missingAverageCount > 0 ? ` · dont ${missingAverageCount} sans moyenne annuelle` : ""}
                </p>
              </div>
              <Progress value={progress} aria-label={`Décisions validées : ${progress} %`} className="h-2" />
              <div role="group" aria-label="Afficher" className="flex flex-wrap gap-2">
                {([["all", "Tous"], ["pending", "À valider"], ["validated", "Validées"]] as const).map(([value, label]) => (
                  <Button key={value} type="button" variant="outline" aria-pressed={statusFilter === value}
                    className={cn("min-h-8 rounded-2xl py-1", statusFilter === value && "border-primary bg-primary/10 text-primary")}
                    onClick={() => setStatusFilter(value)}>
                    {label}
                  </Button>
                ))}
              </div>
            </section>
          ) : null}
          {canValidate ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                className="min-h-10"
                data-tour="end-year-auto"
                onClick={() => { if (!isScopeSwitching) setConfigDialogOpen(true) }}
                disabled={!isLevelSelected || isScopeSwitching}
              >
                Décision automatique
              </Button>
              {!isLevelSelected ? (
                <p className="text-sm text-muted-foreground">
                  Sélectionnez d’abord un niveau pour appliquer une règle
                  commune.
                </p>
              ) : null}
            </div>
          ) : null}
          <Dialog open={isConfigDialogOpen} onOpenChange={setConfigDialogOpen}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>Configurer la décision automatique</span>
                  {levelFilter !== ALL_FILTER ? (
                    <Badge variant="secondary" className="font-normal">
                      {query.data?.levels.find((level) => level.id === levelFilter)?.name ?? "Niveau sélectionné"}
                    </Badge>
                  ) : null}
                </DialogTitle>
                <DialogDescription>
                  Les règles seront appliquées aux {studentLabels.pluralLower} du niveau sélectionné (basé sur la moyenne générale annuelle)
                  {classFilter !== ALL_FILTER ? " et de la classe filtrée" : ""}
                  .
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-5">
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="bulk-threshold"
                  >
                    Moyenne seuil d’admission (/20)
                  </label>
                  <Input
                    id="bulk-threshold"
                    type="number"
                    min="0"
                    max="20"
                    step="0.01"
                    inputMode="decimal"
                    value={bulkDraft.threshold}
                    onChange={(event) => {
                      setBulkDraft((current) => ({
                        ...current,
                        threshold: event.target.value,
                      }));
                      setBulkPreview(null);
                    }}
                    className="min-h-10"
                  />
                </div>

                <BulkRuleControls
                  label="Moyenne supérieure ou égale au seuil"
                  rule={bulkDraft.atOrAbove}
                  levels={query.data?.levels ?? []}
                  onChange={(rule) => {
                    setBulkDraft((current) => ({
                      ...current,
                      atOrAbove: rule,
                    }));
                    setBulkPreview(null);
                  }}
                />

                <BulkRuleControls
                  label="Moyenne inférieure au seuil"
                  rule={bulkDraft.below}
                  levels={query.data?.levels ?? []}
                  onChange={(rule) => {
                    setBulkDraft((current) => ({ ...current, below: rule }));
                    setBulkPreview(null);
                  }}
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10"
                  onClick={() => setConfigDialogOpen(false)}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  className="min-h-10"
                  onClick={() => previewMutation.mutate()}
                  disabled={previewMutation.isPending || !isBulkConfigComplete}
                >
                  {previewMutation.isPending ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : null}
                  {previewMutation.isPending
                    ? "Prévisualisation…"
                    : "Voir la prévisualisation"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog
            open={isPreviewDialogOpen}
            onOpenChange={setPreviewDialogOpen}
          >
            <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-5xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Prévisualisation des décisions</DialogTitle>
                <DialogDescription>
                  Vérifiez chaque résultat avant la validation définitive.
                </DialogDescription>
              </DialogHeader>
              {bulkPreview ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className="bg-green-50 text-green-700 border-green-200"
                    >
                      {bulkPreview.eligibleCount} prêt(s) à valider
                    </Badge>
                    {bulkPreview.pendingCount > 0 ? (
                      <Badge
                        variant="outline"
                        className="bg-amber-50 text-amber-800 border-amber-200"
                      >
                        {bulkPreview.pendingCount} moyenne(s) annuelle(s) en attente
                      </Badge>
                    ) : null}
                    {(bulkPreview.lockedCount ?? 0) > 0 ? (
                      <Badge variant="outline">
                        {bulkPreview.lockedCount} déjà réinscrit(s), non modifié(s)
                      </Badge>
                    ) : null}
                  </div>
                  <DataTable
                    columns={previewColumns}
                    data={bulkPreview.items}
                    searchKey="student"
                    searchPlaceholder="Rechercher dans la prévisualisation…"
                    emptyState={
                      <EmptyState
                        icon={StudentsIcon}
                        title={`Aucun ${studentLabels.singularLower} dans ce périmètre`}
                        message="Modifiez le niveau ou la classe sélectionnée."
                      />
                    }
                    mobileCard={(item) => (
                      <div className="space-y-2 rounded-lg border bg-card p-4">
                        <p className="font-medium">
                          {formatPersonName({ lastName: item.studentLastName, firstName: item.studentFirstName })}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[item.studentMatricule, item.className].filter(Boolean).join(" · ")}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Moyenne annuelle : {formatGeneralAverage(item.annualAverage)}
                        </p>
                        <p className="text-sm">
                          {item.isEligible && item.proposedDecision
                            ? `${decisionLabels[item.proposedDecision]} · ${item.proposedNextLevelName ?? "Sans niveau suivant"}`
                            : item.blockingReason === "ALREADY_RE_ENROLLED"
                              ? "Déjà réinscrit : décision figée"
                              : "Moyenne annuelle en attente"}
                        </p>
                      </div>
                    )}
                  />
                  {!bulkPreview.canApply ? (
                    <p className="text-sm text-warning-strong">
                      La validation reste bloquée tant que toutes les moyennes
                      annuelles du périmètre ne sont pas disponibles.
                    </p>
                  ) : null}
                </div>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10"
                  onClick={() => {
                    setPreviewDialogOpen(false);
                    setConfigDialogOpen(true);
                  }}
                >
                  Modifier la configuration
                </Button>
                <Button
                  type="button"
                  className="min-h-10"
                  onClick={() => bulkValidationMutation.mutate()}
                  disabled={
                    bulkValidationMutation.isPending || !bulkPreview?.canApply
                  }
                >
                  {bulkValidationMutation.isPending ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : null}
                  {bulkValidationMutation.isPending
                    ? "Validation finale…"
                    : "Valider définitivement"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <div data-tour="end-year-table">
          <DataTable
            columns={columns}
            data={visibleDecisions}
            isLoading={query.isLoading}
            busy={isScopeSwitching}
            searchKey="student"
            searchPlaceholder={`Rechercher un ${studentLabels.singularLower}…`}
            emptyState={
              <EmptyState
                icon={StudentsIcon}
                title={`Aucun ${studentLabels.singularLower} à valider`}
                message="Aucune inscription confirmée n’est rattachée aux classes de l’année en cours."
              />
            }
            mobileCard={(decision) => (
              <div className="space-y-4 rounded-lg border bg-card p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">
                      {formatPersonName({ lastName: decision.studentLastName, firstName: decision.studentFirstName })}
                    </p>
                    <DecisionStatus decision={decision} />
                  </div>
                  {decision.studentMatricule ? (
                    <p className="text-xs text-muted-foreground">{decision.studentMatricule}</p>
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    {decision.className}, {decision.currentLevelName}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Moyenne annuelle :{" "}
                    {formatGeneralAverage(decision.annualAverage)}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {decision.suggestedDecision
                    ? `Suggestion : ${decisionLabels[decision.suggestedDecision]}`
                    : "Suggestion automatique indisponible, saisie manuelle requise."}
                </p>
                {controls(decision)}
              </div>
            )}
          />
          </div>
        </div>
      )}
    </PageLayout>
    </>
  );
}
