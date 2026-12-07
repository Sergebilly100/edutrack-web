import { ArrowUpDown, CalendarDays, Check, Minus, PenLine, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { FieldError, invalidFieldClass } from "@/shared/components/form-screen/field-styles"
import { formatScoreFr } from "@/shared/lib/grade-points"
import type { EvaluationWithGrades } from "../../academic.api"
import {
  QUICK_POINTS,
  REASON_SUGGESTIONS,
  SPONTANEOUS_MAX,
  formatDay,
  parseCoefficient,
  parsePoints,
  parseScore,
  type BonusChoice,
  type BonusTarget,
  type SpontaneousMode,
} from "../../spontaneous-grade.logic"
import { RadioCard, SheetCard } from "./parts"

const POINTS_HELP = "Ajoutés à la note du devoir ou retirés, sans dépasser 0 ni 20."
const stepperClass = "h-[3.25rem] w-[3.25rem] shrink-0 rounded-field bg-card p-0"

/** Valeur des champs écrite à la française (« 1,5 »), comme le reste de l'application. */
const toFrenchDecimal = (value: number) => String(value).replace(".", ",")

export function ModeToggle({ mode, disabled, onChange }: { mode: SpontaneousMode; disabled: boolean; onChange: (mode: SpontaneousMode) => void }) {
  const options = [
    { value: "grade", label: "Note sur 20", Icon: PenLine },
    { value: "bonus", label: "Bonus / malus", Icon: ArrowUpDown },
  ] as const
  return (
    <div role="group" aria-label="Type de note spontanée" className="grid grid-cols-2 gap-1 rounded-field bg-neutral-soft p-1">
      {options.map(({ value, label, Icon }) => {
        const active = mode === value
        return (
          <Button
            key={value}
            type="button"
            variant={active ? "default" : "ghost"}
            aria-pressed={active}
            disabled={disabled}
            className={cn("h-auto min-h-[3rem] whitespace-normal rounded-field px-2 font-bold", !active && "text-muted-foreground")}
            onClick={() => onChange(value)}
          >
            {active ? <Check aria-hidden="true" /> : <Icon aria-hidden="true" />}
            {label}
          </Button>
        )
      })}
    </div>
  )
}

export function ScoreCard({ score, coefficient, disabled, onScore, onCoefficient }: {
  score: string
  coefficient: string
  disabled: boolean
  onScore: (value: string) => void
  onCoefficient: (value: string) => void
}) {
  const invalid = score !== "" && parseScore(score) === null
  const current = parseCoefficient(coefficient) ?? 1
  const step = (delta: number) => onCoefficient(toFrenchDecimal(Math.max(0.5, Math.min(SPONTANEOUS_MAX, current + delta))))
  return (
    <SheetCard titleId="spontaneous-score-title" title="Note">
      <div className="flex items-center justify-center gap-3">
        <Input
          aria-labelledby="spontaneous-score-title"
          aria-invalid={invalid}
          aria-describedby={invalid ? "spontaneous-score-error" : undefined}
          inputMode="decimal"
          autoComplete="off"
          placeholder="–"
          disabled={disabled}
          className={cn("h-20 w-40 rounded-field text-center text-[2.5rem] font-extrabold tabular-nums md:text-[2.5rem]", invalid && cn(invalidFieldClass, "text-danger-strong"))}
          value={score}
          onChange={(event) => onScore(event.target.value)}
        />
        <span className="text-xl font-bold text-muted-foreground">/ 20</span>
      </div>
      {invalid ? <div id="spontaneous-score-error" className="flex justify-center"><FieldError>La note doit être comprise entre 0 et 20.</FieldError></div> : null}
      <div role="group" aria-labelledby="spontaneous-coefficient-label" className="flex items-center gap-2 border-t pt-3">
        <span id="spontaneous-coefficient-label" className="flex-1 text-sm font-bold">Coefficient</span>
        <Button type="button" variant="outline" className={stepperClass} aria-label="Diminuer le coefficient" disabled={disabled || current <= 0.5} onClick={() => step(-0.5)}><Minus aria-hidden="true" /></Button>
        <output aria-label="Coefficient choisi" className="w-12 text-center text-xl font-extrabold tabular-nums">{formatScoreFr(current)}</output>
        <Button type="button" variant="outline" className={stepperClass} aria-label="Augmenter le coefficient" disabled={disabled || current >= SPONTANEOUS_MAX} onClick={() => step(0.5)}><Plus aria-hidden="true" /></Button>
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">Elle compte dans la moyenne de la matière comme un devoir de ce coefficient.</p>
    </SheetCard>
  )
}

/** « Autre » ouvre la saisie libre (demi-points compris) et les boutons − / +. */
export function PointsCard({ points, custom, disabled, onChange }: {
  points: string
  custom: boolean
  disabled: boolean
  onChange: (points: string, custom: boolean) => void
}) {
  const parsed = parsePoints(points)
  const tone = parsed === null ? "text-muted-foreground" : parsed > 0 ? "text-success-soft-foreground" : "text-danger-strong"
  const unit = parsed !== null && Math.abs(parsed) >= 2 ? "points" : "point"
  const signed = parsed === null ? "–" : `${parsed > 0 ? "+" : "−"}${toFrenchDecimal(Math.abs(parsed))}`
  const step = (delta: number) => {
    let next = (parsed ?? 0) + delta
    if (next === 0) next += delta
    onChange(toFrenchDecimal(Math.max(-SPONTANEOUS_MAX, Math.min(SPONTANEOUS_MAX, next))), true)
  }
  const choiceClass = (active: boolean) => cn(
    "h-[3.25rem] rounded-field bg-card px-1 text-base font-extrabold tabular-nums",
    active && "border-2 border-primary bg-info-tint",
  )
  return (
    <SheetCard titleId="spontaneous-points-title" title="Points">
      <div className="flex items-center justify-center gap-3">
        {custom ? <Button type="button" variant="outline" className={stepperClass} aria-label="Retirer un point" disabled={disabled} onClick={() => step(-1)}><Minus aria-hidden="true" /></Button> : null}
        <div className={cn("flex min-w-0 flex-1 items-baseline justify-center gap-1", tone)}>
          {custom ? (
            <Input
              aria-labelledby="spontaneous-points-title"
              aria-invalid={parsed === null}
              inputMode="decimal"
              autoComplete="off"
              disabled={disabled}
              className="h-14 w-24 rounded-field text-center text-[2rem] font-extrabold tabular-nums md:text-[2rem]"
              value={points}
              onChange={(event) => onChange(event.target.value, true)}
            />
          ) : (
            <output aria-label="Points choisis" className="text-[2.75rem] font-extrabold leading-none tabular-nums">{signed}</output>
          )}
          <span className="text-base font-bold text-muted-foreground">{unit}</span>
        </div>
        {custom ? <Button type="button" variant="outline" className={stepperClass} aria-label="Ajouter un point" disabled={disabled} onClick={() => step(1)}><Plus aria-hidden="true" /></Button> : null}
      </div>
      <div role="group" aria-label="Raccourcis de points" className="grid grid-cols-5 gap-2">
        {QUICK_POINTS.map((value) => {
          const active = !custom && parsed === value
          return (
            <Button
              key={value}
              type="button"
              variant="outline"
              aria-pressed={active}
              disabled={disabled}
              className={cn(choiceClass(active), value > 0 ? "text-success-soft-foreground hover:text-success-soft-foreground" : "text-danger-strong hover:text-danger-strong")}
              onClick={() => onChange(String(value), false)}
            >
              {value > 0 ? `+${value}` : `−${Math.abs(value)}`}
            </Button>
          )
        })}
        <Button type="button" variant="outline" aria-pressed={custom} disabled={disabled} className={cn(choiceClass(custom), "text-sm")} onClick={() => onChange(points, true)}>Autre</Button>
      </div>
      {custom && parsed === null
        ? <FieldError>Entre −20 et +20, différent de 0.</FieldError>
        : <p className="text-[0.8125rem] text-muted-foreground">{POINTS_HELP}</p>}
    </SheetCard>
  )
}

export function TargetCard({ status, choice, upcoming, past, pastEvaluationId, disabled, onChoice, onPast, onRetry }: {
  status: "loading" | "error" | "ready"
  choice: BonusChoice
  upcoming: EvaluationWithGrades | null
  past: EvaluationWithGrades[]
  pastEvaluationId: string
  disabled: boolean
  onChoice: (choice: BonusTarget) => void
  onPast: (evaluationId: string) => void
  onRetry: () => void
}) {
  return (
    <SheetCard titleId="spontaneous-target-title" title="S’applique à">
      {status === "loading" ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Chargement des devoirs…</span>
          <Skeleton className="h-14 w-full rounded-field bg-muted" />
          <Skeleton className="h-14 w-full rounded-field bg-muted" />
        </div>
      ) : status === "error" ? (
        <div className="space-y-2">
          <FieldError>Impossible de charger les devoirs.</FieldError>
          <Button type="button" variant="outline" className="h-[3rem] w-full rounded-field" onClick={onRetry}>Réessayer</Button>
        </div>
      ) : choice === "later" ? (
        <div className="flex items-start gap-3 rounded-field bg-warning-soft p-3.5 text-warning-strong">
          <CalendarDays aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="text-sm font-bold">À rattacher plus tard</p>
            <p className="text-[0.8125rem]">Aucun devoir passé ni programmé. Vous rattacherez ces points à l’évaluation souhaitée.</p>
          </div>
        </div>
      ) : (
        <>
          <RadioGroup aria-labelledby="spontaneous-target-title" value={choice} onValueChange={(value) => onChoice(value as BonusTarget)} disabled={disabled}>
            <RadioCard
              id="spontaneous-target-next"
              value="next"
              checked={choice === "next"}
              disabled={!upcoming}
              title="Prochain devoir"
              description={upcoming ? `« ${upcoming.label} » du ${formatDay(upcoming.evaluationDate)}` : "Aucun devoir programmé."}
            />
            <RadioCard
              id="spontaneous-target-previous"
              value="previous"
              checked={choice === "previous"}
              disabled={past.length === 0}
              title="Un devoir passé"
              description={past.length === 0 ? "Aucun devoir passé dans cette période." : `${past.length} devoir${past.length > 1 ? "s" : ""} de cette période`}
            />
          </RadioGroup>
          {choice === "previous" ? (
            <div className="space-y-1.5">
              <Label htmlFor="spontaneous-past" className="text-sm font-bold">Devoir concerné</Label>
              <Select value={pastEvaluationId} onValueChange={onPast} disabled={disabled}>
                <SelectTrigger id="spontaneous-past" className="h-[3.25rem] rounded-field bg-card px-3.5 text-sm font-semibold">
                  <SelectValue placeholder="Sélectionner un devoir" />
                </SelectTrigger>
                <SelectContent>
                  {past.map((evaluation) => (
                    <SelectItem key={evaluation.id} value={evaluation.id} className="min-h-[2.75rem]">
                      {[evaluation.label, formatDay(evaluation.evaluationDate)].filter(Boolean).join(" · ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </>
      )}
    </SheetCard>
  )
}

/** Motifs en un geste ; « Autre motif » garde la possibilité d'écrire le sien (obligatoire dans les deux cas). */
export function ReasonCard({ mode, reason, custom, disabled, onChange }: {
  mode: SpontaneousMode
  reason: string
  custom: boolean
  disabled: boolean
  onChange: (reason: string, custom: boolean) => void
}) {
  const pill = (active: boolean) => cn(
    "h-auto min-h-[2.75rem] whitespace-normal rounded-full bg-card px-4 text-[0.8125rem] font-bold",
    active && "border-2 border-primary bg-info-tint",
  )
  return (
    <SheetCard titleId="spontaneous-reason-title" title="Justificatif">
      <div role="group" aria-labelledby="spontaneous-reason-title" className="flex flex-wrap gap-2">
        {REASON_SUGGESTIONS[mode].map((suggestion) => {
          const active = !custom && reason === suggestion
          return (
            <Button key={suggestion} type="button" variant="outline" aria-pressed={active} disabled={disabled} className={pill(active)} onClick={() => onChange(suggestion, false)}>
              {active ? <Check aria-hidden="true" /> : null}{suggestion}
            </Button>
          )
        })}
        <Button type="button" variant="outline" aria-pressed={custom} disabled={disabled} className={cn(pill(custom), !custom && "border-dashed")} onClick={() => onChange(custom ? reason : "", true)}>
          {custom ? <Check aria-hidden="true" /> : null}Autre motif
        </Button>
      </div>
      {custom ? (
        <div className="space-y-1.5">
          <Input
            aria-label="Motif"
            className="h-[3.25rem] rounded-field"
            disabled={disabled}
            maxLength={2000}
            placeholder="Écrivez le motif"
            value={reason}
            onChange={(event) => onChange(event.target.value, true)}
          />
          <p className="text-[0.8125rem] text-muted-foreground">Le parent voit ce justificatif.</p>
        </div>
      ) : null}
    </SheetCard>
  )
}
