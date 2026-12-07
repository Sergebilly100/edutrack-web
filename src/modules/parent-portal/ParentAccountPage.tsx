import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { AlertTriangle, CreditCard, Mail, Phone, ShieldCheck, type LucideIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/use-toast"
import { OfflineGuard } from "@/shared/components"
import { PasswordChecklist } from "@/shared/components/PasswordChecklist"
import { PasswordInput } from "@/shared/components/PasswordInput"
import { passwordRuleError } from "@/shared/lib/password-rules"
import { cn } from "@/lib/utils"
import {
  changeParentPassword,
  getParentSubscriptionStatus,
} from "@/modules/parent-portal/parent.api"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { formatAmountFr, formatShortDate } from "@/modules/parent-portal/parent.utils"
import { PARENT_PRIMARY_BUTTON, ParentCard, ParentCardsSkeleton, ParentPageHeader } from "@/modules/parent-portal/ParentUi"
import { getInitials } from "@/shared/utils/avatar"
import { ParentNotificationPreferencesCard } from "@/modules/lesson-log/components/ParentNotificationPreferencesCard"
import { userMessageOf } from "@/shared/api/api-error"
import { formatIvorianPhone } from "@/shared/utils/phone"

const subscriptionStatusLabel = {
  active: "Actif",
  expired: "Expiré",
  cancelled: "Annulé",
}

/** « Actif jusqu'au 12 déc. », « Expiré le 12 déc. », « Annulé ». */
const subscriptionPeriodLabel = (status: keyof typeof subscriptionStatusLabel, endsAt: string) =>
  status === "active"
    ? `Actif jusqu'au ${formatShortDate(endsAt)}`
    : status === "expired"
      ? `Expiré le ${formatShortDate(endsAt)}`
      : subscriptionStatusLabel[status]

/** Ligne d'identité (email, téléphone) sur fond de page, avec son icône. */
function ContactRow({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-field bg-background px-4 py-3">
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="truncate text-base font-bold">{value}</p>
      </div>
    </div>
  )
}

const FIELD_CLASS = "h-12 rounded-field border-input text-base shadow-none"
const FIELD_TOGGLE_CLASS = "h-12 w-12 text-muted-foreground hover:text-foreground"

export default function ParentAccountPage() {
  const { toast } = useToast()
  const parentUser = useParentAuthStore((state) => state.user)
  const parentName = parentUser?.fullName ?? "Parent"

  const subscriptionQuery = useQuery({
    queryKey: ["parent", "subscription-status", "account"],
    queryFn: getParentSubscriptionStatus,
  })

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  const changePasswordMutation = useMutation({
    mutationFn: changeParentPassword,
    onSuccess: () => {
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      toast({ title: "Mot de passe mis à jour" })
    },
    onError: (error) => {
      toast({
        title: "Erreur",
        description: userMessageOf(error, "Impossible de modifier le mot de passe."),
        variant: "destructive",
      })
    },
  })

  return (
    <div className="space-y-4 text-base">
      <ParentPageHeader title="Mon compte" />

      <ParentCard className="space-y-4" data-tour="parent-account-info">
        <div className="flex items-center gap-4">
          <Avatar className="h-14 w-14">
            <AvatarFallback className="bg-primary text-lg font-extrabold text-primary-foreground">{getInitials(parentName)}</AvatarFallback>
          </Avatar>
          <p className="min-w-0 break-words text-section font-extrabold">{parentName}</p>
        </div>
        <div className="space-y-3">
          <ContactRow icon={Mail} label="Email" value={parentUser?.email ?? "Non renseigné"} />
          <ContactRow icon={Phone} label="Téléphone" value={formatIvorianPhone(parentUser?.phone) || "Non renseigné"} />
        </div>
      </ParentCard>

      {subscriptionQuery.isPending ? <ParentCardsSkeleton label="Chargement de l'abonnement" count={1} cardClassName="h-32" /> : null}
      {subscriptionQuery.isError ? (
        <Alert variant="destructive" className="rounded-card">
          <AlertDescription>Impossible de charger l'abonnement.</AlertDescription>
        </Alert>
      ) : null}
      {!subscriptionQuery.isError && subscriptionQuery.data?.subscription ? (() => {
        const subscription = subscriptionQuery.data.subscription
        const children = subscriptionQuery.data.children ?? []
        const isActive = subscription.status === "active"
        const tone = !isActive || subscription.days_remaining <= 7
          ? "border-danger-border bg-danger-tint text-danger-strong"
          : subscription.days_remaining <= 30
            ? "border-warning-border bg-warning-tint text-warning-strong"
            : "border-success-border bg-success-tint text-success-soft-foreground"
        return (
          <div className={cn("space-y-2 rounded-card border p-3", tone)}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm" data-tour="parent-account-subscription">Abonnement</p>
                <p className="mt-1 break-words text-base font-extrabold text-foreground">
                  {subscriptionPeriodLabel(subscription.status, subscription.ends_at)}
                </p>
              </div>
              <CreditCard className="h-5 w-5 shrink-0" aria-hidden="true" />
            </div>
            {isActive ? (
              <p className="text-sm text-muted-foreground">
                {subscription.days_remaining} jour{subscription.days_remaining > 1 ? "s" : ""}  restant{subscription.days_remaining > 1 ? "s" : ""} · {formatAmountFr(subscription.monthly_amount_fcfa)} FCFA / mois
                {subscription.student_count > 1 ? ` pour ${subscription.student_count} enfants` : ""}
              </p>
            ) : null}
            {children.length > 1 ? (
              <ul className="space-y-1 text-sm" aria-label="Abonnement par enfant">
                {children.map((child) => (
                  <li key={child.student_id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-bold text-foreground">{child.student_name}</span>
                    <span className="shrink-0 text-muted-foreground">{subscriptionPeriodLabel(child.status, child.ends_at)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {!isActive || subscription.days_remaining <= 30 ? (
              <div className="flex items-start gap-2 rounded-field bg-warning-soft p-3 text-sm text-warning-strong">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  {isActive
                    ? "Rendez-vous à l'administration de l'école pour le renouveler à son échéance."
                    : "Vous ne recevez plus les alertes d'absence. Rendez-vous à l'administration de l'école pour renouveler l'abonnement."}
                </p>
              </div>
            ) : null}
          </div>
        )
      })() : null}
      {!subscriptionQuery.isError && subscriptionQuery.data?.subscription === null && subscriptionQuery.data.offer.available && subscriptionQuery.data.offer.unit_price_fcfa ? (
        <div className="rounded-card border border-info-border bg-info-tint p-4 text-sm">
          <p className="font-extrabold">Alertes d&apos;absence en temps réel</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Sans abonnement, vous ne recevrez pas les alertes d&apos;absence de votre enfant. Pour {formatAmountFr(subscriptionQuery.data.offer.unit_price_fcfa)} FCFA par enfant et par mois, elles sont envoyées en temps réel. Rendez-vous à l&apos;administration de l&apos;école.
          </p>
        </div>
      ) : null}

      <ParentNotificationPreferencesCard />

      <ParentCard data-tour="parent-account-password">
        <h2 className="mb-4 text-section font-extrabold">Changer mon mot de passe</h2>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const ruleError = passwordRuleError(newPassword)
            if (ruleError) {
              toast({
                title: "Mot de passe invalide",
                description: ruleError,
                variant: "destructive",
              })
              return
            }
            if (newPassword !== confirmPassword) {
              toast({
                title: "Confirmation invalide",
                description: "Les deux mots de passe ne correspondent pas.",
                variant: "destructive",
              })
              return
            }
            changePasswordMutation.mutate({
              current_password: currentPassword,
              new_password: newPassword,
            })
          }}
        >
          <div className="space-y-2">
            <Label className="text-base font-bold" htmlFor="current-password">Mot de passe actuel</Label>
            <PasswordInput id="current-password" className={FIELD_CLASS} toggleClassName={FIELD_TOGGLE_CLASS} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label className="text-base font-bold" htmlFor="new-password">Nouveau mot de passe</Label>
            <PasswordInput id="new-password" className={FIELD_CLASS} toggleClassName={FIELD_TOGGLE_CLASS} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label className="text-base font-bold" htmlFor="confirm-password">Confirmer le mot de passe</Label>
            <PasswordInput id="confirm-password" className={FIELD_CLASS} toggleClassName={FIELD_TOGGLE_CLASS} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          </div>
          <PasswordChecklist className="rounded-field" password={newPassword} confirmation={confirmPassword} />
          <OfflineGuard>
            <Button type="submit" className={PARENT_PRIMARY_BUTTON} disabled={changePasswordMutation.isPending}>
              {changePasswordMutation.isPending ? "Enregistrement..." : "Changer le mot de passe"}
            </Button>
          </OfflineGuard>
        </form>

        {changePasswordMutation.isSuccess ? (
          <div className="mt-4 flex items-center gap-2 rounded-field border border-success-border bg-success-tint p-3 text-success-soft-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-sm font-bold">Mot de passe mis à jour.</p>
          </div>
        ) : null}

        {changePasswordMutation.isError ? (
          <Alert variant="destructive" className="mt-4 rounded-field">
            <AlertDescription className="text-base">{userMessageOf(changePasswordMutation.error, "Impossible de modifier le mot de passe.")}</AlertDescription>
          </Alert>
        ) : null}
      </ParentCard>
    </div>
  )
}
