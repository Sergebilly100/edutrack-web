import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { SchoolYearEndWarning } from "@/modules/subscriptions/components/SchoolYearEndWarning"
import { StateDot } from "@/shared/components/form-screen/StateDot"
import { formatFcfa } from "@/shared/utils/formatting"
import type { EnrollmentPaymentSummary } from "../../enrollments.api"
import { formatAmount, remainingTuitionAfterPayment, tariffBeforeAgreement, tuitionAgreementBadges } from "../../cash-payment.helpers"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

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
    <StateDot state={done ? "done" : "idle"} />
    {label}
    <span className="sr-only">{done ? " : oui" : " : pas encore"}</span>
  </li>
)

export function CashierRecap({ summary, input }: { summary: EnrollmentPaymentSummary; input: CashierRecapInput | null }) {
  const studentLabels = useStudentLabels()
  const { parentAlerts, minimumToConfirm } = summary
  const alertsAmount = parentAlerts.required ? parentAlerts.amountFcfa : 0
  const amount = input?.amount ?? null
  const missing = amount !== null && amount < minimumToConfirm ? minimumToConfirm - amount : 0
  const excess = amount !== null && input !== null && amount > input.maximum ? amount - input.maximum : 0
  const outOfRange = amount !== null && input !== null && !input.amountIsValid
  const badges = tuitionAgreementBadges(summary.tuitionAgreement)
  const tariff = tariffBeforeAgreement(summary.tuitionAgreement, summary.totalDue)
  return (
    <div className="space-y-4" aria-live="polite">
      <section aria-label="Reste de scolarité" className="rounded-md bg-primary p-6 text-primary-foreground">
        <p className="text-sm font-medium">Reste de scolarité</p>
        <p className="mt-1 break-words text-4xl font-semibold tabular-nums">
          {formatAmount(summary.amountDue)} <span className="text-lg">FCFA</span>
        </p>
        <p className="mt-1 text-sm">Scolarité totale : {formatFcfa(summary.totalDue)}</p>
        {tariff !== null ? <p className="text-sm">Tarif du niveau : <span className={cn(tariff > summary.totalDue && "line-through")}>{formatFcfa(tariff)}</span></p> : null}
        {summary.confirmedPaid > 0 ? <p className="text-sm">{formatFcfa(summary.confirmedPaid)} déjà versés</p> : null}
        {badges.length > 0 ? (
          <ul aria-label="Accords appliqués" className="mt-3 flex flex-wrap gap-2">
            {badges.map((label) => (
              <li key={label}><Badge variant="outline" className="rounded-md border-transparent bg-primary-foreground text-primary">{label}</Badge></li>
            ))}
          </ul>
        ) : null}
      </section>

      {summary.enrollment.status !== "confirmed" ? (
        <Card className="space-y-3 rounded-md p-6 shadow-card">
          <h2 className="text-[1.0625rem] font-semibold">Minimum à encaisser pour confirmer</h2>
          <Line
            label={summary.customMinimumAmount != null ? "Minimum accordé avec la remise ou l’échéancier" : "Première échéance de scolarité"}
            value={formatFcfa(summary.firstTuitionInstallment)}
          />
          {parentAlerts.required ? <Line label={`Alertes Parents (${parentAlerts.durationMonths} mois)`} value={formatFcfa(alertsAmount)} /> : null}
          <div className="flex items-baseline justify-between gap-4 border-t pt-3 text-sm font-semibold">
            <span>Total minimum</span><span className="tabular-nums">{formatFcfa(minimumToConfirm)}</span>
          </div>

          {amount !== null && input ? (
            <div className="space-y-2 border-t pt-3">
              <div className={cn("flex items-baseline justify-between gap-4", outOfRange && "text-danger-strong")}>
                <span className={cn("text-sm", !outOfRange && "text-muted-foreground")}>Montant reçu</span>
                <span className="break-all text-xl font-semibold tabular-nums">{formatFcfa(amount)}</span>
              </div>
              {missing > 0 ? <p className="text-sm font-bold text-danger-strong">Il manque {formatFcfa(missing)} pour atteindre le minimum.</p> : null}
              {excess > 0 ? <p className="text-sm font-bold text-danger-strong">Il dépasse le maximum de {formatFcfa(excess)}.</p> : null}
              {input.amountIsValid ? (
                <>
                  <Line label="Reste de scolarité après ce paiement" value={formatFcfa(remainingTuitionAfterPayment(amount, summary.amountDue, alertsAmount))} />
                  {alertsAmount > 0 ? <p className="text-xs text-muted-foreground !mt-4">Estimation après déduction des alertes parents ({formatFcfa(alertsAmount)}).</p> : null}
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
                Le service Alertes Parents est obligatoire, mais le parent titulaire ou son numéro valide manque dans la fiche {studentLabels.singularLower}. Complétez les coordonnées du parent avant de confirmer l’inscription.
              </AlertDescription>
            </Alert>
          ) : null}
        </Card>
      ) : null}

      {input ? (
        <Card className="rounded-md p-6 shadow-card">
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
