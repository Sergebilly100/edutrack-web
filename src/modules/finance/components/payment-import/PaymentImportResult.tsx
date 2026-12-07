import { Link } from "react-router-dom"
import { CheckCircle2, FileSpreadsheet } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { adaptStudentWording } from "@/shared/utils/student-label"
import { FINANCE_PATHS } from "../../finance.routes"
import { RejectedRowsList } from "./PaymentImportReview"

export type PaymentImportOutcome = {
  fileName: string
  createdCount: number
  totalRows: number
  errors: Array<{ rowNumber: number; reason: string }>
}

type PaymentImportResultProps = {
  outcome: PaymentImportOutcome
  canViewHistory: boolean
  onRestart: () => void
}

/** Compte rendu après l'import : ce qui a été enregistré, ce qui ne l'a pas été et pourquoi. */
export function PaymentImportResult({ outcome, canViewHistory, onRestart }: PaymentImportResultProps) {
  const studentLabels = useStudentLabels()
  const { createdCount, errors } = outcome
  return (
    <section aria-labelledby="payment-import-result" className="space-y-5 rounded-lg border bg-card p-4 shadow-sm animate-in fade-in duration-300 sm:p-5">
      <div className="flex items-start gap-3" role="status">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
          <CheckCircle2 className="h-6 w-6" />
        </span>
        <div className="min-w-0 space-y-1">
          <h3 id="payment-import-result" className="text-lg font-semibold">
            {createdCount} paiement{createdCount > 1 ? "s" : ""} importé{createdCount > 1 ? "s" : ""}
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <FileSpreadsheet className="h-4 w-4" />
            <span className="break-all">{outcome.fileName}</span>
            <span>· {outcome.totalRows} ligne{outcome.totalRows > 1 ? "s" : ""} lue{outcome.totalRows > 1 ? "s" : ""}</span>
          </p>
          <p className="text-sm">Chaque paiement a reçu son numéro de reçu et apparaît dans l’historique et le journal de caisse.</p>
        </div>
      </div>
      {errors.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-danger-strong">
            {errors.length} ligne{errors.length > 1 ? "s" : ""} non importée{errors.length > 1 ? "s" : ""}
          </h4>
          <RejectedRowsList rows={errors.map((error) => ({ ...error, reason: adaptStudentWording(error.reason, studentLabels) }))} />
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="min-h-12" onClick={onRestart}>Importer un autre fichier</Button>
        {canViewHistory ? (
          <Button asChild variant="outline" className="min-h-12">
            <Link to={FINANCE_PATHS.history}>Voir l’historique des paiements</Link>
          </Button>
        ) : null}
      </div>
    </section>
  )
}
