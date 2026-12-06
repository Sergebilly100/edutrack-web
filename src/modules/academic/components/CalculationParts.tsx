import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, Lock } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis } from "recharts"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { formatScoreFr } from "@/shared/lib/grade-points"
import { roundHalfUp } from "@/shared/utils/rounding"
import { averageDistribution, formatRank, PASS_MARK, type AverageFilter, trendDelta, type ClassStats, type EvaluationPoint, type PeriodTrendPoint } from "../averages-overview.logic"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

export const formatAverage = (average: number | null | undefined) =>
  average === null || average === undefined ? "–" : roundHalfUp(average, 2).toFixed(2).replace(".", ",")

const initialsOf = (fullName: string) => fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()

/** Trois segments dans une carte : Notes saisies, Notes par élève, Moyennes. Étapes faites : coche verte ; étape courante : en gras. */
export function CalculationSteps({ current }: { current: 2 | 3 }) {
  const studentLabels = useStudentLabels()
  const steps = [
    { label: "Notes saisies", done: true, active: false },
    { label: `Notes par ${studentLabels.singularLower}`, done: current === 3, active: current === 2 },
    { label: "Moyennes", done: false, active: current === 3 },
  ]
  return (
    <ol data-tour="calc-steps" className="flex gap-2 rounded-card bg-card p-3 shadow-soft min-[400px]:gap-3 min-[400px]:p-4" aria-label="Étapes de calcul">
      {steps.map((step) => (
        <li key={step.label} aria-current={step.active ? "step" : undefined} className="min-w-0 flex-auto space-y-2">
          <span className={cn("block h-1 rounded-full", step.done || step.active ? "bg-primary" : "bg-border")} />
          <span className={cn("flex items-center gap-1 whitespace-nowrap text-xs leading-tight min-[375px]:text-[13px] min-[400px]:text-sm", step.active ? "font-extrabold text-foreground" : "font-medium text-muted-foreground")}>
            {step.done ? <Check className="h-3.5 w-3.5 shrink-0 text-success-soft-foreground" strokeWidth={2.25} aria-hidden="true" /> : null}
            <span>{step.label}</span>
            {step.done ? <span className="sr-only">(terminée)</span> : null}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-extrabold tabular-nums">{value}</p>
    </div>
  )
}

/** Hauteur de la plus haute barre : les autres lui sont proportionnelles. */
const MAX_BAR_PX = 96

/** Résumé de la classe : chiffres clés, répartition par tranche, taux d'admis. */
export function ClassStatsCard({ stats, values }: { stats: ClassStats; values: number[] }) {
  const studentLabels = useStudentLabels()
  const buckets = averageDistribution(values)
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count))
  return (
    <section aria-label="Résumé de la classe" className="space-y-3 rounded-card bg-card p-4 shadow-soft">
      <div className="grid grid-cols-4 gap-2">
        <Stat label="Classe" value={formatAverage(stats.mean)} />
        <Stat label="Médiane" value={formatAverage(stats.median)} />
        <Stat label="Max" value={formatAverage(stats.max)} />
        <Stat label="Min" value={formatAverage(stats.min)} />
      </div>
      <div className="border-b pb-2" role="img" aria-label={`Répartition des moyennes : ${buckets.map((bucket) => `${bucket.count} entre ${bucket.label}`).join(", ")}`}>
        <div aria-hidden="true" className="grid grid-cols-4 items-end gap-3" style={{ height: MAX_BAR_PX + 28 }}>
          {buckets.map((bucket) => (
            <div key={bucket.label} className="flex flex-col items-center justify-end gap-1.5">
              {/* Une tranche vide n'affiche pas son 0 : un simple trait garde sa place et son libellé. */}
              {bucket.count > 0 ? <span className="text-xs font-extrabold tabular-nums">{bucket.count}</span> : null}
              <span
                className={cn("block w-full", bucket.count === 0 ? "h-0.5 rounded-full bg-border" : cn("rounded-t-field rounded-b-md", bucket.belowPass ? "bg-danger-strong" : "bg-primary"))}
                style={bucket.count === 0 ? undefined : { height: Math.max(8, Math.round((bucket.count / peak) * MAX_BAR_PX)) }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-2 grid grid-cols-4 gap-3 text-center text-xs text-muted-foreground">
          {buckets.map((bucket) => <span key={bucket.label}>{bucket.label}</span>)}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Moyenne (≥ {PASS_MARK}) : <span className="font-extrabold text-foreground">{stats.passCount} / {stats.count}</span> · {stats.passPercent} %
      </p>
      <Progress value={stats.passPercent} aria-label={`Part des ${studentLabels.pluralLower} admis`} className="h-2 bg-border" />
    </section>
  )
}

export function AverageFilters({ filter, onChange, counts }: { filter: AverageFilter; onChange: (filter: AverageFilter) => void; counts: { all: number; below: number; missing: number } }) {
  const studentLabels = useStudentLabels()
  const chips: Array<{ id: AverageFilter; label: string }> = [
    { id: "all", label: `Tous · ${counts.all}` },
    { id: "below", label: `< ${PASS_MARK} · ${counts.below}` },
    { id: "missing", label: `Sans note · ${counts.missing}` },
  ]
  return (
    <div role="group" aria-label={`Filtrer les ${studentLabels.pluralLower}`} className="grid grid-cols-3 gap-2">
      {chips.map((chip) => (
        <Button
          key={chip.id}
          type="button"
          variant="outline"
          aria-pressed={filter === chip.id}
          className={cn(
            "h-11 min-h-11 min-w-0 rounded-full border-input bg-card px-2 text-[13px] font-extrabold shadow-none hover:translate-y-0 min-[400px]:text-sm",
            filter === chip.id && "border-ink bg-ink text-ink-foreground hover:bg-ink hover:text-ink-foreground",
          )}
          onClick={() => onChange(chip.id)}
        >
          <span className="truncate">{chip.label}</span>
        </Button>
      ))}
    </div>
  )
}

export type AverageRowData = { studentId: string; fullName: string; matricule: string | null; average: number | null; rank: number | null; rankTied: boolean }

export function AverageRow({ row, onOpen }: { row: AverageRowData; onOpen: () => void }) {
  const failing = row.average !== null && row.average < PASS_MARK
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={`Consulter les notes de ${row.fullName}`}
      className="h-auto min-h-16 w-full justify-start gap-3 whitespace-normal rounded-none px-4 py-3 text-left font-normal hover:translate-y-0"
      onClick={onOpen}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-extrabold text-brand-strong" aria-hidden="true">{initialsOf(row.fullName)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-item font-bold">{row.fullName}</span>
        {row.matricule ? <span className="block truncate text-xs text-muted-foreground">{row.matricule}</span> : null}
      </span>
      {row.average === null ? <StatusBadge tone="warning" icon={null}>Sans note</StatusBadge> : (
        <>
          {row.rank !== null ? <span className="shrink-0 text-right text-xs text-muted-foreground">{formatRank(row.rank, row.rankTied)}</span> : null}
          <span className={cn("w-14 shrink-0 text-right text-lg font-extrabold tabular-nums", failing && "text-danger-strong")}>{formatAverage(row.average)}</span>
        </>
      )}
    </Button>
  )
}

/** Feuille de validation : ce qui sera transmis, l'avertissement de verrouillage, la relecture à cocher. */
export function ValidationSheet({ open, onOpenChange, subjectName, studentCount, withAverage, missingStudents, isPending, onConfirm }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjectName: string
  studentCount: number
  withAverage: number
  missingStudents: string[]
  isPending: boolean
  onConfirm: () => void
}) {
  const studentLabels = useStudentLabels()
  const [reviewed, setReviewed] = useState(false)
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) setReviewed(false); onOpenChange(next) }}>
      <SheetContent side="bottom" className="max-h-[92dvh] space-y-3 overflow-y-auto rounded-t-2xl p-4">
        <SheetHeader className="text-left">
          <SheetTitle className="text-base">Valider définitivement les moyennes de {subjectName} ?</SheetTitle>
          <SheetDescription className="text-xs">{studentCount} {studentLabels.singularLower}{studentCount > 1 ? "s" : ""}, transmis à l’administration.</SheetDescription>
        </SheetHeader>
        <ul className="divide-y rounded-lg bg-muted/50 px-3 text-sm">
          <li className="flex items-center gap-2 py-2.5"><Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /><span className="font-semibold">{withAverage} moyenne{withAverage > 1 ? "s" : ""} calculée{withAverage > 1 ? "s" : ""}</span></li>
          <li className="flex items-center gap-2 py-2.5"><Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /><span className="font-semibold">Toutes les notes sont saisies</span></li>
          {missingStudents.length > 0 ? (
            <li className="space-y-1 py-2.5">
              <span className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />{missingStudents.length} {studentLabels.singularLower}{missingStudents.length > 1 ? "s" : ""} sans moyenne</span>
              <span className="block pl-6 text-xs text-muted-foreground">{missingStudents.join(", ")}</span>
            </li>
          ) : null}
        </ul>
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>Après validation, plus aucune note de {subjectName} ne peut être ajoutée, modifiée ou supprimée pour cette période. Toute correction passe par une <strong>demande à la direction</strong>, avec motif.</p>
        </div>
        <div className="flex min-h-12 items-center gap-3">
          <Checkbox id="validation-reviewed" checked={reviewed} onCheckedChange={(checked) => setReviewed(checked === true)} />
          <Label htmlFor="validation-reviewed" className="text-sm font-normal">J’ai relu les moyennes{missingStudents.length > 0 ? ` et les ${studentLabels.pluralLower} sans moyenne` : ""}.</Label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="min-h-12 text-sm font-semibold" onClick={() => onOpenChange(false)}>Vérifier encore</Button>
          <Button type="button" className="min-h-12 text-sm font-semibold" disabled={!reviewed || isPending} onClick={onConfirm}>
            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Valider définitivement
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

const shortDay = (value: string) => (value ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(new Date(`${value}T00:00:00`)) : "")

/** Les notes de l'élève devoir après devoir, face à la moyenne de la classe au même devoir. */
function EvaluationChart({ series }: { series: EvaluationPoint[] }) {
  const studentLabels = useStudentLabels()
  if (series.length === 0) return null
  const data = series.map((point) => ({ ...point, day: shortDay(point.date), classAverage: point.classAverage ?? 0 }))
  return (
    <section aria-label="Notes par devoir" className="space-y-1 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Notes par devoir</h3>
        <p className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-600" aria-hidden="true" />{studentLabels.singular}</span>
          {/* <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-200" aria-hidden="true" />Classe</span> */}
        </p>
      </div>
      <div className="h-32" role="img" aria-label={`Notes de l'${studentLabels.singularLower} : ${series.map((point) => `${formatScoreFr(point.student)} le ${shortDay(point.date)}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 16, right: 4, bottom: 0, left: 4 }}>
            <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} className="fill-muted-foreground" />
            <Bar dataKey="student" radius={4} isAnimationActive={false} label={{ position: "top", fontSize: 11, className: "fill-foreground font-semibold", formatter: (value: unknown) => formatScoreFr(Number(value)) }}>
              {data.map((point) => <Cell key={point.id} className="fill-blue-600" />)}
            </Bar>
            {/* <Bar dataKey="classAverage" radius={4} isAnimationActive={false}>
              {data.map((point) => <Cell key={point.id} className="fill-blue-200" />)}
            </Bar> */}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

/** Moyennes de l'élève période après période (T1, puis T1 et T2, …) face à la moyenne de la classe. */
function PeriodTrendChart({ trend }: { trend: PeriodTrendPoint[] }) {
  const studentLabels = useStudentLabels()
  if (trend.length < 2) return null
  const delta = trendDelta(trend)
  const data = trend.map((point) => ({ ...point, student: point.student ?? 0, classMean: point.classMean ?? 0 }))
  return (
    <section aria-label="Évolution par période" className="space-y-1 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Évolution</h3>
        {delta !== null ? (
          <StatusBadge tone={delta >= 0 ? "success" : "warning"} icon={null}>{delta >= 0 ? "+" : "−"}{formatScoreFr(Math.abs(delta))} pt vs {trend[trend.length - 2]?.label}</StatusBadge>
        ) : null}
      </div>
      <p className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-600" aria-hidden="true" />{studentLabels.singular}</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-200" aria-hidden="true" />Classe</span>
      </p>
      <div className="h-32" role="img" aria-label={`Moyennes par période : ${trend.map((point) => `${point.label} ${point.student === null ? "sans moyenne" : formatScoreFr(point.student)}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 16, right: 4, bottom: 0, left: 4 }}>
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} className="fill-muted-foreground" />
            <Bar dataKey="student" radius={4} isAnimationActive={false} label={{ position: "top", fontSize: 11, className: "fill-foreground font-semibold", formatter: (value: unknown) => (Number(value) === 0 ? "–" : formatScoreFr(Number(value))) }}>
              {data.map((point) => <Cell key={point.periodId} className="fill-blue-600" />)}
            </Bar>
            <Bar dataKey="classMean" radius={4} isAnimationActive={false}>
              {data.map((point) => <Cell key={point.periodId} className="fill-blue-200" />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

/**
 * Fiche d'un élève. À l'étape 2 : le détail des notes seul. À l'étape 3 (`showResults`) :
 * moyenne, rang et courbe des devoirs en plus. Le pied de fiche enchaîne les élèves.
 */
export function StudentSheet({ open, onOpenChange, row, position, total, classHeadcount, onStep, showResults, series, trend = [], children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  row: AverageRowData | null
  position: number
  total: number
  classHeadcount: number
  onStep: (delta: 1 | -1) => void
  showResults: boolean
  series: EvaluationPoint[]
  trend?: PeriodTrendPoint[]
  children: ReactNode
}) {
  const studentLabels = useStudentLabels()
  const isLast = position >= total - 1
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* La croix passe au-dessus de l’en-tête collant, qui la recouvrait entièrement. */}
      <SheetContent side="bottom" className="flex max-h-[92dvh] flex-col gap-0 rounded-t-2xl p-0 [&>[data-sheet-close]]:z-20">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <SheetHeader className="sticky top-0 z-10 pr-4 space-y-0 border-b border-border bg-background pb-3 text-left">
            <SheetTitle className="text-lg">Notes de {row?.fullName ?? `l’${studentLabels.singularLower}`}</SheetTitle>
            <SheetDescription className="text-sm">{row?.matricule ? `${row.matricule} · ` : ""}{showResults ? "Moyenne, rang et détail des notes." : "Détail des notes retenues."}</SheetDescription>
          </SheetHeader>
          {showResults && row && row.average !== null ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Moyenne</p><p className="text-2xl font-semibold tabular-nums">{formatScoreFr(row.average)}<span className="text-sm font-normal text-muted-foreground"> /20</span></p></div>
              <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Rang</p><p className="text-2xl font-semibold">{row.rank !== null ? formatRank(row.rank, row.rankTied) : "–"}<span className="text-sm font-normal text-muted-foreground"> /{classHeadcount}</span></p></div>
            </div>
          ) : null}
          {showResults ? <PeriodTrendChart trend={trend} /> : null}
          {showResults ? <EvaluationChart series={series} /> : null}
          {children}
        </div>
        <div className="grid grid-cols-2 gap-3 border-t bg-background p-4">
          <Button type="button" variant="outline" className="min-h-12 text-sm font-semibold" onClick={() => onOpenChange(false)}>Fermer</Button>
          <Button type="button" className="min-h-12 gap-1 text-sm font-semibold" onClick={() => (isLast ? onOpenChange(false) : onStep(1))}>
            {isLast ? "Terminer" : <>{studentLabels.singular} suivant<ChevronRight className="h-4 w-4" aria-hidden="true" /></>}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
