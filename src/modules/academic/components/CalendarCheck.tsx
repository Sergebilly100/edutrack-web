import { CalendarCheck2 } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import type { GradingPeriod, SchoolYear } from "@/modules/academic/academic.api"
import { Spinner } from "@/shared/components/Spinner"
import { formatAcademicDate } from "@/shared/lib/academic-calendar"

type CalendarCheckProps = {
  year: SchoolYear
  periods: GradingPeriod[]
  pending: boolean
  onConfirm: () => void
}

/** Les dates sont proposées automatiquement à l'ouverture de l'année : la direction doit les valider. */
export function CalendarCheck({ year, periods, pending, onConfirm }: CalendarCheckProps) {
  const expected = year.gradingPeriodType === "semester" ? 2 : 3
  const complete = periods.length >= expected
  const sorted = [...periods].sort((a, b) => a.orderIndex - b.orderIndex)
  return (
    <Alert variant="warning" data-testid="calendar-check">
      <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
      <div className="space-y-2">
        <AlertTitle>Vérifiez les dates de l’année {year.label}</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>Ces dates ont été proposées automatiquement et peuvent ne pas correspondre à votre calendrier. Elles pilotent la saisie des notes, les bulletins et les décisions de fin d’année.</p>
          <ul className="list-disc space-y-1 pl-5">
            {sorted.map((period) => (
              <li key={period.id}>{period.label} : début {formatAcademicDate(period.startDate)}, revue {formatAcademicDate(period.reviewStartDate)}, fin {formatAcademicDate(period.endDate)}</li>
            ))}
            <li>Ouverture des décisions de fin d’année : {formatAcademicDate(year.endOfYearReviewStartDate)}</li>
          </ul>
          <p>{complete ? "Si besoin, corrigez-les avec « Modifier les dates » ci-dessous, puis confirmez." : `Ajoutez d’abord les ${expected} périodes de l’année ci-dessous.`}</p>
        </AlertDescription>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" className="min-h-12 w-full sm:w-auto" disabled={!complete || pending}>
              {pending ? <Spinner size="sm" className="mr-2" /> : null}Confirmer ces dates
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirmer le calendrier {year.label} ?</AlertDialogTitle>
              <AlertDialogDescription>Vous confirmez avoir vérifié les dates des périodes et l’ouverture des décisions de fin d’année. Elles resteront modifiables tant que les bulletins concernés ne sont pas générés.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-12">Revoir les dates</AlertDialogCancel>
              <AlertDialogAction className="min-h-12" onClick={onConfirm}>Oui, les dates sont bonnes</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Alert>
  )
}
