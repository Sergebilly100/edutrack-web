import { useRef, useState, type FormEvent, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, ReceiptText } from "lucide-react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { readPaymentDuplicate } from "@/modules/finance/payment-duplicate"
import { getMissingTuition, tuitionSettingsUrl } from "@/modules/finance/tuition-recovery"
import { apiErrorCode, apiErrorStatus, userMessageOf } from "@/shared/api/api-error"
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog"
import { PageLayout } from "@/shared/components/PageLayout"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useLeaveGuard } from "@/shared/hooks/useLeaveGuard"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { formatFcfa } from "@/shared/utils/formatting"
import { toAmountDigits } from "./cash-payment.helpers"
import { CashAmountField } from "./components/cashier/CashAmountField"
import { CashMethodField, type CashMethod } from "./components/cashier/CashMethodField"
import { CashierRecap } from "./components/cashier/CashierRecap"
import { CashierStudentCard } from "./components/cashier/CashierStudentCard"
import { FieldError, fieldClass, invalidFieldClass } from "./components/cashier/field-styles"
import { refreshConfirmedPopulation } from "./confirmed-population-cache"
import { confirmEnrollmentPayment, confirmEnrollmentWithoutPayment, getEnrollmentPaymentSummary } from "./enrollments.api"

const LIST_PATH = "/enrollments"

/** Liste d'où l'on vient (filtres compris), transmise par le lien « Caisse ». */
const returnPathOf = (state: unknown): string => {
  const returnTo = (state as { returnTo?: unknown } | null)?.returnTo
  return typeof returnTo === "string" && /^\/(enrollments|finance)([/?]|$)/.test(returnTo) ? returnTo : LIST_PATH
}

function Notice({ children, returnTo }: { children: ReactNode; returnTo: string }) {
  return (
    <Card className="space-y-4 rounded-card p-6 shadow-card">
      {children}
      <Button asChild variant="outline" className="min-h-12 rounded-field font-bold"><Link to={returnTo}>Retour aux inscriptions</Link></Button>
    </Card>
  )
}

export default function EnrollmentPaymentPage() {
  const { enrollmentId } = useParams()
  const navigate = useNavigate()
  const returnTo = returnPathOf(useLocation().state)
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const [method, setMethod] = useState<CashMethod>("cash")
  const [amount, setAmount] = useState("")
  const [providerReference, setProviderReference] = useState("")
  const [schoolReceiptReference, setSchoolReceiptReference] = useState("")
  const [amountChecked, setAmountChecked] = useState(false)
  const [receiptChecked, setReceiptChecked] = useState(false)
  const [saved, setSaved] = useState(false)
  const submitting = useRef(false)

  const summaryQuery = useQuery({
    queryKey: ["enrollments", "payment-summary", enrollmentId],
    queryFn: () => getEnrollmentPaymentSummary(enrollmentId!),
    enabled: Boolean(enrollmentId),
    retry: (failureCount, error) => !getMissingTuition(error) && apiErrorStatus(error) !== 404 && failureCount < 3,
  })
  const mutation = useMutation({
    mutationFn: (options: { confirmDuplicate?: boolean }) => confirmEnrollmentPayment(enrollmentId!, {
      amount: Number(amount),
      method,
      ...(providerReference.trim() ? { providerReference: providerReference.trim() } : {}),
      schoolReceiptReference: schoolReceiptReference.trim(),
      ...(options.confirmDuplicate ? { confirmDuplicate: true } : {}),
    }),
    onSuccess: async (result) => {
      setSaved(true)
      await refreshConfirmedPopulation(queryClient)
      toast({ title: "Paiement confirmé", description: result.documentWarning ?? "Le paiement et l’inscription sont confirmés." })
      navigate(LIST_PATH)
    },
    onError: (error) => {
      if (getMissingTuition(error)) {
        toast({ title: "Frais à configurer", description: "Le plan de frais doit être enregistré avant de reprendre ce paiement.", variant: "destructive" })
        return
      }
      // Dossier confirmé entre-temps par quelqu'un d'autre : on relit son état.
      if (apiErrorCode(error) === "PAYMENT_CONFIRMATION_BLOCKED") void summaryQuery.refetch()
      const duplicate = readPaymentDuplicate(error)
      toast({
        title: duplicate ? "Paiement déjà dans le système" : "Confirmation impossible",
        description: duplicate ? "Vérifiez le message affiché dans le formulaire." : userMessageOf(error, "Le paiement n’a pas été confirmé."),
        variant: "destructive",
      })
    },
    onSettled: () => { submitting.current = false },
  })
  const withoutPaymentMutation = useMutation({
    mutationFn: () => confirmEnrollmentWithoutPayment(enrollmentId!),
    onSuccess: async (result) => {
      await refreshConfirmedPopulation(queryClient)
      toast({ title: "Inscription confirmée", description: result.documentWarning ?? "Aucun montant à payer : l’inscription est confirmée sans encaissement." })
      navigate(LIST_PATH)
    },
    onError: (error) => toast({ title: "Confirmation impossible", description: userMessageOf(error, "L’inscription n’a pas été confirmée."), variant: "destructive" }),
  })

  const summary = summaryQuery.data
  const missingTuition = getMissingTuition(mutation.error) ?? getMissingTuition(summaryQuery.error)
  const settingsUrl = missingTuition?.context && enrollmentId && hasPermission("tuition.edit")
    ? tuitionSettingsUrl(missingTuition.context, enrollmentId) : null
  const enrollment = summary?.enrollment

  const paymentAmount = Number(amount)
  const minimum = summary?.minimumToConfirm ?? Number.POSITIVE_INFINITY
  const maximum = summary
    ? summary.amountDue + (summary.parentAlerts.required ? summary.parentAlerts.amountFcfa : 0)
    : 0
  const amountIsValid = Boolean(summary) && Number.isFinite(paymentAmount)
    && paymentAmount > 0 && paymentAmount >= minimum && paymentAmount <= maximum
  const receiptIsValid = schoolReceiptReference.trim().length > 0
  const canSubmit = amountIsValid && receiptIsValid && !missingTuition && !summary?.parentAlerts.parentContactMissing

  const payable = Boolean(enrollment) && enrollment!.status !== "confirmed" && enrollment!.status !== "blocked_unpaid"
  const withoutPayment = payable && summary!.amountDue <= 0 && !summary!.parentAlerts.required
  const showForm = payable && !withoutPayment

  const dirty = showForm && !saved && Boolean(amount || schoolReceiptReference || providerReference || method !== "cash")
  const leaveGuard = useLeaveGuard(dirty)

  const serverError = mutation.error && !getMissingTuition(mutation.error) ? mutation.error : null
  const serverCode = serverError ? apiErrorCode(serverError) : null
  const duplicate = serverError ? readPaymentDuplicate(serverError) : null
  const serverMessage = serverError ? userMessageOf(serverError, "Le paiement n’a pas été confirmé.") : null
  const serverField = duplicate?.kind === "blocked" ? duplicate.field ?? "schoolReceiptReference"
    : serverCode === "ENROLLMENT_PAYMENT_BELOW_MINIMUM" || serverCode === "ENROLLMENT_PAYMENT_EXCEEDS_REMAINING_DUE" ? "amount"
    : null

  const ruleError = !summary || !amount ? null
    : paymentAmount <= 0 ? "Saisissez un montant supérieur à zéro."
    : paymentAmount < minimum ? `Montant inférieur au minimum : il manque ${formatFcfa(minimum - paymentAmount)}.`
    : paymentAmount > maximum ? `Montant supérieur au maximum : il dépasse de ${formatFcfa(paymentAmount - maximum)} le reste de scolarité et l’abonnement imposé.`
    : null
  const amountError = serverField === "amount"
    ? (serverCode === "ENROLLMENT_PAYMENT_BELOW_MINIMUM" ? "Le montant est inférieur au minimum nécessaire pour confirmer l’inscription." : serverMessage ?? null)
    : amountChecked ? ruleError : null
  const receiptError = serverField === "schoolReceiptReference" ? serverMessage ?? null
    : receiptChecked && !receiptIsValid ? "La référence du reçu de caisse est obligatoire." : null
  const providerError = serverField === "providerReference" ? serverMessage ?? null : null

  /** Toute correction efface la réponse du serveur : elle portait sur les anciennes valeurs. */
  const edit = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value)
    if (serverError && !mutation.isPending) mutation.reset()
  }

  const submit = (options: { confirmDuplicate?: boolean } = {}) => {
    // Le verrou vaut dès le premier clic, avant que l'état « en cours » ne soit affiché.
    if (!canSubmit || submitting.current || saved) return
    submitting.current = true
    mutation.mutate(options)
  }
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Après un doublon probable, seul le bouton dédié confirme : Entrée ne doit pas passer outre.
    if (duplicate) return
    submit()
  }

  const notFound = apiErrorStatus(summaryQuery.error) === 404
  const busy = mutation.isPending || saved

  return (
    <div className="cashier-screen -mx-4 -mb-4 min-h-full bg-background px-4 pb-4 md:-mx-6 md:-mb-6 md:px-6 md:pb-6">
      <PageLayout
        title="Confirmation caisse"
        subtitle="Enregistrez le paiement déjà effectué par le parent à partir du reçu présenté."
        actions={<Button variant="outline" asChild className="min-h-10 rounded-field font-bold"><Link to={returnTo}><ArrowLeft className="h-4 w-4" />Retour</Link></Button>}
      >
        {summaryQuery.isLoading ? (
          <div role="status" aria-label="Chargement du paiement" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
            <div className="space-y-4"><Skeleton className="h-32 rounded-card" /><Skeleton className="h-96 rounded-card" /></div>
            <div className="space-y-4"><Skeleton className="h-36 rounded-card" /><Skeleton className="h-52 rounded-card" /></div>
            <span className="sr-only">Chargement du paiement…</span>
          </div>
        ) : null}

        {missingTuition ? <Alert><AlertDescription className="space-y-3">
          <p>{missingTuition.context ? `Les frais du niveau ${missingTuition.context.levelName} pour l’année ${missingTuition.context.schoolYearLabel} ne sont pas encore configurés.` : "Le plan de frais nécessaire à ce paiement n’est pas encore configuré."}</p>
          {settingsUrl ? <><p>Enregistrez le plan de frais de ce niveau et de cette année. Vous reviendrez ensuite automatiquement à ce paiement.</p><Button asChild className="min-h-12"><Link to={settingsUrl}>Configurer les frais</Link></Button></>
            : !hasPermission("tuition.edit") ? <p>Contactez le responsable habilité de l’école pour configurer ces frais, puis reprenez ce paiement.</p>
            : <p>Le contexte des frais est indisponible. Rechargez le paiement ou contactez le responsable habilité de l’école.</p>}
        </AlertDescription></Alert>
          : notFound ? <Notice returnTo={returnTo}><h2 className="text-[1.0625rem] font-extrabold">Dossier introuvable</h2><p className="text-sm text-muted-foreground">Cette inscription n’existe pas ou n’est plus accessible.</p></Notice>
          : summaryQuery.isError && !summary ? <QueryErrorState message="Impossible de charger le paiement. Réessayez dans quelques instants." onRetry={() => void summaryQuery.refetch()} isRetrying={summaryQuery.isFetching} /> : null}

        {summary && !notFound ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr] lg:gap-x-6">
            <div className="min-w-0 lg:col-start-1 lg:row-start-1"><CashierStudentCard summary={summary} /></div>

            <aside aria-label="Récapitulatif du paiement" className="min-w-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
              <CashierRecap summary={summary} input={showForm ? { amount: amount ? paymentAmount : null, maximum, amountIsValid, receiptIsValid, canSubmit } : null} />
            </aside>

            <div className="min-w-0 lg:col-start-1 lg:row-start-2">
              {enrollment!.status === "blocked_unpaid" ? (
                <Notice returnTo={returnTo}><Alert variant="error"><AlertDescription>Cette réinscription est bloquée par un impayé antérieur. Le solde concerné doit d’abord être régularisé.</AlertDescription></Alert></Notice>
              ) : enrollment!.status === "confirmed" ? (
                <Notice returnTo={returnTo}><Alert variant="info"><CheckCircle2 className="h-4 w-4" /><AlertDescription>Le paiement de cette inscription est déjà confirmé.</AlertDescription></Alert></Notice>
              ) : withoutPayment ? (
                <Card className="space-y-4 rounded-card p-6 shadow-card">
                  <Alert variant="info"><CheckCircle2 className="h-4 w-4" /><AlertDescription>Il n’y a plus rien à payer pour cet élève (bourse intégrale ou scolarité déjà soldée). L’inscription se confirme sans encaissement ; aucun reçu n’est édité.</AlertDescription></Alert>
                  <Button className="min-h-12 w-full rounded-field font-bold" disabled={Boolean(missingTuition) || withoutPaymentMutation.isPending} onClick={() => withoutPaymentMutation.mutate()}>
                    {withoutPaymentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    {withoutPaymentMutation.isPending ? "Confirmation…" : "Confirmer l’inscription sans paiement"}
                  </Button>
                </Card>
              ) : (
                <Card className="overflow-hidden rounded-card shadow-card">
                  <div className="flex items-center gap-3 border-b px-5 py-5 sm:px-6">
                    <ReceiptText aria-hidden="true" className="h-5 w-5 text-primary" />
                    <h2 id="cashier-form-title" className="text-[1.0625rem] font-extrabold">Paiement d’inscription</h2>
                  </div>
                  <form noValidate onSubmit={handleSubmit} aria-labelledby="cashier-form-title">
                    <div className="space-y-6 p-5 sm:p-6">
                      {serverError && !serverField ? (
                        <div role="alert" className="space-y-3 rounded-field border border-danger-border bg-danger-soft p-4 text-sm font-medium text-danger-strong">
                          <p className="flex items-start gap-2"><CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>{serverMessage}</span></p>
                          {duplicate?.kind === "probable" ? (
                            <Button type="button" variant="outline" className="min-h-12 rounded-field font-bold text-foreground" disabled={!canSubmit || busy} onClick={() => submit({ confirmDuplicate: true })}>
                              C’est un second versement : confirmer
                            </Button>
                          ) : null}
                        </div>
                      ) : null}

                      <CashAmountField
                        value={amount}
                        onChange={edit(setAmount)}
                        onBlur={() => { if (amount) setAmountChecked(true) }}
                        onShortcut={(value) => { edit(setAmount)(toAmountDigits(String(value))); setAmountChecked(true) }}
                        minimum={summary.minimumToConfirm}
                        maximum={maximum}
                        error={amountError}
                      />

                      <CashMethodField value={method} onChange={edit(setMethod)} />

                      <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="school-receipt-reference" className="text-sm font-bold">Référence du reçu de caisse <span className="text-danger-strong">*</span></Label>
                          <Input id="school-receipt-reference" aria-required="true" aria-invalid={receiptError ? true : undefined} aria-describedby="school-receipt-reference-help" maxLength={255} autoComplete="off"
                            className={cn(fieldClass, "h-14", receiptError && invalidFieldClass)} value={schoolReceiptReference} placeholder="Ex. RC-2026-0042"
                            onChange={(event) => edit(setSchoolReceiptReference)(event.target.value)} onBlur={() => setReceiptChecked(true)} />
                          <div id="school-receipt-reference-help">
                            {receiptError ? <FieldError>{receiptError}</FieldError> : <p className="text-[0.8125rem] text-muted-foreground">Recopiez la référence du reçu présenté par le parent.</p>}
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="provider-reference" className="text-sm font-bold">Référence du versement (facultative)</Label>
                          <Input id="provider-reference" aria-invalid={providerError ? true : undefined} aria-describedby={providerError ? "provider-reference-error" : undefined} maxLength={255} autoComplete="off"
                            className={cn(fieldClass, "h-14", providerError && invalidFieldClass)} value={providerReference}
                            placeholder={method === "mobile_money" ? "Code de transaction" : method === "bank_transfer" ? "N° du virement" : "Si disponible"}
                            onChange={(event) => edit(setProviderReference)(event.target.value)} />
                          {providerError ? <div id="provider-reference-error"><FieldError>{providerError}</FieldError></div> : null}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col-reverse gap-3 border-t bg-muted/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <Button asChild variant="outline" className="min-h-12 rounded-field px-6 font-bold"><Link to={returnTo}>Annuler</Link></Button>
                      <Button type="submit" aria-describedby="cashier-checks" aria-busy={busy} disabled={!canSubmit || busy || Boolean(duplicate)} className="min-h-14 rounded-field px-8 text-base font-bold">
                        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
                        {busy ? "Enregistrement…" : canSubmit ? `Confirmer ${formatFcfa(paymentAmount)}` : "Confirmer le paiement"}
                      </Button>
                    </div>
                  </form>
                </Card>
              )}
            </div>
          </div>
        ) : null}
      </PageLayout>

      <ConfirmActionDialog
        open={leaveGuard.isAsking}
        onOpenChange={(open) => { if (!open) leaveGuard.stay() }}
        title="Quitter sans enregistrer ?"
        description="Le paiement saisi n’est pas confirmé. Si vous quittez la page, la saisie sera perdue."
        confirmLabel="Quitter la page"
        cancelLabel="Rester sur la page"
        onConfirm={leaveGuard.leave}
      />
    </div>
  )
}
