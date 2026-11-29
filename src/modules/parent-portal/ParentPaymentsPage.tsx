import { formatPaymentMoment, formatReceiptNumber } from "@/shared/utils/receipt"
import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertCircle, Check, CheckCircle2, Download, Loader2, ReceiptText, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { EmptyState } from "@/shared/components/EmptyState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { fetchParentSchoolConfig, listParentStudents } from "./parent.api"
import { ParentStudentSelector } from "./ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  PARENT_OUTLINE_BUTTON,
  ParentCard,
  ParentCardsSkeleton,
  ParentHeroFigure,
  ParentPageHeader,
  ParentPill,
} from "./ParentUi"
import { clampPercentage, computeOverdueAmount, formatAmountFr, formatFcfa } from "./parent.utils"
import {
  getParentFinancialStatus,
  getParentAccountStatement,
  requestParentPaymentReceipt,
  type FinancialStatus,
  type Payment,
} from "@/modules/finance/finance.api"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"

const methodLabels: Record<Payment["method"], string> = {
  cash: "Espèces",
  mobile_money: "Mobile Money",
  bank_transfer: "Virement",
}

const formatDate = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(value))

/** Dit clairement au parent s'il doit régler quelque chose maintenant, combien, et que faire. */
function FinancialStandingNotice({ status }: { status: FinancialStatus }) {
  const overdue = computeOverdueAmount(status.cumulativeExpectedAtDate, status.confirmedPaid)

  if (status.standing === "late") {
    return (
      <Alert variant="warning" className="rounded-card border-warning-border bg-warning-tint text-warning-strong" data-testid="parent-payments-late-notice">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        <div>
          <p className="font-extrabold leading-tight">{overdue > 0 ? `${formatFcfa(overdue)} à régler maintenant` : "Un versement est en retard"}</p>
          <AlertDescription>
            {overdue > 0
              ? `Au ${formatDate(status.asOfDate)}, ${formatFcfa(status.cumulativeExpectedAtDate)} étaient attendus selon le calendrier de l’école. ${formatFcfa(status.confirmedPaid)} ont été versés. `
              : ""}
            {status.remainingDue > overdue ? `Le reste à payer sur toute l’année est de ${formatFcfa(status.remainingDue)}. ` : ""} <br />
            Pour régulariser, présentez-vous à la caisse de l’école : le versement apparaîtra ici une fois enregistré.
          </AlertDescription>
        </div>
      </Alert>
    )
  }

  return (
    <Alert className="rounded-card border-success-border bg-success-tint text-success-soft-foreground" data-testid="parent-payments-up-to-date-notice">
      <CheckCircle2 className="h-4 w-4 !text-success-soft-foreground" aria-hidden="true" />
      <div>
        <p className="font-extrabold leading-tight">Vous êtes à jour</p>
        <AlertDescription>
          {status.remainingDue > 0
            ? `Aucun versement n’est en retard à ce jour. Il reste ${formatFcfa(status.remainingDue)} à payer sur l’année, selon le calendrier de l’école.`
            : "Les frais de l’année sont entièrement réglés."}
        </AlertDescription>
      </div>
    </Alert>
  )
}

/** Paiements affichés d'emblée (les plus récents). */
const PAYMENTS_PREVIEW_COUNT = 5

export default function ParentPaymentsPage() {
  const studentsQuery = useQuery({ queryKey: ["parent", "students"], queryFn: listParentStudents })
  const schoolConfigQuery = useQuery({ queryKey: ["parent", "school-config"], queryFn: fetchParentSchoolConfig })
  const [selectedStudentId, setSelectedStudentId] = useState("")
  const students = studentsQuery.data ?? []
  const requestedStudentId = new URLSearchParams(window.location.search).get("student") ?? ""
  useEffect(() => {
    if (requestedStudentId && students.some((student) => student.id === requestedStudentId)) {
      setSelectedStudentId(requestedStudentId)
    }
  }, [requestedStudentId, students])
  const studentId = selectedStudentId || (students.some((student) => student.id === requestedStudentId) ? requestedStudentId : students[0]?.id) || ""
  const schoolYearId = schoolConfigQuery.data?.activeSchoolYear ?? ""
  const statusQuery = useQuery({
    queryKey: ["parent", "financial-status", studentId, schoolYearId],
    queryFn: () => getParentFinancialStatus(studentId, schoolYearId),
    enabled: Boolean(studentId && schoolYearId),
  })
  const paymentsQuery = useQuery({
    queryKey: ["parent", "account-statement", studentId, schoolYearId],
    queryFn: () => getParentAccountStatement(studentId, schoolYearId),
    enabled: Boolean(studentId && schoolYearId),
  })
  const receipt = usePdfExportJob({ fallbackFileName: "recu-paiement.pdf", startedMessage: "Votre reçu est en cours de préparation.", successMessage: "Reçu téléchargé" })
  const payments = paymentsQuery.data?.movements ?? []
  const [showAllPayments, setShowAllPayments] = useState(false)
  // L'API renvoie les mouvements du plus ancien au plus récent : l'aperçu garde les plus récents, l'ordre d'affichage ne change pas.
  const { visible: recentFirst, hiddenCount: hiddenPayments } = previewItems([...payments].reverse(), showAllPayments, PAYMENTS_PREVIEW_COUNT)
  const visiblePayments = recentFirst.reverse()
  const status = statusQuery.data
  const paidPercent = status && status.totalDue > 0 ? Math.round(clampPercentage((status.confirmedPaid / status.totalDue) * 100)) : 0

  return (
    <div className="animate-fade-in space-y-4">
      <InstallPwaCard
        audience="parent"
        headline="Installez IvoirEdu pour suivre votre enfant"
        className="rounded-card shadow-none"
      />
      <ParentPageHeader
        back={{ to: "/parent/dashboard", label: "Accueil" }}
        title="Frais et paiements"
        subtitle="Consultez les versements reconnus par l’établissement et téléchargez vos reçus."
      />

      <ParentStudentSelector
        students={students}
        selectedStudentId={studentId}
        onSelect={(nextStudentId) => {
          setSelectedStudentId(nextStudentId)
          const next = new URLSearchParams(window.location.search)
          next.set("student", nextStudentId)
          window.history.replaceState(null, "", `${window.location.pathname}?${next.toString()}`)
        }}
      />

      {studentsQuery.isError || schoolConfigQuery.isError ? <QueryErrorState className={PARENT_ERROR_CLASS} message="Impossible de charger le dossier financier." onRetry={() => { void studentsQuery.refetch(); void schoolConfigQuery.refetch() }} /> : null}
      {studentsQuery.isLoading || schoolConfigQuery.isLoading || statusQuery.isLoading || paymentsQuery.isLoading ? (
        <ParentCardsSkeleton label="Chargement du dossier financier" count={2} cardClassName="h-28" />
      ) : null}
      {schoolConfigQuery.isSuccess && !schoolYearId ? <Alert className="rounded-card"><AlertCircle className="h-4 w-4" /><AlertDescription>Aucune année scolaire active. Contactez l’établissement pour consulter les frais.</AlertDescription></Alert> : null}

      {status ? (
        <section className="space-y-4" aria-label="Situation financière" data-tour="parent-payments-status">
          <ParentHeroFigure
            label="Reste à payer"
            value={formatAmountFr(status.remainingDue)}
            unit="FCFA"
            footer={<ParentPill tone={status.standing === "late" ? "warning" : "success"}>{status.standing === "late" ? "En retard" : "À jour"}</ParentPill>}
          />
          <ParentCard className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Total des frais</p>
                <p className="text-section font-extrabold tabular-nums">{formatFcfa(status.totalDue)}</p>
              </div>
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Déjà versé</p>
                <p className="text-section font-extrabold tabular-nums">{formatFcfa(status.confirmedPaid)}</p>
              </div>
            </div>
            <Progress value={paidPercent} className="h-2.5 bg-neutral-soft" aria-label="Part des frais déjà versée" />
            <p className="text-sm text-muted-foreground">{paidPercent} % réglé</p>
          </ParentCard>
        </section>
      ) : null}

      {status ? <FinancialStandingNotice status={status} /> : null}

      {statusQuery.isError ? <QueryErrorState className={PARENT_ERROR_CLASS} message="La situation financière n’est pas disponible. Contactez l’établissement si le problème persiste." onRetry={() => void statusQuery.refetch()} /> : null}

      <section className="space-y-3">
        <div data-tour="parent-payments-history" className="space-y-1">
          <h2 className="text-section font-bold">Historique des paiements</h2>
          <p className="text-sm text-muted-foreground">Les paiements annulés restent visibles pour garantir la traçabilité.</p>
        </div>
        {paymentsQuery.isError ? <QueryErrorState className={PARENT_ERROR_CLASS} message="Impossible de charger les paiements." onRetry={() => void paymentsQuery.refetch()} /> : null}
        {paymentsQuery.isSuccess && payments.length === 0 ? <ParentCard><EmptyState icon={ReceiptText} title="Aucun paiement enregistré" message="Les versements reconnus par l’établissement apparaîtront ici." classNameRendu="py-4" /></ParentCard> : null}
        {visiblePayments.map((payment) => {
          const cancelled = payment.status === "cancelled"
          return (
            <ParentCard key={payment.id} className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <p className={cn("min-w-0 break-words text-stat font-extrabold tabular-nums", cancelled && "text-muted-foreground line-through")}>{formatFcfa(payment.amount)}</p>
                {cancelled
                  ? <ParentPill tone="danger" icon={X}>Annulé</ParentPill>
                  : <ParentPill tone="success" icon={Check}>Confirmé</ParentPill>}
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">
                  {formatPaymentMoment(payment).text} · {methodLabels[payment.method]} · Reçu {formatReceiptNumber(payment.receiptNumber)}
                </p>
                <p className="text-sm font-bold text-brand-strong">Reste après ce paiement : {formatFcfa(payment.balanceAfter)}</p>
                {payment.cancellationReason ? <p className="text-sm font-semibold text-danger-strong">Motif : {payment.cancellationReason}</p> : null}
              </div>
              {!cancelled ? (
                <Button type="button" variant="outline" className={PARENT_OUTLINE_BUTTON} disabled={receipt.isRunning} onClick={() => void receipt.launch(() => requestParentPaymentReceipt(studentId, payment.id))}>
                  {receipt.isRunning ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}Télécharger le reçu
                </Button>
              ) : null}
            </ParentCard>
          )
        })}
        <ShowAllButton showAll={showAllPayments} hiddenCount={hiddenPayments} onToggle={() => setShowAllPayments((current) => !current)} />
      </section>
    </div>
  )
}
