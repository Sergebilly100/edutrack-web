import { formatPaymentMoment, formatReceiptNumber } from "@/shared/utils/receipt"
import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertCircle, CheckCircle2, Download, Loader2, ReceiptText, Smartphone } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { formatFcfa } from "@/shared/utils/formatting"
import { fetchParentSchoolConfig, listParentStudents } from "./parent.api"
import { ParentStudentSelector } from "./ParentStudentSelector"
import { computeOverdueAmount } from "./parent.utils"
import {
  getParentFinancialStatus,
  getParentPaymentOptions,
  getParentAccountStatement,
  requestParentPaymentReceipt,
  type FinancialStatus,
  type Payment,
  type PaymentProvider,
} from "@/modules/finance/finance.api"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"

const providerLabels: Record<PaymentProvider, string> = {
  orange_money: "Orange Money",
  mtn_momo: "MTN MoMo",
  moov_money: "Moov Money",
  wave: "Wave",
}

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
      <Alert variant="warning" data-testid="parent-payments-late-notice">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        <div>
          <AlertTitle>{overdue > 0 ? `${formatFcfa(overdue)} à régler maintenant` : "Un versement est en retard"}</AlertTitle>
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
    <Alert className="border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-100" data-testid="parent-payments-up-to-date-notice">
      <CheckCircle2 className="h-4 w-4 !text-green-600" aria-hidden="true" />
      <div>
        <AlertTitle>Vous êtes à jour</AlertTitle>
        <AlertDescription>
          {status.remainingDue > 0
            ? `Aucun versement n’est en retard à ce jour. Il reste ${formatFcfa(status.remainingDue)} à payer sur l’année, selon le calendrier de l’école.`
            : "Les frais de l’année sont entièrement réglés."}
        </AlertDescription>
      </div>
    </Alert>
  )
}

export default function ParentPaymentsPage() {
  const studentsQuery = useQuery({ queryKey: ["parent", "students"], queryFn: listParentStudents })
  const schoolConfigQuery = useQuery({ queryKey: ["parent", "school-config"], queryFn: fetchParentSchoolConfig })
  const optionsQuery = useQuery({ queryKey: ["parent", "payment-options"], queryFn: getParentPaymentOptions })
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

  return (
    <div className="animate-fade-in space-y-4 sm:py-6">
      <OfflineIndicator />  
      <InstallPwaCard
        audience="parent"
        headline="Installez IvoirEdu pour suivre votre enfant"
      />
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-xl font-semibold tracking-tight">Frais et paiements</h1><p className="mt-1 text-sm text-muted-foreground">Consultez les versements reconnus par l’établissement et téléchargez vos reçus.</p></div>
      </div>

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

      {studentsQuery.isError || schoolConfigQuery.isError ? <QueryErrorState message="Impossible de charger le dossier financier." onRetry={() => { void studentsQuery.refetch(); void schoolConfigQuery.refetch() }} /> : null}
      {studentsQuery.isLoading || schoolConfigQuery.isLoading || statusQuery.isLoading || paymentsQuery.isLoading ? <p role="status" className="text-sm text-muted-foreground">Chargement du dossier financier…</p> : null}
      {schoolConfigQuery.isSuccess && !schoolYearId ? <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>Aucune année scolaire active. Contactez l’établissement pour consulter les frais.</AlertDescription></Alert> : null}

      {statusQuery.data ? (
        <section className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3" aria-label="Situation financière" data-tour="parent-payments-status">
          <div className="bg-blue-500 p-4 text-blue-50"><p className="text-xs text-blue-100">Total des frais</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatFcfa(statusQuery.data.totalDue)}</p></div>
          <div className="bg-card p-4"><p className="text-xs text-muted-foreground">Déjà versé</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatFcfa(statusQuery.data.confirmedPaid)}</p></div>
          <div className="bg-card p-4"><p className="text-xs text-muted-foreground">Reste à payer</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatFcfa(statusQuery.data.remainingDue)}</p><Badge variant="outline" className={statusQuery.data.standing === "late" ? "mt-2 border-amber-200 bg-amber-50 text-amber-700" : "mt-2 border-green-200 bg-green-50 text-green-700"}>{statusQuery.data.standing === "late" ? "En retard" : "À jour"}</Badge></div>
        </section>
      ) : null}

      {statusQuery.data ? <FinancialStandingNotice status={statusQuery.data} /> : null}

      {statusQuery.isError ? <QueryErrorState message="La situation financière n’est pas disponible. Contactez l’établissement si le problème persiste." onRetry={() => void statusQuery.refetch()} /> : null}

      {/* <section className="space-y-3 rounded-lg border bg-card p-4 shadow-sm">
        <div className="flex items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"><Smartphone className="h-5 w-5" /></div><div><h2 className="font-semibold">Comment effectuer un versement ?</h2><p className="mt-1 text-sm text-muted-foreground">Le paiement direct dans IvoirEdu est temporairement indisponible. Utilisez l’un des numéros ci-dessous ou passez à la caisse. Le staff enregistrera ensuite le versement.</p></div></div>
        {(optionsQuery.data?.manualPaymentChannels ?? []).length > 0 ? <div className="grid gap-2 sm:grid-cols-2">{optionsQuery.data?.manualPaymentChannels.map((channel) => <div key={`${channel.provider}-${channel.merchantNumber}`} className="rounded-lg border bg-muted/20 px-4 py-3"><p className="text-xs text-muted-foreground">{providerLabels[channel.provider]}</p><p className="mt-1 font-semibold tracking-wide">{channel.merchantNumber}</p></div>)}</div> : <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>Aucun numéro de versement n’est publié. Contactez directement l’établissement ou présentez-vous à la caisse.</AlertDescription></Alert>}
      </section> */}

      <section className="space-y-3">
        <div data-tour="parent-payments-history"><h2 className="text-lg font-semibold">Historique des paiements</h2><p className="text-sm text-muted-foreground">Les paiements annulés restent visibles pour garantir la traçabilité.</p></div>
        {paymentsQuery.isError ? <QueryErrorState message="Impossible de charger les paiements." onRetry={() => void paymentsQuery.refetch()} /> : null}
        {paymentsQuery.isSuccess && payments.length === 0 ? <EmptyState icon={ReceiptText} title="Aucun paiement enregistré" message="Les versements reconnus par l’établissement apparaîtront ici." /> : null}
        {payments.map((payment) => (
          <div key={payment.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-lg font-semibold tabular-nums">{formatFcfa(payment.amount)}</p>{payment.status === "cancelled" ? <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">Annulé</Badge> : <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700"><CheckCircle2 className="mr-1 h-3 w-3" />Confirmé</Badge>}</div><p className="mt-1 text-sm text-muted-foreground">{formatPaymentMoment(payment).text} · {methodLabels[payment.method]}</p><p className="mt-1 text-xs text-muted-foreground">Reçu {formatReceiptNumber(payment.receiptNumber)}</p><p className="mt-2 text-sm font-medium text-blue-800 dark:text-blue-200">Reste après ce paiement : {formatFcfa(payment.balanceAfter)}</p>{payment.cancellationReason ? <p className="mt-2 text-sm text-red-700">Motif : {payment.cancellationReason}</p> : null}</div>
            {payment.status !== "cancelled" ? <Button type="button" variant="outline" className="min-h-6 shrink-0" disabled={receipt.isRunning} onClick={() => void receipt.launch(() => requestParentPaymentReceipt(studentId, payment.id))}>{receipt.isRunning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Télécharger le reçu</Button> : null}
          </div>
        ))}
      </section>
    </div>
  )
}
