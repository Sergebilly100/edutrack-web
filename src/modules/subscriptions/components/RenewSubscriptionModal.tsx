import { useMemo, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addDaysIso, addMonthsIso, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { SchoolYearEndWarning } from "./SchoolYearEndWarning"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { userMessageOf } from "@/shared/api/api-error"
import { PAYMENT_METHOD_OPTIONS, Panel, RecapRow } from "./subscription-ui"
import { getRenewalPreview, type RenewSubscriptionPayload } from "../subscriptions.api"

type PaymentMethod = "cash" | "momo_mtn" | "momo_orange"
type DurationMonths = number


type RenewSubscriptionModalProps = {
  /** Parent visé : active l'aperçu serveur (dates de chaque enfant, plafond, montant). */
  parentId?: string
  /** « extend » : abonnement encore actif, prolongé au lendemain de son échéance (décision du 06/12). */
  mode?: "renew" | "extend"
  /** Mois restants de l'année scolaire active (plafond de durée) ; indéfini tant que non chargé. */
  maxDurationMonths?: number
  /** Fin de l'année scolaire active : un renouvellement qui la dépasse est signalé (décision du 16/11). */
  schoolYearEndDate?: string
  schoolYearLabel?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  parentFullName: string
  studentsCount: number
  currentEndsAt: string
  unitPriceFcfa: number
  isSubmitting?: boolean
  onSubmit: (payload: RenewSubscriptionPayload) => Promise<void>
}

const formatFcfa = (value: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

const formatDateFr = (isoDate: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${isoDate}T00:00:00.000Z`))

const computeNextEndsAt = (currentEndsAt: string, months: number) => {
  const today = todayInBusinessTimezone()
  const dayAfterLastEnds = addDaysIso(currentEndsAt, 1)
  const startsAt = dayAfterLastEnds > today ? dayAfterLastEnds : today
  return addMonthsIso(startsAt, months)
}

export default function RenewSubscriptionModal({
  parentId,
  mode = "renew",
  maxDurationMonths,
  schoolYearEndDate,
  schoolYearLabel,
  open,
  onOpenChange,
  parentFullName,
  studentsCount,
  currentEndsAt,
  unitPriceFcfa,
  isSubmitting = false,
  onSubmit,
}: RenewSubscriptionModalProps) {
  const studentLabels = useStudentLabels()
  const [durationMonths, setDurationMonths] = useState<DurationMonths>(1)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash")
  const [paidNow, setPaidNow] = useState(true)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const isExtension = mode === "extend"
  // Aperçu serveur : chaque enfant repart du lendemain de sa propre échéance, la durée est bornée par
  // les mois restants depuis le mois de début (même règle que l'enregistrement).
  const previewQuery = useQuery({
    queryKey: ["subscriptions", "renewal-preview", parentId, durationMonths],
    queryFn: () => getRenewalPreview(parentId!, durationMonths),
    enabled: open && Boolean(parentId),
    placeholderData: keepPreviousData,
  })
  const preview = previewQuery.data
  const maxDuration = preview ? preview.max_duration_months : maxDurationMonths
  const nothingToExtend = preview?.max_duration_months === 0
  const fallbackEndsAt = useMemo(() => computeNextEndsAt(currentEndsAt, durationMonths), [currentEndsAt, durationMonths])
  const previewEnds = preview?.children.map((child) => child.ends_at).filter((value): value is string => Boolean(value)) ?? []
  const nextEndsAt = previewEnds.length > 0 ? previewEnds.reduce((max, value) => (value > max ? value : max)) : fallbackEndsAt
  const amount = preview?.total_amount_fcfa ?? unitPriceFcfa * studentsCount * durationMonths

  const resetLocalState = () => {
    setDurationMonths(1)
    setPaymentMethod("cash")
    setPaidNow(true)
    setSubmitError(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetLocalState()
    }
    onOpenChange(nextOpen)
  }

  const handleSubmit = async () => {
    setSubmitError(null)
    if (!preview) return
    try {
      await onSubmit({
        duration_months: durationMonths,
        payment_method: paymentMethod,
        paid_now: paidNow,
        based_on_subscription_ids: preview.children.map((child) => child.previous_subscription_id),
      })
      handleOpenChange(false)
    } catch (error) {
      setSubmitError(userMessageOf(error, isExtension ? "Impossible de prolonger l'abonnement" : "Impossible de renouveler l'abonnement"))
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-lg sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isExtension ? "Prolonger l'abonnement" : "Renouveler l'abonnement"}</DialogTitle>
          <DialogDescription>
            {isExtension
              ? "La prolongation commence au lendemain de l'échéance actuelle : le parent reste couvert sans interruption."
              : `Renouvelez la souscription sans modifier les ${studentLabels.pluralLower} rattachés.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Panel className="bg-muted/30">
            <dl className="divide-y divide-border">
              <RecapRow label="Parent">{parentFullName}</RecapRow>
              <RecapRow label={`${studentLabels.plural} rattachés`}>{studentsCount}</RecapRow>
              <RecapRow label={isExtension ? "Échéance actuelle" : "Expiration actuelle"}>{formatDateFr(currentEndsAt)}</RecapRow>
            </dl>
          </Panel>

          <Panel className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="renew-duration" className="block text-sm">Durée</Label>
              <Input
                id="renew-duration"
                className="h-10"
                type="number"
                min={1}
                max={maxDuration || 120}
                value={String(durationMonths)}
                disabled={nothingToExtend}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setDurationMonths(Number.isInteger(value) && value >= 1 ? Math.min(value, maxDuration || 120) : 1)
                }}
              />
              <p className="text-[0.8125rem] text-muted-foreground">
                {maxDuration ? `Saisissez le nombre de mois (1 à ${maxDuration}, jusqu’à la fin de l’année scolaire).` : "Saisissez le nombre de mois (1 à 120)."}
              </p>
            </div>

            <div className="space-y-2 grid gap-4 sm:grid-cols-2 mt-4">
              <div className="space-y-2 ">
                <Label className="block text-sm font-medium">Méthode de paiement</Label>
                <Select value={paymentMethod} onValueChange={(value) => setPaymentMethod(value as PaymentMethod)}>
                  <SelectTrigger className="min-h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHOD_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>


              <div className="flex items-end gap-2 align-end">
                <label className="flex min-h-10 cursor-pointer w-full items-center justify-between gap-3 rounded-md border border-border px-3">
                  <span className="text-sm">Payé maintenant</span>
                  <Checkbox checked={paidNow} onCheckedChange={(value) => setPaidNow(value === true)} />
                </label>
              </div>
            </div>


          </Panel>

          <section className="min-w-0 rounded-lg border bg-success-tint p-3 sm:p-3">
            <h3 className="text-base font-semibold">Projection</h3>
            <div className="">
              <p className="text-sm">Montant total : <span className="text-base">{formatFcfa(amount)}</span></p>
              {preview && preview.children.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm" aria-label="Période de chaque enfant">
                  {preview.children.map((child) => (
                    <li key={child.student_id}>
                      <span className="font-medium">{child.student_name}</span>
                      {" : "}
                      {child.ends_at
                        ? `${child.kind === "extension" ? "prolongé" : "renouvelé"} du ${formatDateFr(child.starts_at)} au ${formatDateFr(child.ends_at)}`
                        : `à partir du ${formatDateFr(child.starts_at)}`}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm">{isExtension ? "Prolongé" : "Nouvel abonnement"} jusqu'au <span className="font-semibold">{formatDateFr(nextEndsAt)}</span></p>
              )}
            </div>
          </section>

          {nothingToExtend ? (
            <Alert>
              <AlertDescription>
                {`Déjà couvert jusqu’à la fin de l’année scolaire ${preview?.school_year_label ?? ""} : rien à prolonger.`}
              </AlertDescription>
            </Alert>
          ) : null}
          {previewQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{userMessageOf(previewQuery.error, "Impossible de calculer les dates de l'abonnement.")}</AlertDescription>
            </Alert>
          ) : null}
          <SchoolYearEndWarning endsAt={nextEndsAt} schoolYearEndDate={schoolYearEndDate} schoolYearLabel={schoolYearLabel} />

          {submitError ? (
            <Alert variant="destructive">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" className="min-h-12" onClick={() => handleOpenChange(false)}>
            Annuler
          </Button>
          <Button type="button" className="min-h-12" onClick={handleSubmit} disabled={isSubmitting || nothingToExtend || !preview}>
            {isSubmitting
              ? (isExtension ? "Prolongation..." : "Renouvellement...")
              : (isExtension ? "Prolonger" : "Renouveler")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export type { DurationMonths, PaymentMethod, RenewSubscriptionModalProps, RenewSubscriptionPayload }
