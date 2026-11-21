import { Info, TriangleAlert } from "lucide-react"
import { Link } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { formatHoursCount } from "@/modules/salaries/salaries.helpers"

type Props = {
  /** Contrat du professeur concerné : change le sens de l'alerte. */
  teacherType: "vacataire" | "permanent"
  sessions: number
  hours: number
  /** Lien vers « Validation des horaires » (permission validations.view). */
  canOpenValidations: boolean
}

const sessionsLabel = (count: number) => `${count} cours`

/**
 * Prévient, au moment de marquer payé, que des heures attendent encore une décision
 * de la direction.
 * - vacataire : ces heures ne sont pas dans le montant ; validées plus tard, elles
 *   deviendront un complément à payer ;
 * - permanent : salaire fixe, le paiement ne change pas ; seule l'assiduité en tient compte.
 */
export function HoursAwaitingNotice({ teacherType, sessions, hours, canOpenValidations }: Props) {
  if (sessions <= 0) return null
  const isPermanent = teacherType === "permanent"
  return (
    <div
      role="status"
      className={
        isPermanent
          ? "flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100"
          : "flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
      }
    >
      {isPermanent ? <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 space-y-2">
        <p className="font-medium">
          {sessionsLabel(sessions)} ({formatHoursCount(hours)}) attend{sessions > 1 ? "ent" : ""} une validation d'heures.
        </p>
        <p>
          {isPermanent
            ? "Salaire fixe : ce paiement ne change pas. Ces heures n'influencent que l'heure réelle présentée et l'assiduité."
            : "Ces heures ne sont pas dans ce montant. Si vous payez maintenant, elles s'ajouteront comme un complément à payer une fois validées."}
        </p>
        {canOpenValidations ? (
          <Button asChild variant="outline" size="sm" className="min-h-12 bg-white dark:bg-transparent">
            <Link to="/validations">Traiter les heures à valider</Link>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
