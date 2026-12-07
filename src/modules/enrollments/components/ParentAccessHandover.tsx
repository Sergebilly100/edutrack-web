import { useState, type ReactNode } from "react"
import { ArrowRight, Check, CheckCircle2, CircleAlert, Copy, KeyRound, Loader2, Phone } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { ParentAccessCredentials } from "@/modules/subscriptions/components/ParentAccessCredentials"
import { isUsableEmail, isUsablePhone, type ParentAccessDelivery } from "@/modules/subscriptions/parent-access-channels"
import { useParentAccessReset } from "@/modules/subscriptions/useParentAccessReset"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { getInitials } from "@/shared/utils/avatar"
import type { CreateEnrollmentResult } from "../enrollments.api"
import { AccessDeliveryChoice, type DeliveryOption } from "./handover/AccessDeliveryChoice"
import { HandoverTimeline, type HandoverStep } from "./handover/HandoverTimeline"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatIvorianPhone } from "@/shared/utils/phone"

type ParentAccess = NonNullable<CreateEnrollmentResult["parentAccess"]>

const SEND_LABELS: Record<ParentAccessDelivery, string> = {
  sms: "Transmettre les identifiants par SMS",
  email: "Transmettre les identifiants par e-mail",
  manual: "Remettre les identifiants en main propre",
}
const RESET_LABELS: Record<ParentAccessDelivery, string> = {
  sms: "Réinitialiser et transmettre par SMS",
  email: "Réinitialiser et transmettre par e-mail",
  manual: "Réinitialiser pour remise en main propre",
}
const DONE_LABELS: Record<ParentAccessDelivery, string> = {
  sms: "Identifiants créés et envoyés par SMS.",
  email: "Identifiants créés et envoyés par e-mail.",
  manual: "Identifiants créés : remettez-les au parent en main propre.",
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
  const studentLabels = useStudentLabels()
  const { hasPermission } = usePermissions()
  const { smsEnabled } = useSchoolPlan()
  const canDeliver = hasPermission("subscriptions.password.reset")
  const smsAvailable = smsEnabled && isUsablePhone(access.phone)
  const emailAvailable = isUsableEmail(access.email)
  const [choice, setChoice] = useState<ParentAccessDelivery | null>(null)
  // Voie de la dernière transmission (l'affichage du résultat ne suit pas un changement de choix ultérieur).
  const [sentWith, setSentWith] = useState<ParentAccessDelivery | null>(null)
  // Parent déjà doté d'un accès : la réinitialisation se choisit aussi sur la page.
  const [resetting, setResetting] = useState(false)
  // Tant que rien n'est choisi, on propose la première voie réellement disponible.
  const delivery: ParentAccessDelivery = choice ?? (smsAvailable ? "sms" : emailAvailable ? "email" : "manual")
  const reset = useParentAccessReset({ parentId: access.parentId, statusScopeKey: "enrollment-handover" })
  const credentials = reset.result
  const delivered = credentials !== null
  const choosing = canDeliver && !delivered && (!access.hasAccess || resetting)
  const canReset = canDeliver && access.hasAccess && !delivered && !resetting
  const transmit = () => {
    setSentWith(delivery)
    void reset.submit(delivery === "manual" ? [] : [delivery], delivery === "manual")
  }
  // Après un échec d'envoi : nouveau mot de passe, en repartant du choix de la voie.
  const startOver = () => { reset.clear(); setResetting(true) }

  const options: DeliveryOption[] = [
    { value: "sms", disabled: !smsAvailable, description: smsAvailable ? `Envoi au ${formatIvorianPhone(access.phone)}` : smsEnabled ? "Numéro absent ou invalide" : "Non inclus dans le plan de l’école" },
    { value: "email", disabled: !emailAvailable, description: emailAvailable ? "Envoi à l’adresse du parent" : "Adresse absente ou invalide" },
    { value: "manual", disabled: false, description: "Remettre les identifiants au parent" },
  ]

  const accessStep: HandoverStep = delivered ? { label: "Accès du parent", detail: sentWith === "manual" ? "Identifiants à remettre en main propre" : `Identifiants envoyés par ${sentWith === "email" ? "e-mail" : "SMS"}`, state: "done", stateLabel: "fait" }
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
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Phone aria-hidden="true" className="h-3.5 w-3.5" />{formatIvorianPhone(access.phone)}</p>
              </div>
            </div>

            {credentials ? (
              <>
                <Banner tone="success"><p className="font-semibold">{DONE_LABELS[sentWith ?? "manual"]}</p></Banner>
                <ParentAccessCredentials
                  result={credentials}
                  states={reset.states}
                  statusError={reset.statusError}
                  actions={
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button type="button" variant="outline" className="min-h-12 rounded-md" onClick={() => void reset.copy()}>
                        <Copy aria-hidden="true" className="h-4 w-4" />{reset.copied ? "Copié" : "Copier l’accès"}
                      </Button>
                      {reset.states.some((item) => item.status === "failed") ? (
                        <Button type="button" variant="outline" className="min-h-12 rounded-md" onClick={startOver}>Générer un nouvel accès</Button>
                      ) : null}
                    </div>
                  }
                />
              </>
            ) : choosing && access.hasAccess ? (
              <>
                <Banner tone="warning"><p><strong>L’ancien mot de passe cessera de fonctionner.</strong> Choisissez comment transmettre les nouveaux identifiants.</p></Banner>
                <AccessDeliveryChoice options={options} value={delivery} onChange={setChoice} disabled={reset.pending} />
              </>
            ) : access.hasAccess ? <Banner tone="success"><p className="font-semibold">Ce parent dispose déjà d’un accès : ses identifiants ne changent pas, l’{studentLabels.singularLower} apparaît dans son espace.</p></Banner>
              : canDeliver ? (
                <>
                  <Banner tone="warning"><p><strong>Ce parent n’a pas encore ses identifiants.</strong> Choisissez comment les lui transmettre.</p></Banner>
                  <AccessDeliveryChoice options={options} value={delivery} onChange={setChoice} disabled={reset.pending} />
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
            <Button type="button" variant={choosing ? "outline" : "default"} className="min-h-12 rounded-md px-6 font-bold" disabled={reset.pending} onClick={onDone}>
              Retour aux inscriptions
            </Button>
            {canReset ? (
              <Button type="button" variant="outline" className="min-h-12 rounded-md px-6 font-bold sm:order-first" onClick={() => setResetting(true)}>Réinitialiser l’accès</Button>
            ) : null}
            {choosing && access.hasAccess ? (
              <Button type="button" variant="outline" className="min-h-12 rounded-md px-6 font-bold sm:order-first" disabled={reset.pending} onClick={() => setResetting(false)}>Annuler</Button>
            ) : null}
            {choosing ? (
              <Button type="button" className="h-auto min-h-12 whitespace-normal rounded-md px-6 font-bold" disabled={reset.pending} onClick={transmit}>
                {reset.pending
                  ? <><Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />Préparation en cours…</>
                  : <>{(access.hasAccess ? RESET_LABELS : SEND_LABELS)[delivery]}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" /></>}
              </Button>
            ) : null}
          </div>
        </Card>
      </div>

      <HandoverTimeline steps={steps} />

    </div>
  )
}
