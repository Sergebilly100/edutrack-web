import { cn } from "@/lib/utils"
import { AlertBanner } from "@/shared/components/AlertBanner"

type WeekCoverageAlertProps = {
  nextWeekHasCoverage: boolean
  btnText: string
  canImport: boolean
  onNavigateToSchedule: () => void
}

export function WeekCoverageAlert({ nextWeekHasCoverage, onNavigateToSchedule , btnText, canImport }: WeekCoverageAlertProps) {
  if (nextWeekHasCoverage) {
    return null
  }

  return (
    <div data-testid="week-coverage-alert" data-tour="schedule-coverage">
      <AlertBanner
        type="warning"
        title="Semaine prochaine non configurée"
        message={cn("L'emploi du temps de la semaine prochaine n'est pas configuré.", canImport && "Veuillez importer l'emploi du temps afin d'assurer une couverture complète.")}
        action={canImport ? {
          label: btnText,
          onClick: onNavigateToSchedule,
        } : undefined}
      />
    </div>
  )
}
