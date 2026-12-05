import { useState, type ReactNode } from "react"
import { ArrowRight, Check, CheckCircle2, CircleAlert, KeyRound, Phone } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { ParentAccessResetDialog } from "@/modules/subscriptions/components/ParentAccessResetDialog"
import { isUsableEmail, isUsablePhone, type ParentAccessDelivery } from "@/modules/subscriptions/parent-access-channels"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { getInitials } from "@/shared/utils/avatar"
import type { CreateEnrollmentResult } from "../enrollments.api"
import { AccessDeliveryChoice, type DeliveryOption } from "./handover/AccessDeliveryChoice"
import { HandoverTimeline, type HandoverStep } from "./handover/HandoverTimeline"

type ParentAccess = NonNullable<CreateEnrollmentResult["parentAccess"]>

const SEND_LABELS: Record<ParentAccessDelivery, string> = {
  sms: "Transmettre les identifiants par SMS",
  email: "Transmettre les identifiants par e-mail",
  manual: "Remettre les identifiants en main propre",
}

const DoneBadge = ({ children }: { children: ReactNode }) => (
  <Badge variant="outline" className="gap-1 rounded-md border-transparent bg-success-soft text-success-soft-foreground">
    <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />{children}
  </Badge>
)

function Banner({ tone, children }: { tone: "warning" | "success" | "neutral"; children: ReactNode }) {
  const Icon = tone === "success" ? CheckCircle2 : CircleAlert
  return (
    <div role="status" className={cn(
      "flex gap-3 rounded-md border p-4 text-sm",
      tone === "warning" && "border-warning-border bg-warning-soft text-warning-strong",
      tone === "success" && "border-success-border bg-success-tint text-success-soft-foreground",
      tone === "neutral" && "bg-muted/40",
    )}>
      {tone === "neutral" ? null : <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/**
 * Après un encaissement avec abonnement imposé : la personne habilitée remet les identifiants sur place
 * (SMS, e-mail ou main propre) ; les autres savent vers qui orienter le parent.
 */
export function ParentAccessHandover({ studentName, access, documentWarning, onDone }: {
  studentName: string
  access: ParentAccess
  documentWarning: string | null
  onDone: () => void
}) {
  const { hasPermission } = usePermissions()
  const { smsEnabled } = useSchoolPlan()
  const canDeliver = hasPermission("subscriptions.password.reset")
  const smsAvailable = smsEnabled && isUsablePhone(access.phone)
  const emailAvailable = isUsableEmail(access.email)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [delivered, setDelivered] = useState(false)
  const [choice, setChoice] = useState<ParentAccessDelivery | null>(null)
  // Tant que rien n'est choisi, on propose la première voie réellement disponible.
  const delivery: ParentAccessDelivery = choice ?? (smsAvailable ? "sms" : emailAvailable ? "email" : "manual")
  const toDeliver = canDeliver && !access.hasAccess && !delivered
  const canReset = canDeliver && access.hasAccess && !delivered

  const options: DeliveryOption[] = [
    { value: "sms", disabled: !smsAvailable, description: smsAvailable ? `Envoi au ${access.phone}` : smsEnabled ? "Numéro absent ou invalide" : "Non inclus dans le plan de l’école" },
    { value: "email", disabled: !emailAvailable, description: emailAvailable ? "Envoi à l’adresse du parent" : "Adresse absente ou invalide" },
    { value: "manual", disabled: false, description: "Remettre les identifiants au parent" },
  ]

  const accessStep: HandoverStep = delivered ? { label: "Accès du parent", detail: "Préparé", state: "done", stateLabel: "fait" }
    : access.hasAccess ? { label: "Accès du parent", detail: "Déjà actif", state: "done", stateLabel: "fait" }
    : canDeliver ? { label: "Accès du parent", detail: "À transmettre : SMS, e-mail ou en main propre", state: "current", stateLabel: "à faire maintenant" }
    : { label: "Accès du parent", detail: "À remettre par une personne habilitée", state: "idle", stateLabel: "en attente" }
  const steps: HandoverStep[] = [
    { label: "Dossier créé", detail: documentWarning ? undefined : "Pièces et informations enregistrées", state: "done", stateLabel: "fait" },
    { label: "Paiement enregistré", state: "done", stateLabel: "fait" },
    { label: "Abonnement Alertes Parents actif", detail: `Parent titulaire : ${access.fullName}`, state: "done", stateLabel: "fait" },
    ...(documentWarning ? [{ label: "Pièces obligatoires", detail: "Des pièces restent à fournir", state: "warning", stateLabel: "à compléter" } satisfies HandoverStep] : []),
    accessStep,
  ]

  return (
    <div className="mx-auto grid w-full max-w-5xl items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
      <div className="min-w-0 space-y-4">
        <Card className="flex items-center gap-4 rounded-md p-5 shadow-card sm:p-6">
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-xl font-extrabold leading-7">{studentName}</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <DoneBadge>Paiement enregistré</DoneBadge>
              <DoneBadge>Abonnement Alertes Parents actif</DoneBadge>
            </div>
          </div>
        </Card>

        {documentWarning ? (
          <Banner tone="warning">
            <p className="font-bold">Des pièces obligatoires restent à fournir.</p>
            <p>Le paiement est confirmé : le dossier reste ouvert tant que les pièces ne sont pas reçues.</p>
          </Banner>
        ) : null}

        <Card className="overflow-hidden rounded-md shadow-card">
          <div className="flex items-center gap-3 border-b px-5 py-4 sm:px-6">
            <KeyRound aria-hidden="true" className="h-5 w-5 text-primary" />
            <h2 className="text-[1.0625rem] font-semibold">Accès du parent</h2>
          </div>

          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center gap-4 rounded-md border bg-muted/40 p-4">
              <Avatar className="h-12 w-12" aria-hidden="true">
                <AvatarFallback className="bg-brand-soft text-sm font-bold text-brand-strong">{getInitials(access.fullName || "?")}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="break-words font-bold">{access.fullName}</p>
                  <Badge variant="outline" className="rounded-md">Parent titulaire</Badge>
                </div>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Phone aria-hidden="true" className="h-3.5 w-3.5" />{access.phone}</p>
              </div>
            </div>

            {delivered ? <Banner tone="success"><p className="font-semibold">L’accès a été préparé pour ce parent.</p></Banner>
              : access.hasAccess ? <Banner tone="success"><p className="font-semibold">Ce parent dispose déjà d’un accès : ses identifiants ne changent pas, l’élève apparaît dans son espace.</p></Banner>
              : canDeliver ? (
                <>
                  <Banner tone="warning"><p><strong>Ce parent n’a pas encore ses identifiants.</strong> Choisissez comment les lui transmettre.</p></Banner>
                  <AccessDeliveryChoice options={options} value={delivery} onChange={setChoice} />
                </>
              ) : (
                <>
                  <Banner tone="neutral">
                    <p><strong>Ce parent n’a pas encore ses identifiants</strong> et votre poste ne permet pas de les remettre. {access.managers.length > 0 ? "Orientez-le vers :" : "Orientez-le vers la direction de l’école."}</p>
                  </Banner>
                  <div className="flex flex-col gap-3 rounded-md border border-info-border bg-brand-tint p-4 sm:flex-row sm:items-center sm:justify-between">
                    {access.managers.length > 0 ? (
                      <ul aria-label="Personnes habilitées" className="space-y-3">
                        {access.managers.map((manager) => (
                          <li key={`${manager.name}-${manager.position ?? ""}`} className="flex items-center gap-3">
                            <Avatar className="h-11 w-11" aria-hidden="true">
                              <AvatarFallback className="bg-primary text-sm font-bold text-primary-foreground">{getInitials(manager.name)}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="break-words text-sm font-bold">{manager.name}</p>
                              {manager.position ? <p className="text-xs text-muted-foreground">{manager.position}</p> : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="text-sm text-muted-foreground sm:max-w-[16rem] sm:text-right">La remise des accès se fait depuis le menu « Abonnements ».</p>
                  </div>
                </>
              )}
          </div>

          <div className="flex flex-col-reverse gap-3 border-t bg-muted/40 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <Button type="button" variant={toDeliver ? "outline" : "default"} className="min-h-12 rounded-md px-6 font-bold" onClick={onDone}>
              Retour aux inscriptions
            </Button>
            {canReset ? (
              <Button type="button" variant="outline" className="min-h-12 rounded-md px-6 font-bold sm:order-first" onClick={() => setDialogOpen(true)}>Réinitialiser l’accès</Button>
            ) : null}
            {toDeliver ? (
              <Button type="button" className="h-auto min-h-12 whitespace-normal rounded-md px-6 font-bold" onClick={() => setDialogOpen(true)}>
                {SEND_LABELS[delivery]}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
              </Button>
            ) : null}
          </div>
        </Card>
      </div>

      <HandoverTimeline steps={steps} />

      {dialogOpen ? (
        <ParentAccessResetDialog
          parent={{ parent_id: access.parentId, full_name: access.fullName, phone: access.phone, email: access.email }}
          initialAccess={!access.hasAccess}
          initialDelivery={access.hasAccess ? undefined : delivery}
          onSuccess={() => setDelivered(true)}
          onClose={() => setDialogOpen(false)}
        />
      ) : null}
    </div>
  )
}
