import { AlertTriangle } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { cn } from "@/lib/utils"

const formatDate = (isoDate: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${isoDate}T00:00:00.000Z`))

/** Vrai si l'abonnement se termine après la fin de l'année scolaire (dates civiles AAAA-MM-JJ). */
export const endsAfterSchoolYear = (endsAt: string | null | undefined, schoolYearEndDate: string | null | undefined): boolean =>
  Boolean(endsAt && schoolYearEndDate && endsAt > schoolYearEndDate)

/**
 * Décision de Serge (16/11) : un abonnement pris en cours de mois peut dépasser la fin de l'année
 * scolaire ; on le signale au moment de la création, sans bloquer.
 */
export function SchoolYearEndWarning({ endsAt, schoolYearEndDate, schoolYearLabel, className }: {
  endsAt: string | null | undefined
  schoolYearEndDate: string | null | undefined
  schoolYearLabel?: string | null
  className?: string
}) {
  if (!endsAfterSchoolYear(endsAt, schoolYearEndDate)) return null
  return (
    <Alert className={cn("border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100", className)}>
      <AlertTriangle className="h-4 w-4 !text-amber-700" />
      <AlertDescription>
        L’abonnement se terminera le {formatDate(endsAt as string)}, après la fin de l’année scolaire
        {schoolYearLabel ? ` ${schoolYearLabel}` : ""} ({formatDate(schoolYearEndDate as string)}).
        Les alertes resteront envoyées jusqu’à cette date.
      </AlertDescription>
    </Alert>
  )
}
