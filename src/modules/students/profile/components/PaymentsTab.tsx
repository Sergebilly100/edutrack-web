import { useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Ban, CalendarClock, Check, CircleAlert, Receipt, Wallet, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import {
  getStudentTuitionSchedule, listTuitionPlans, requestPaymentReceipt,
  type FinancialStatus, type TuitionScheduleStep,
} from "@/modules/finance/finance.api"
import { listClasses } from "@/modules/academic/academic.api"
import { TabSkeleton, ToneBadge, type Tone } from "@/modules/students/profile/components/profile-shared"
import {
  computeInstallments, formatShortDate, paymentMethodLabel, percent, todayIso, type InstallmentStatus,
} from "@/modules/students/profile/profile.helpers"
import { useYearPayments } from "@/modules/students/profile/profile.queries"
import { ChangeHistory } from "@/modules/finance/components/ChangeHistory"
import { EmptyState } from "@/shared/components/EmptyState"
import { StateDot } from "@/shared/components/form-screen/StateDot"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { formatFcfa } from "@/shared/utils/formatting"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

/** Paiements affichés d'emblée (les plus récents). */
const PAYMENTS_PREVIEW_COUNT = 6

const INSTALLMENT_BADGE: Record<InstallmentStatus, { tone: Tone; label: string }> = {
  paid: { tone: "success", label: "Payé" },
  late: { tone: "danger", label: "En retard" },
  upcoming: { tone: "neutral", label: "À venir" },
}

/** Montants de l'année ; discountAmount null = remise inconnue (archives sans le détail) : Tarif et Remise sont alors masqués. */
export type PaymentsFinance = Pick<FinancialStatus, "totalDue" | "confirmedPaid" | "remainingDue"> & { discountAmount: number | null }

type PaymentsTabProps = {
  studentId: string
  classId: string | null
  schoolYearId: string
  schoolYearLabel: string
  finance: PaymentsFinance | undefined
  financeLoading: boolean
  financeError: boolean
  onRetryFinance: () => void
  /** Échéances : réservées à ceux qui peuvent consulter les plans de scolarité. */
  canViewTuition: boolean
}

/** Échéances du plan de la classe, ou de l'échéancier négocié s'il existe. */
function useInstallmentSource(input: { studentId: string; classId: string | null; schoolYearId: string; enabled: boolean }) {
  const scheduleQuery = useQuery({
    queryKey: ["students", input.studentId, "tuition-schedule", input.schoolYearId],
    queryFn: () => getStudentTuitionSchedule(input.studentId, input.schoolYearId),
    enabled: input.enabled,
  })
  const needsPlan = input.enabled && scheduleQuery.isSuccess && scheduleQuery.data.agreement === null
  const classesQuery = useQuery({
    queryKey: ["students", "profile", "classes", input.schoolYearId],
    queryFn: () => listClasses(input.schoolYearId),
    enabled: needsPlan,
    staleTime: 5 * 60_000,
  })
  const plansQuery = useQuery({
    queryKey: ["students", "profile", "tuition-plans", input.schoolYearId],
    queryFn: () => listTuitionPlans(input.schoolYearId),
    enabled: needsPlan,
    staleTime: 5 * 60_000,
  })

  const agreement = scheduleQuery.data?.agreement ?? null
  const levelId = classesQuery.data?.classes.find((item) => item.id === input.classId)?.level.id
  const plan = plansQuery.data?.find((item) => item.levelId === levelId)
  const steps: TuitionScheduleStep[] | null = agreement ? agreement.scheduleSteps : needsPlan ? (plan?.scheduleSteps ?? null) : null
  const isLoading = scheduleQuery.isLoading || (needsPlan && (classesQuery.isLoading || plansQuery.isLoading))
  const isError = scheduleQuery.isError
  return { schedule: scheduleQuery.data, agreement, steps, isLoading, isError, refetch: () => void scheduleQuery.refetch() }
}

const describeAgreement = (steps: readonly TuitionScheduleStep[]): string => {
  const amounts = steps.map((step, index) => Math.round((step.cumulativeAmountExpected - (steps[index - 1]?.cumulativeAmountExpected ?? 0)) * 100) / 100)
  const same = amounts.every((amount) => amount === amounts[0])
  return same && amounts.length > 0
    ? `${amounts.length} versement${amounts.length > 1 ? "s" : ""} de ${formatFcfa(amounts[0])}`
    : `${amounts.length} versement${amounts.length > 1 ? "s" : ""}`
}

/** Carte à en-tête (icône, titre), corps et pied grisé facultatif. */
function PaymentCard({ icon: Icon, title, subtitle, actions, footer, children }: {
  icon: LucideIcon
  title: string
  subtitle?: string
  actions?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="overflow-hidden rounded-md shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h3 className="text-[1.0625rem] font-semibold">{title}</h3>
            {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
        </div>
        {actions}
      </header>
      <div className="space-y-4 p-4 sm:p-5">{children}</div>
      {footer ? <div className="border-t bg-muted/40 px-4 py-3 sm:px-5">{footer}</div> : null}
    </Card>
  )
}

function AmountBox({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("rounded-md border bg-muted/40 p-4", className)}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

/** Pastille d'une échéance : cochée si payée, « ! » si en retard, bleue pour la prochaine, grise ensuite. */
function InstallmentDot({ status, isNext }: { status: InstallmentStatus; isNext: boolean }) {
  if (status === "upcoming" && isNext) {
    return <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><CalendarClock className="h-3.5 w-3.5" /></span>
  }
  return <StateDot state={status === "paid" ? "done" : status === "late" ? "warning" : "idle"} className="h-6 w-6" />
}

export function PaymentsTab({ studentId, classId, schoolYearId, schoolYearLabel, finance, financeLoading, financeError, onRetryFinance, canViewTuition }: PaymentsTabProps) {
  const studentLabels = useStudentLabels()
  const paymentsQuery = useYearPayments(studentId, schoolYearId, true)
  const [showAllPayments, setShowAllPayments] = useState(false)
  const source = useInstallmentSource({ studentId, classId, schoolYearId, enabled: canViewTuition })
  const receipt = usePdfExportJob({ fallbackFileName: "recu-paiement.pdf", startedMessage: "Le reçu est en cours de préparation.", successMessage: "Reçu téléchargé", errorMessage: "Impossible de générer le reçu." })

  const installments = useMemo(
    () => (source.steps && source.schedule
      ? computeInstallments({ steps: source.steps, confirmedPaid: source.schedule.confirmedPaid, tuitionDue: source.schedule.totalTuitionAmount, today: todayIso() })
      : []),
    [source.steps, source.schedule],
  )

  const nextInstallment = installments.find((installment) => installment.status === "upcoming")

  if (paymentsQuery.isLoading || financeLoading) return <TabSkeleton rows={4} />
  if (paymentsQuery.isError) return <QueryErrorState title="Paiements indisponibles" message={`Impossible de charger les paiements de ${schoolYearLabel}.`} onRetry={() => void paymentsQuery.refetch()} isRetrying={paymentsQuery.isFetching} />
  if (financeError || !finance) {
    return <QueryErrorState title="Compte de scolarité indisponible" message="Impossible de charger la situation financière de l’année." onRetry={onRetryFinance} />
  }

  const payments = [...(paymentsQuery.data ?? [])].sort((left, right) => right.paymentDate.localeCompare(left.paymentDate) || right.createdAt.localeCompare(left.createdAt))
  const { visible: visiblePayments, hiddenCount: hiddenPayments } = previewItems(payments, showAllPayments, PAYMENTS_PREVIEW_COUNT)
  const confirmedPayments = payments.filter((payment) => payment.status === "confirmed")
  const discount = finance.discountAmount ?? 0
  const hasDiscount = discount > 0
  const tariff = finance.totalDue + discount
  const ratio = percent(finance.confirmedPaid, finance.totalDue)
  const lateInstallments = installments.filter((installment) => installment.status === "late")
  const lateAmount = lateInstallments.reduce((sum, installment) => sum + installment.amount - installment.paid, 0)
  const confirmedTotal = confirmedPayments.reduce((sum, payment) => sum + payment.amount, 0)

  return (
    <div className={cn("grid items-start gap-4", canViewTuition && "lg:grid-cols-[minmax(0,1fr)_30rem]")}>
      <div className="min-w-0 space-y-4">
        <PaymentCard
          icon={Wallet}
          title={`Compte de scolarité · ${schoolYearLabel}`}
          // Remises et échéanciers négociés : qui les a décidés et quand (décision du 16/11).
          footer={<ChangeHistory subject={{ subject: "student", studentId, schoolYearId }} label={`Ajustements des frais · ${schoolYearLabel}`} />}
        >
          {hasDiscount || source.agreement ? (
            <div className="flex flex-wrap gap-2">
              {hasDiscount ? <ToneBadge tone="info" className="rounded-md">Remise accordée : −{formatFcfa(discount)}</ToneBadge> : null}
              {source.agreement ? <ToneBadge tone="info" className="rounded-md">Échéancier négocié : {describeAgreement(source.agreement.scheduleSteps)}</ToneBadge> : null}
            </div>
          ) : null}

          {lateInstallments.length > 0 ? (
            <div role="status" className="flex gap-3 rounded-md border border-warning-border bg-warning-soft p-4 text-sm text-warning-strong">
              <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <p><strong>{lateInstallments.length} échéance{lateInstallments.length > 1 ? "s" : ""} en retard</strong> : {formatFcfa(lateAmount)} à régler.</p>
            </div>
          ) : null}

          <dl className="grid gap-3 sm:grid-cols-3">
            <AmountBox label="Dû" value={formatFcfa(finance.totalDue)} />
            <AmountBox label="Payé" value={formatFcfa(finance.confirmedPaid)} />
            <AmountBox label="Reste sur l’année" value={formatFcfa(finance.remainingDue)} className="border-info-border bg-brand-tint" />
          </dl>
          {hasDiscount ? (
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <div className="flex gap-2"><dt className="text-muted-foreground">Tarif</dt><dd className="font-semibold tabular-nums">{formatFcfa(tariff)}</dd></div>
              <div className="flex gap-2"><dt className="text-muted-foreground">Remise</dt><dd className="font-semibold tabular-nums">−{formatFcfa(discount)}</dd></div>
            </dl>
          ) : null}
          <div>
            <p className="text-sm text-muted-foreground">{ratio} % de la scolarité payée</p>
            <Progress value={ratio} className="mt-1.5 h-2.5" aria-label={`Scolarité payée à ${ratio} %`} />
          </div>
        </PaymentCard>

        <PaymentCard
          icon={Receipt}
          title="Paiements reçus"
          footer={confirmedPayments.length > 0 ? (
            <p className="text-sm text-muted-foreground">{confirmedPayments.length} paiement{confirmedPayments.length > 1 ? "s" : ""} confirmé{confirmedPayments.length > 1 ? "s" : ""} · <strong className="font-semibold text-foreground">{formatFcfa(confirmedTotal)}</strong></p>
          ) : undefined}
        >
          {payments.length === 0 ? (
            <EmptyState icon={Wallet} title="Aucun paiement enregistré" description={`Aucun paiement n’a encore été reçu pour ${schoolYearLabel}.`} classNameRendu="py-4" />
          ) : (
            <ul aria-label="Liste des paiements" className="space-y-3">
              {visiblePayments.map((payment) => {
                const confirmed = payment.status === "confirmed"
                return (
                  <li key={payment.id} className={cn("flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 p-4", !confirmed && "text-muted-foreground")}>
                    <span aria-hidden="true" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", confirmed ? "bg-success-soft text-success-soft-foreground" : "bg-neutral-soft")}>
                      {confirmed ? <Check className="h-5 w-5" /> : <Ban className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1 basis-40">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold tabular-nums">{formatFcfa(payment.amount)}</p>
                        <ToneBadge tone={confirmed ? "success" : "neutral"} className="rounded-md">{confirmed ? "Confirmé" : "Annulé"}</ToneBadge>
                      </div>
                      <p className="flex flex-wrap gap-x-1.5 break-all text-sm text-muted-foreground">
                        <span>{formatShortDate(payment.paymentDate)}</span><span aria-hidden="true">·</span>
                        <span>{paymentMethodLabel(payment.method)}</span><span aria-hidden="true">·</span>
                        <span>{payment.providerReference ?? payment.schoolReceiptReference ?? payment.receiptNumber}</span>
                      </p>
                      {payment.cancellationReason ? <p className="text-xs">Motif : {payment.cancellationReason}</p> : null}
                    </div>
                    {confirmed ? (
                      <Button type="button" variant="outline" className="min-h-12 rounded-md" disabled={receipt.isRunning} onClick={() => void receipt.launch(() => requestPaymentReceipt(payment.id))}>Reçu PDF</Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
          <ShowAllButton showAll={showAllPayments} hiddenCount={hiddenPayments} onToggle={() => setShowAllPayments((current) => !current)} />
        </PaymentCard>
      </div>

      {canViewTuition ? (
        <PaymentCard
          icon={CalendarClock}
          title="Échéances"
          subtitle={source.agreement ? `Échéancier négocié pour cet ${studentLabels.singularLower} : il remplace le plan de la classe.` : "Plan de la classe"}
          footer={nextInstallment ? (
            <p className="text-sm text-muted-foreground">Prochaine échéance : <strong className="font-semibold text-foreground">{formatShortDate(nextInstallment.dueDate)}</strong> · {formatFcfa(nextInstallment.amount - nextInstallment.paid)}</p>
          ) : undefined}
        >
          {source.isLoading ? <TabSkeleton rows={2} /> : source.isError ? (
            <QueryErrorState title="Échéances indisponibles" message="Impossible de charger le plan de paiement." onRetry={source.refetch} />
          ) : installments.length === 0 ? (
            <EmptyState title="Aucune échéance définie" description="Le plan de scolarité de ce niveau n’a pas d’échéancier." classNameRendu="py-4" />
          ) : (
            <ol aria-label="Suivi des échéances" className="space-y-4">
              {installments.map((installment) => (
                <li key={installment.dueDate} className="flex gap-3">
                  <InstallmentDot status={installment.status} isNext={installment.index === nextInstallment?.index} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Versement {installment.index}</p>
                      <ToneBadge tone={INSTALLMENT_BADGE[installment.status].tone} className="whitespace-nowrap rounded-md">{INSTALLMENT_BADGE[installment.status].label}</ToneBadge>
                    </div>
                    <p className="text-sm tabular-nums">{formatFcfa(installment.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      Date limite : {formatShortDate(installment.dueDate)}{installment.status === "late" ? ` · depuis ${installment.daysLate} j` : ""}
                    </p>
                    {installment.status !== "paid" && installment.paid > 0 ? <p className="text-xs text-muted-foreground">payé {formatFcfa(installment.paid)} · reste {formatFcfa(installment.amount - installment.paid)}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </PaymentCard>
      ) : null}
    </div>
  )
}
