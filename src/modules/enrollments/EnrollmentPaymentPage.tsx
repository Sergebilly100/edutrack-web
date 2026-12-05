import { useState } from "react"
import { SchoolYearEndWarning } from "@/modules/subscriptions/components/SchoolYearEndWarning"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, CheckCircle2, Loader2, ReceiptText } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { PageLayout } from "@/shared/components/PageLayout"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { formatFcfa } from "@/shared/utils/formatting"
import { formatPersonName } from "@/shared/utils/person-name"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { getMissingTuition, tuitionSettingsUrl } from "@/modules/finance/tuition-recovery"
import { confirmEnrollmentPayment, confirmEnrollmentWithoutPayment, getEnrollmentPaymentSummary, type CreateEnrollmentResult } from "./enrollments.api"
import { ParentAccessHandover } from "./components/ParentAccessHandover"
import { enrollmentStatusLabel } from "./enrollments.helpers"
import { refreshConfirmedPopulation } from "./confirmed-population-cache"
import { userMessageOf } from "@/shared/api/api-error"

type PaymentMethod = "cash" | "mobile_money" | "bank_transfer"

export default function EnrollmentPaymentPage() {
  const { enrollmentId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [amount, setAmount] = useState("")
  const [providerReference, setProviderReference] = useState("")
  const [schoolReceiptReference, setSchoolReceiptReference] = useState("")
  const [confirmed, setConfirmed] = useState<CreateEnrollmentResult | null>(null)
  const summaryQuery = useQuery({
    queryKey: ["enrollments", "payment-summary", enrollmentId],
    queryFn: () => getEnrollmentPaymentSummary(enrollmentId!),
    enabled: Boolean(enrollmentId),
    retry: (failureCount, error) => !getMissingTuition(error) && failureCount < 3,
  })
  const mutation = useMutation({
    mutationFn: () => confirmEnrollmentPayment(enrollmentId!, {
      amount: Number(amount),
      method,
      ...(providerReference.trim() ? { providerReference: providerReference.trim() } : {}),
      schoolReceiptReference: schoolReceiptReference.trim(),
    }),
    onSuccess: async (result) => {
      await refreshConfirmedPopulation(queryClient)
      toast({ title: "Paiement confirmé", description: result.documentWarning ?? "Le paiement et l’inscription sont confirmés." })
      // Abonnement imposé : on ne quitte pas la caisse sans avoir réglé la remise des identifiants parent.
      if (result.parentAccess) setConfirmed(result)
      else navigate("/enrollments")
    },
    onError: (error) => {
      if (getMissingTuition(error)) {
        toast({ title: "Frais à configurer", description: "Le plan de frais doit être enregistré avant de reprendre ce paiement.", variant: "destructive" })
        return
      }
      toast({ title: "Confirmation impossible", description: userMessageOf(error, "Le paiement n’a pas été confirmé."), variant: "destructive" })
    },
  })
  const withoutPaymentMutation = useMutation({
    mutationFn: () => confirmEnrollmentWithoutPayment(enrollmentId!),
    onSuccess: async (result) => {
      await refreshConfirmedPopulation(queryClient)
      toast({ title: "Inscription confirmée", description: result.documentWarning ?? "Aucun montant à payer : l’inscription est confirmée sans encaissement." })
      navigate("/enrollments")
    },
    onError: (error) => toast({ title: "Confirmation impossible", description: userMessageOf(error, "L’inscription n’a pas été confirmée."), variant: "destructive" }),
  })
  const summary = summaryQuery.data
  const missingTuition = getMissingTuition(mutation.error) ?? getMissingTuition(summaryQuery.error)
  const settingsUrl = missingTuition?.context && enrollmentId && hasPermission("tuition.edit")
    ? tuitionSettingsUrl(missingTuition.context, enrollmentId) : null
  const enrollment = summary?.enrollment
  const paymentAmount = Number(amount)
  const maximumConfirmationAmount = summary
    ? summary.amountDue + (summary.parentAlerts.required ? summary.parentAlerts.amountFcfa : 0)
    : 0
  const amountIsValid = Number.isFinite(paymentAmount)
    && paymentAmount > 0
    && paymentAmount >= (summary?.minimumToConfirm ?? Number.POSITIVE_INFINITY)
    && Boolean(summary)
    && paymentAmount <= maximumConfirmationAmount
  const receiptReferenceIsValid = schoolReceiptReference.trim().length > 0

  if (confirmed?.parentAccess) {
    return (
      <PageLayout title="Inscription confirmée" subtitle="Paiement enregistré. Il reste à donner au parent son accès.">
        <ParentAccessHandover
          studentName={formatPersonName({ lastName: confirmed.enrollment.studentLastName, firstName: confirmed.enrollment.studentFirstName })}
          access={confirmed.parentAccess}
          documentWarning={confirmed.documentWarning}
          onDone={() => navigate("/enrollments")}
        />
      </PageLayout>
    )
  }

  return (
    <PageLayout
      title="Confirmation caisse"
      subtitle="Enregistrez le paiement déjà effectué par le parent à partir du reçu présenté."
      actions={<Button variant="outline" asChild className="min-h-12"><Link to="/enrollments"><ArrowLeft className="mr-2 h-4 w-4" />Retour</Link></Button>}
    >
      <Card className="mx-auto max-w-2xl">
        <CardHeader><CardTitle className="flex items-center gap-2 text-xl"><ReceiptText className="h-5 w-5 text-primary" />Paiement d’inscription</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {summaryQuery.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement du paiement…</p> : null}
          {missingTuition ? <Alert><AlertDescription className="space-y-3">
            <p>{missingTuition.context ? `Les frais du niveau ${missingTuition.context.levelName} pour l’année ${missingTuition.context.schoolYearLabel} ne sont pas encore configurés.` : "Le plan de frais nécessaire à ce paiement n’est pas encore configuré."}</p>
            {settingsUrl ? <><p>Enregistrez le plan de frais de ce niveau et de cette année. Vous reviendrez ensuite automatiquement à ce paiement.</p><Button asChild className="min-h-12"><Link to={settingsUrl}>Configurer les frais</Link></Button></>
              : !hasPermission("tuition.edit") ? <p>Contactez le responsable habilité de l’école pour configurer ces frais, puis reprenez ce paiement.</p>
              : <p>Le contexte des frais est indisponible. Rechargez le paiement ou contactez le responsable habilité de l’école.</p>}
          </AlertDescription></Alert> : summaryQuery.isError ? <QueryErrorState message="Impossible de charger le paiement. Réessayez dans quelques instants." onRetry={() => void summaryQuery.refetch()} isRetrying={summaryQuery.isFetching} /> : null}
          {summary ? (
            <>
              <div className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2">
                <div className="bg-card p-4"><p className="text-sm text-muted-foreground">Classe</p><p className="font-medium">{enrollment?.className}</p></div>
                <div className="bg-card p-4"><p className="text-sm text-muted-foreground">Année scolaire</p><p className="font-medium">{enrollment?.schoolYearLabel}</p></div>
                <div className="bg-card p-4"><p className="text-sm text-muted-foreground">Statut</p><Badge variant="outline" className="mt-1">{enrollment ? enrollmentStatusLabel[enrollment.status] : ""}</Badge></div>
                <div className="bg-blue-500 p-4 text-blue-50"><p className="text-sm text-blue-100">Reste de scolarité</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatFcfa(summary.amountDue)}</p>{summary.confirmedPaid > 0 ? <p className="mt-1 text-xs text-blue-100">{formatFcfa(summary.confirmedPaid)} déjà versés</p> : <p className="mt-1 text-xs text-blue-100">Scolarité totale : {formatFcfa(summary.totalDue)}</p>}</div>
              </div>

              {enrollment?.status !== "confirmed" ? (
                <div className="space-y-3 rounded-lg border p-4">
                  <h3 className="font-semibold">Minimum à encaisser pour confirmer</h3>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">{summary.customMinimumAmount != null ? "Minimum accordé avec la remise ou l’échéancier" : "Première échéance de scolarité"}</span>
                    <span className="font-medium tabular-nums">{formatFcfa(summary.firstTuitionInstallment)}</span>
                  </div>
                  {summary.parentAlerts.required ? (
                    <div className="flex items-center justify-between gap-4 text-sm">
                      <span className="text-muted-foreground">Alertes Parents ({summary.parentAlerts.durationMonths} mois)</span>
                      <span className="font-medium tabular-nums">{formatFcfa(summary.parentAlerts.amountFcfa)}</span>
                    </div>
                  ) : null}
                  {summary.parentAlerts.required ? (
                    <SchoolYearEndWarning
                      endsAt={summary.parentAlerts.endsAt}
                      schoolYearEndDate={summary.parentAlerts.schoolYearEndDate}
                      schoolYearLabel={summary.enrollment.schoolYearLabel}
                    />
                  ) : null}
                  <div className="flex items-center justify-between gap-4 border-t pt-3 font-semibold">
                    <span>Total minimum</span><span className="tabular-nums">{formatFcfa(summary.minimumToConfirm)}</span>
                  </div>
                  {summary.parentAlerts.required && summary.parentAlerts.parentContactMissing ? (
                    <Alert variant="destructive">
                      <AlertDescription>
                        Le service Alertes Parents est obligatoire, mais le parent titulaire ou son numéro valide manque dans la fiche élève. Complétez les coordonnées du parent avant de confirmer l’inscription.
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </div>
              ) : null}

              {enrollment?.status === "blocked_unpaid" ? (
                <Alert variant="destructive"><AlertDescription>Cette réinscription est bloquée par un impayé antérieur. Le solde concerné doit d’abord être régularisé.</AlertDescription></Alert>
              ) : enrollment?.status === "confirmed" ? (
                <Alert><CheckCircle2 className="h-4 w-4" /><AlertDescription>Le paiement de cette inscription est déjà confirmé.</AlertDescription></Alert>
              ) : summary.amountDue <= 0 && !summary.parentAlerts.required ? (
                <div className="space-y-3">
                  <Alert><CheckCircle2 className="h-4 w-4" /><AlertDescription>Il n’y a plus rien à payer pour cet élève (bourse intégrale ou scolarité déjà soldée). L’inscription se confirme sans encaissement ; aucun reçu n’est édité.</AlertDescription></Alert>
                  <Button className="min-h-12 w-full" disabled={Boolean(missingTuition) || withoutPaymentMutation.isPending} onClick={() => withoutPaymentMutation.mutate()}>
                    {withoutPaymentMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    {withoutPaymentMutation.isPending ? "Confirmation…" : "Confirmer l’inscription sans paiement"}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="enrollment-payment-amount">Montant reçu *</Label>
                    <div className="relative"><Input id="enrollment-payment-amount" inputMode="numeric" className="min-h-12 pr-16 text-lg font-semibold tabular-nums" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} placeholder="Ex. 25000" aria-describedby="enrollment-payment-amount-help" /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">FCFA</span></div>
                    <p id="enrollment-payment-amount-help" className="text-sm text-muted-foreground">Saisissez au moins {formatFcfa(summary.minimumToConfirm)} et au plus {formatFcfa(maximumConfirmationAmount)}.</p>
                    {paymentAmount > maximumConfirmationAmount ? <p className="text-sm text-destructive" role="alert">Le montant saisi dépasse le reste de scolarité et l’abonnement imposé.</p> : null}
                    {amount.length > 0 && paymentAmount < summary.minimumToConfirm ? <p className="text-sm text-destructive" role="alert">Le montant reçu est inférieur au minimum nécessaire pour confirmer l’inscription.</p> : null}
                  </div>
                  <div className="space-y-2"><Label htmlFor="enrollment-payment-method">Mode de paiement</Label><Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}><SelectTrigger id="enrollment-payment-method" className="min-h-12"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="cash">Espèces</SelectItem><SelectItem value="mobile_money">Mobile Money vérifié en caisse</SelectItem><SelectItem value="bank_transfer">Virement bancaire</SelectItem></SelectContent></Select></div>
                  <div className="space-y-2"><Label htmlFor="school-receipt-reference">Référence du reçu de caisse *</Label><Input id="school-receipt-reference" className="min-h-12" value={schoolReceiptReference} onChange={(event) => setSchoolReceiptReference(event.target.value)} placeholder="Ex. RC-2026-0042" autoComplete="off" /><p className="text-sm text-muted-foreground">Recopiez la référence du reçu présenté par le parent.</p></div>
                  <div className="space-y-2"><Label htmlFor="provider-reference">Référence du versement (facultative)</Label><Input id="provider-reference" className="min-h-12" value={providerReference} onChange={(event) => setProviderReference(event.target.value)} placeholder={method === "mobile_money" ? "Référence de transaction Mobile Money" : method === "bank_transfer" ? "Référence du virement bancaire" : "Référence complémentaire, si disponible"} /></div>
                  <Button className="min-h-12 w-full" disabled={Boolean(missingTuition) || summary.parentAlerts.parentContactMissing || mutation.isPending || !amountIsValid || !receiptReferenceIsValid} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}{mutation.isPending ? "Enregistrement…" : amountIsValid ? `Enregistrer ${formatFcfa(paymentAmount)}` : "Saisir le montant reçu"}</Button>
                </>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    </PageLayout>
  )
}
