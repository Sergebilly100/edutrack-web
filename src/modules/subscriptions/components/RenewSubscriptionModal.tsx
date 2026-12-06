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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { addDaysIso, addMonthsIso, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { SchoolYearEndWarning } from "./SchoolYearEndWarning"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { userMessageOf } from "@/shared/api/api-error"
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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isExtension ? "Prolonger l'abonnement" : "Renouveler l'abonnement"}</DialogTitle>
          <DialogDescription>
            {isExtension
              ? "La prolongation commence au lendemain de l'échéance actuelle : le parent reste couvert sans interruption."
              : `Renouvelez la souscription sans modifier les ${studentLabels.pluralLower} rattachés.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p>Parent : <span className="font-medium">{parentFullName}</span></p>
            <p>{`${studentLabels.plural} rattachés : `}<span className="font-medium">{studentsCount}</span></p>
            <p>{isExtension ? "Échéance actuelle" : "Expiration actuelle"} : <span className="font-medium">{formatDateFr(currentEndsAt)}</span></p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="renew-duration">Durée</Label>
            <Input
              id="renew-duration"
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
            <p className="text-xs text-muted-foreground">
              {maxDuration ? `Saisissez le nombre de mois (1 à ${maxDuration}, jusqu’à la fin de l’année scolaire).` : "Saisissez le nombre de mois (1 à 120)."}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Méthode de paiement</Label>
            <Select value={paymentMethod} onValueChange={(value) => setPaymentMethod(value as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Espèces</SelectItem>
                <SelectItem value="momo_mtn">MTN MoMo</SelectItem>
                <SelectItem value="momo_orange">Orange Money</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="flex items-center justify-between rounded-lg border border-border p-3">
            <span className="text-sm font-medium">Payé maintenant</span>
            <Checkbox checked={paidNow} onCheckedChange={(value) => setPaidNow(value === true)} />
          </label>

          <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
            <p className="font-medium">Projection</p>
            <Separator />
            <p>Montant total : <span className="font-semibold">{formatFcfa(amount)}</span></p>
            {preview && preview.children.length > 0 ? (
              <ul className="space-y-1" aria-label="Période de chaque enfant">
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
              <p>{isExtension ? "Prolongé" : "Nouvel abonnement"} jusqu'au <span className="font-semibold">{formatDateFr(nextEndsAt)}</span></p>
            )}
          </div>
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
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Annuler
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isSubmitting || nothingToExtend || !preview}>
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
