import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ClipboardList, Info } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { PeriodStatusList, ProfileEmptyState } from "@/modules/students/profile/components/ProfileEmptyState"
import { GradeChip, SectionCard, Sparkline, TabSkeleton, ToneBadge, YEAR_END_DECISION_TONE } from "@/modules/students/profile/components/profile-shared"
import { formatAverage, formatScore, formatShortDate } from "@/modules/students/profile/profile.helpers"
import {
  buildSubjectRows, filterEvaluations, listSubjects, shortPeriodLabel, summarizePeriods, visiblePeriods,
} from "@/modules/students/profile/results.model"
import { getStudentYearResults } from "@/modules/students/students.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { formatStudentRank } from "@/shared/lib/format-student-rank"

const ALL = "all"
const PAGE_SIZE = 10

type ResultsTabProps = {
  studentId: string
  schoolYearId: string
  schoolYearLabel: string
  /** Effectif de classe par libellé de période, quand un bulletin publié le fournit. */
  headcountByPeriodLabel?: ReadonlyMap<string, number>
}

const averageTone = (value: number) => (value < 10 ? "text-red-800 dark:text-red-300" : "text-green-800 dark:text-green-300")

export function ResultsTab({ studentId, schoolYearId, schoolYearLabel, headcountByPeriodLabel }: ResultsTabProps) {
  const [view, setView] = useState<"subjects" | "list">("subjects")
  const [periodFilter, setPeriodFilter] = useState(ALL)
  const [subjectFilter, setSubjectFilter] = useState(ALL)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)

  const query = useQuery({
    queryKey: ["students", studentId, "year-results", schoolYearId],
    queryFn: () => getStudentYearResults(studentId, schoolYearId),
  })
  const results = query.data
  const periodId = periodFilter === ALL ? null : periodFilter
  const summaries = useMemo(() => (results ? summarizePeriods(results) : []), [results])
  const columns = useMemo(() => (results ? visiblePeriods(results, periodId) : []), [results, periodId])
  const rows = useMemo(() => (results ? buildSubjectRows(results, columns) : []), [results, columns])
  const subjects = useMemo(() => (results ? listSubjects(results) : []), [results])
  const detailed = useMemo(
    () => (results ? filterEvaluations(results, { periodId, subject: subjectFilter === ALL ? null : subjectFilter, search }) : []),
    [results, periodId, subjectFilter, search],
  )

  if (query.isLoading) return <TabSkeleton rows={5} />
  if (query.isError) return <QueryErrorState title="Résultats indisponibles" message={`Impossible de charger les résultats de ${schoolYearLabel}.`} onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
  if (!results || results.periods.length === 0) {
    return <ProfileEmptyState icon={ClipboardList} title="Aucun résultat saisi" message={`Aucune période d’évaluation n’est disponible pour ${schoolYearLabel}.`} />
  }
  const hasAnnualAverage = typeof results.annualAverage === "number"
  if (results.evaluations.length === 0 && results.averages.length === 0 && results.conduct.length === 0 && !results.decision && !hasAnnualAverage) {
    return (
      <ProfileEmptyState
        icon={ClipboardList}
        title="Aucun résultat pour le moment"
        message={`Aucune note n’a encore été publiée pour ${schoolYearLabel}. Les notes, moyennes et rangs apparaîtront ici dès que les professeurs les auront saisis.`}
      >
        <PeriodStatusList
          label="Périodes de l’année"
          rows={results.periods.map((period) => ({ key: period.id, period: period.label, status: period.isFuture ? "À venir" : period.isCurrent ? "En cours" : "Aucune note publiée" }))}
        />
      </ProfileEmptyState>
    )
  }

  const hasAverages = results.averages.length > 0
  const sparkPoints = summaries.filter((summary) => summary.average !== null).map((summary) => ({ value: summary.average as number, provisional: summary.provisional }))
  const conductByPeriod = new Map(results.conduct.map((row) => [row.gradingPeriodId, row.note]))
  const conductPeriods = summaries.filter((summary) => conductByPeriod.has(summary.period.id))
  const latestConduct = conductPeriods[conductPeriods.length - 1]
  const averagedSummaries = summaries.filter((summary) => summary.average !== null)
  const hasSynthesis = averagedSummaries.length > 0 || hasAnnualAverage || Boolean(results.decision) || latestConduct !== undefined
  // Ce qui manque est expliqué en une phrase, jamais par une case « — ».
  const pending = [
    ...summaries.filter((summary) => summary.average === null).map((summary) => `moyenne ${summary.period.label} (${summary.unavailableReason})`),
    ...(hasAnnualAverage ? [] : ["moyenne annuelle (après la dernière période)"]),
    ...(results.decision ? [] : ["décision de fin d’année (pas encore prise)"]),
    ...(latestConduct ? [] : ["conduite (non saisie)"]),
  ]
  const totalPages = Math.max(1, Math.ceil(detailed.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageRows = detailed.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  return (
    <div className="space-y-4">
      {hasSynthesis ? (
        <section className="flex flex-col gap-4 rounded-md border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5" aria-label="Synthèse des moyennes">
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {averagedSummaries.map((summary) => {
              const headcount = headcountByPeriodLabel?.get(summary.period.label)
              const rank = summary.rank !== null ? formatStudentRank(summary.rank, summary.rankTied) : null
              return (
                <div key={summary.period.id}>
                  <dt className="text-sm text-muted-foreground">{summary.period.label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{formatAverage(summary.average as number)}</dd>
                  {rank ? <p className="text-sm text-muted-foreground">rang {rank}{headcount ? ` / ${headcount}` : ""}</p> : null}
                  {summary.provisional ? <ToneBadge tone="warning" className="mt-1">Provisoire · {summary.evaluationCount} note{summary.evaluationCount > 1 ? "s" : ""}</ToneBadge> : null}
                </div>
              )
            })}
            {typeof results.annualAverage === "number" ? (
              <div>
                <dt className="text-sm text-muted-foreground">Moyenne annuelle</dt>
                <dd className="text-2xl font-semibold tabular-nums">{formatAverage(results.annualAverage)}</dd>
              </div>
            ) : null}
            {results.decision && results.decisionLabel ? (
              <div>
                <dt className="text-sm text-muted-foreground">Décision de fin d’année</dt>
                <dd className="mt-1"><ToneBadge tone={YEAR_END_DECISION_TONE[results.decision]} className="px-3 py-1 text-base">{results.decisionLabel}</ToneBadge></dd>
              </div>
            ) : null}
            {latestConduct ? (
              <div>
                <dt className="text-sm text-muted-foreground">Conduite</dt>
                <dd className="text-2xl font-semibold tabular-nums">{formatScore(conductByPeriod.get(latestConduct.period.id) ?? 0)}</dd>
                {conductPeriods.length > 1 ? (
                  <p className="text-xs text-muted-foreground">{conductPeriods.slice(0, -1).map((summary) => `${shortPeriodLabel(summary.period.label)} ${formatScore(conductByPeriod.get(summary.period.id) ?? 0)}`).join(" · ")}</p>
                ) : null}
              </div>
            ) : null}
          </dl>
          {sparkPoints.length >= 2 ? (
            <div className="shrink-0">
              <p className="text-xs text-muted-foreground">Évolution des moyennes</p>
              <Sparkline points={sparkPoints} label={`Évolution des moyennes : ${sparkPoints.map((point) => formatAverage(point.value)).join(", puis ")}`} />
            </div>
          ) : null}
        </section>
      ) : null}

      {!hasAverages ? (
        <Alert className="rounded-md">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>Aucune moyenne n’est encore disponible pour {schoolYearLabel}. Elles apparaissent dès que les notes sont saisies par les professeurs.</AlertDescription>
        </Alert>
      ) : pending.length > 0 ? (
        <p className="flex gap-2 rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Pas encore disponible : {pending.join(" · ")}.</span>
        </p>
      ) : null}

      <SectionCard
        title={view === "subjects" ? "Notes par matière" : "Liste détaillée des évaluations"}
        subtitle={view === "subjects" ? "Chiffre en gras : moyenne de la matière (toujours sur 20) · pastilles : notes obtenues avec leur barème · rouge sous la moyenne" : `${detailed.length} évaluation${detailed.length > 1 ? "s" : ""}`}
        actions={
          <>
            <div>
              <Label htmlFor="student-results-period" className="sr-only">Période</Label>
              <Select value={periodFilter} onValueChange={(value) => { setPeriodFilter(value); setPage(1) }}>
                <SelectTrigger id="student-results-period" className="min-h-11 w-52"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Toutes les périodes</SelectItem>
                  {results.periods.map((period) => <SelectItem key={period.id} value={period.id} disabled={period.isFuture}>{period.label}{period.isCurrent ? " · En cours" : period.isFuture ? " · À venir" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div role="group" aria-label="Mode d’affichage" className="flex gap-1">
              <Button type="button" variant={view === "subjects" ? "default" : "outline"} aria-pressed={view === "subjects"} className="min-h-11" onClick={() => setView("subjects")}>Par matière</Button>
              <Button type="button" variant={view === "list" ? "default" : "outline"} aria-pressed={view === "list"} className="min-h-11" onClick={() => setView("list")}>Liste détaillée</Button>
            </div>
          </>
        }
      >
        {view === "subjects" ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Matière</TableHead>
                  {columns.map((period) => <TableHead key={period.id}>{period.label}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.subject}>
                    <TableCell className="font-semibold">{row.subject}</TableCell>
                    {columns.map((period) => {
                      const cell = row.cells.get(period.id)
                      const hasNotes = (cell?.evaluations.length ?? 0) > 0
                      return (
                        <TableCell key={period.id}>
                          {cell?.average !== null && cell?.average !== undefined
                            ? <p className={cn("font-semibold tabular-nums", averageTone(cell.average))}>{formatAverage(cell.average)}</p>
                            : <p className="text-muted-foreground">—</p>}
                          {hasNotes ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {cell?.evaluations.map((evaluation) => <GradeChip key={evaluation.id} score={evaluation.score} maxScore={evaluation.maxScore} label={evaluation.label} date={evaluation.evaluationDate} />)}
                            </div>
                          ) : <p className="text-xs text-muted-foreground">Aucune note</p>}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40">
                  <TableCell className="font-semibold">Conduite</TableCell>
                  {columns.map((period) => {
                    const note = conductByPeriod.get(period.id)
                    return (
                      <TableCell key={period.id}>
                        {note !== undefined ? <span className="font-semibold tabular-nums">{formatScore(note)}</span> : <span className="text-muted-foreground">— <span className="text-xs">non saisie</span></span>}
                      </TableCell>
                    )
                  })}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <div>
                <Label htmlFor="student-results-search" className="sr-only">Rechercher une évaluation</Label>
                <Input id="student-results-search" type="search" className="min-h-11" placeholder="Rechercher une évaluation ou une matière" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
              </div>
              <div>
                <Label htmlFor="student-results-subject" className="sr-only">Matière</Label>
                <Select value={subjectFilter} onValueChange={(value) => { setSubjectFilter(value); setPage(1) }}>
                  <SelectTrigger id="student-results-subject" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Toutes les matières</SelectItem>
                    {subjects.map((subject) => <SelectItem key={subject} value={subject}>{subject}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {detailed.length === 0 ? (
              <EmptyState title="Aucune évaluation pour ces filtres" classNameRendu="py-8" />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead><TableHead>Évaluation</TableHead><TableHead>Matière</TableHead><TableHead>Période</TableHead><TableHead>Coef.</TableHead><TableHead>Note</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pageRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap">{row.evaluationDate ? formatShortDate(row.evaluationDate) : "—"}</TableCell>
                          <TableCell className="font-medium">{row.label}</TableCell>
                          <TableCell>{row.subjectName ?? "—"}</TableCell>
                          <TableCell>{row.periodLabel}</TableCell>
                          <TableCell className="tabular-nums">{formatScore(row.coefficient)}</TableCell>
                          <TableCell>
                            <span className="inline-flex items-center gap-1">
                              <GradeChip score={row.score} maxScore={row.maxScore} label={row.label} date={row.evaluationDate} />
                              
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">Page {currentPage} / {totalPages}</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" className="min-h-11" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Précédent</Button>
                    <Button type="button" variant="outline" className="min-h-11" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Suivant</Button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
