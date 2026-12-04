import { useState } from "react"
import { LockKeyhole } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { GradingPeriod, SchoolYear } from "@/modules/academic/academic.api"
import { dateHelp, dateKeys, dateLabels } from "@/modules/academic/components/period-date-fields"
import { Spinner } from "@/shared/components/Spinner"
import { formatAcademicDate, periodDateErrors, resolveCalendarDraft, type CalendarEdits, type PeriodDateValues } from "@/shared/lib/academic-calendar"

type CalendarEditorProps = {
  year: SchoolYear
  /** Triées par ordre. */
  periods: GradingPeriod[]
  currentPeriodId: string
  pending: boolean
  onCancel: () => void
  onSave: (periods: Array<PeriodDateValues & { id: string }>) => void
}

/** Toutes les périodes se corrigent ensemble, de la première à la dernière, puis s'enregistrent en une fois. */
export function CalendarEditor({ year, periods, currentPeriodId, pending, onCancel, onSave }: CalendarEditorProps) {
  const [edits, setEdits] = useState<CalendarEdits>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const locked = new Set(periods.filter((period) => period.hasGeneratedCards).map((period) => period.id))
  const draft = resolveCalendarDraft(periods, edits, locked)
  const changed = draft.map((period, index) => dateKeys.some((key) => period[key] !== periods[index]![key]))
  const errors = draft.map((period, index) => periodDateErrors(period, year, draft[index - 1]))
  // Un ancien écart entre deux périodes que personne ne touche ne bloque pas les autres corrections.
  const blocking = errors.some((error, index) => (changed[index] || changed[index - 1]) && Object.keys(error).length > 0)
  const dirty = changed.some(Boolean)
  const payload = () => draft.filter((_, index) => changed[index])
    .map(({ id, startDate, reviewStartDate, endDate }) => ({ id, startDate, reviewStartDate, endDate }))
  const currentChanged = draft.some((period, index) => changed[index] && period.id === currentPeriodId)
  const save = () => {
    if (!dirty || blocking) return
    if (currentChanged) setConfirmOpen(true)
    else onSave(payload())
  }
  const change = (id: string, key: keyof PeriodDateValues, value: string) =>
    setEdits((current) => ({ ...current, [id]: { ...current[id], [key]: value } }))

  return (
    <div className="space-y-4" data-testid="calendar-editor">
      <Alert variant="info" className="space-y-2">
        <AlertDescription className="space-y-1">
          <p><strong>Saisissez les dates de haut en bas</strong>, de la première période à la dernière, puis enregistrez une seule fois.</p>
          <p>Une période commence au plus tard le jour de l’arrêt des notes de la précédente : les deux se recouvrent, c’est normal. Quand vous déplacez un arrêt des notes, le début de la période suivante se recale tout seul.</p>
        </AlertDescription>
      </Alert>
      {draft.map((period, index) => {
        const isLocked = locked.has(period.id)
        const previous = draft[index - 1]
        const adjusted = edits[period.id]?.startDate === undefined && period.startDate !== periods[index]!.startDate
        return (
          <fieldset key={period.id} className="space-y-3 rounded-lg border p-4" disabled={isLocked || pending}>
            <legend className="flex items-center gap-2 px-1 font-semibold">
              {isLocked ? <LockKeyhole className="h-4 w-4" aria-hidden="true" /> : null}{period.label}
            </legend>
            {isLocked ? <p className="text-sm text-muted-foreground">Dates figées : les bulletins de cette période sont générés.</p> : null}
            <div className="grid gap-4 lg:grid-cols-3">
              {dateKeys.map((key) => {
                const fieldId = `${period.id}-${key}`
                const help = key === "startDate" && previous
                  ? `Au plus tard le ${formatAcademicDate(previous.reviewStartDate)} (arrêt des notes de ${previous.label}).`
                  : dateHelp[key]
                return (
                  <div key={key} className="space-y-2 text-sm">
                    <label htmlFor={fieldId} className="block font-medium">{dateLabels[key]}<span className="sr-only"> · {period.label}</span></label>
                    <Input id={fieldId} type="date" className="min-h-12" value={period[key]} aria-invalid={Boolean(errors[index]![key])} aria-describedby={`${fieldId}-help`} onChange={(event) => change(period.id, key, event.target.value)} />
                    <p id={`${fieldId}-help`} className="text-muted-foreground">{help}</p>
                    {key === "startDate" && adjusted ? <p role="status" className="text-blue-800 dark:text-blue-200">Recalé automatiquement (avant : {formatAcademicDate(periods[index]!.startDate)}).</p> : null}
                    {errors[index]![key] ? <p role="alert" className="text-destructive">{errors[index]![key]}</p> : null}
                  </div>
                )
              })}
            </div>
          </fieldset>
        )
      })}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="min-h-10" onClick={onCancel} disabled={pending}>Annuler</Button>
        <Button type="button" className="min-h-10" disabled={!dirty || blocking || pending} onClick={save}>
          {pending ? <><Spinner size="sm" className="mr-2" />Enregistrement…</> : "Enregistrer le calendrier"}
        </Button>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Modifier la période courante ?</AlertDialogTitle>
            <AlertDialogDescription>Les dates de la période en cours vont changer. Vérifiez leurs effets sur la revue et les bulletins avant de continuer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-10">Annuler</AlertDialogCancel>
            <AlertDialogAction className="min-h-10" onClick={() => onSave(payload())}>Confirmer l’enregistrement</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
