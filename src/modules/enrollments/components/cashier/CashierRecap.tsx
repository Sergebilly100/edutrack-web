import { Check } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { SchoolYearEndWarning } from "@/modules/subscriptions/components/SchoolYearEndWarning"
import { formatFcfa } from "@/shared/utils/formatting"
import type { EnrollmentPaymentSummary } from "../../enrollments.api"
import { formatAmount, remainingTuitionAfterPayment } from "../../cash-payment.helpers"

export type CashierRecapInput = {
  /** Montant saisi, ou null tant que le champ est vide. */
  amount: number | null
  maximum: number
  amountIsValid: boolean
  receiptIsValid: boolean
  canSubmit: boolean
}

const Line = ({ label, value, className }: { label: string; value: string; className?: string }) => (
  <div className={cn("flex items-baseline justify-between gap-4 text-sm", className)}>
    <span className="min-w-0 text-muted-foreground">{label}</span>
    <span className="shrink-0 font-bold tabular-nums">{value}</span>
  </div>
)

const CheckLine = ({ done, label }: { done: boolean; label: string }) => (
  <li className={cn("flex items-center gap-3 text-sm", done ? "font-medium text-success-soft-foreground" : "text-muted-foreground")}>
    <span aria-hidden="true" className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full", done ? "bg-status-present text-white" : "bg-neutral-soft")}>
      {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
    </span>
    {label}
    <span className="sr-only">{done ? " : oui" : " : pas encore"}</span>
  </li>
)

export function CashierRecap({ summary, input }: { summary: EnrollmentPaymentSummary; input: CashierRecapInput | null }) {
  const { parentAlerts, minimumToConfirm } = summary
  const alertsAmount = parentAlerts.required ? parentAlerts.amountFcfa : 0
  const amount = input?.amount ?? null
  const missing = amount !== null && amount < minimumToConfirm ? minimumToConfirm - amount : 0
  const excess = amount !== null && input !== null && amount > input.maximum ? amount - input.maximum : 0
  const outOfRange = amount !== null && input !== null && !input.amountIsValid
  return (
    <div className="space-y-4" aria-live="polite">
      <section aria-label="Reste de scolarité" className="rounded-card bg-primary p-6 text-primary-foreground">
        <p className="text-sm font-medium">Reste de scolarité</p>
        <p className="mt-1 break-words text-4xl font-extrabold tabular-nums">
          {formatAmount(summary.amountDue)} <span className="text-lg">FCFA</span>
        </p>
        <p className="mt-1 text-sm">Scolarité totale : {formatFcfa(summary.totalDue)}</p>
        {summary.confirmedPaid > 0 ? <p className="text-sm">{formatFcfa(summary.confirmedPaid)} déjà versés</p> : null}
      </section>

      {summary.enrollment.status !== "confirmed" ? (
        <Card className="space-y-3 rounded-card p-6 shadow-card">
          <h2 className="text-[1.0625rem] font-extrabold">Minimum à encaisser pour confirmer</h2>
          <Line
            label={summary.customMinimumAmount != null ? "Minimum accordé avec la remise ou l’échéancier" : "Première échéance de scolarité"}
            value={formatFcfa(summary.firstTuitionInstallment)}
          />
          {parentAlerts.required ? <Line label={`Alertes Parents (${parentAlerts.durationMonths} mois)`} value={formatFcfa(alertsAmount)} /> : null}
          <div className="flex items-baseline justify-between gap-4 border-t pt-3 text-sm font-extrabold">
            <span>Total minimum</span><span className="tabular-nums">{formatFcfa(minimumToConfirm)}</span>
          </div>

          {amount !== null && input ? (
            <div className="space-y-2 border-t pt-3">
              <div className={cn("flex items-baseline justify-between gap-4", outOfRange && "text-danger-strong")}>
                <span className={cn("text-sm", !outOfRange && "text-muted-foreground")}>Montant reçu</span>
                <span className="break-all text-xl font-extrabold tabular-nums">{formatFcfa(amount)}</span>
              </div>
              {missing > 0 ? <p className="text-sm font-bold text-danger-strong">Il manque {formatFcfa(missing)} pour atteindre le minimum.</p> : null}
              {excess > 0 ? <p className="text-sm font-bold text-danger-strong">Il dépasse le maximum de {formatFcfa(excess)}.</p> : null}
              {input.amountIsValid ? (
                <>
                  <Line label="Reste de scolarité après ce paiement" value={formatFcfa(remainingTuitionAfterPayment(amount, summary.amountDue, alertsAmount))} />
                  {alertsAmount > 0 ? <p className="text-xs text-muted-foreground">Estimation après déduction des alertes parents ({formatFcfa(alertsAmount)}).</p> : null}
                </>
              ) : null}
            </div>
          ) : null}

          {parentAlerts.required ? (
            <SchoolYearEndWarning endsAt={parentAlerts.endsAt} schoolYearEndDate={parentAlerts.schoolYearEndDate} schoolYearLabel={summary.enrollment.schoolYearLabel} />
          ) : null}
          {parentAlerts.required && parentAlerts.parentContactMissing ? (
            <Alert variant="error">
              <AlertDescription>
                Le service Alertes Parents est obligatoire, mais le parent titulaire ou son numéro valide manque dans la fiche élève. Complétez les coordonnées du parent avant de confirmer l’inscription.
              </AlertDescription>
            </Alert>
          ) : null}
        </Card>
      ) : null}

      {input ? (
        <Card className="rounded-card p-6 shadow-card">
          <ul id="cashier-checks" aria-label="Vérifications avant confirmation" className="space-y-3">
            <CheckLine done={input.amountIsValid} label="Montant dans la plage autorisée" />
            <CheckLine done={input.receiptIsValid} label="Référence du reçu renseignée" />
            <CheckLine done={input.canSubmit} label="Prêt à confirmer" />
          </ul>
        </Card>
      ) : null}
    </div>
  )
}
