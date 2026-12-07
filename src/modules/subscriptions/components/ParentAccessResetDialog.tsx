import { useState } from "react"
import { Copy, Hand, Mail, MessageSquare } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { isUsableEmail, isUsablePhone, type ParentAccessChannel } from "../parent-access-channels"
import { useParentAccessReset, type UseParentAccessResetOptions } from "../useParentAccessReset"
import { ParentAccessCredentials } from "./ParentAccessCredentials"
import { formatIvorianPhone } from "@/shared/utils/phone"

type Channel = ParentAccessChannel

export type ParentAccessDialogTarget = {
  parent_id: string
  full_name: string
  phone: string
  email: string | null
}

export function ParentAccessResetDialog({
  parent,
  onClose,
  resetAccess,
  getStatuses,
  onSuccess,
  initialAccess = false,
  statusScopeKey = "subscription",
}: {
  parent: ParentAccessDialogTarget
  onClose: () => void
  resetAccess?: UseParentAccessResetOptions["resetAccess"]
  getStatuses?: UseParentAccessResetOptions["getStatuses"]
  onSuccess?: () => Promise<unknown> | void
  initialAccess?: boolean
  statusScopeKey?: string
}) {
  // Plan 1 de l'école : pas d'envoi SMS (le canal reste affiché, grisé, avec la raison).
  const { smsEnabled } = useSchoolPlan()
  const phoneAvailable = isUsablePhone(parent.phone) && smsEnabled
  const phoneNumberValid = isUsablePhone(parent.phone)
  const emailAvailable = isUsableEmail(parent.email)
  const [sms, setSms] = useState(phoneAvailable)
  const [email, setEmail] = useState(false)
  const [physicalDelivery, setPhysicalDelivery] = useState(!phoneAvailable && !emailAvailable)
  const access = useParentAccessReset({ parentId: parent.parent_id, resetAccess, getStatuses, statusScopeKey, onSuccess })
  const { result, pending, states, copied } = access

  const selected: Channel[] = [sms && phoneAvailable ? "sms" : null, email && emailAvailable ? "email" : null]
    .filter((channel): channel is Channel => channel !== null)
  const manualOnly = physicalDelivery
  const submit = () => void access.submit(selected, manualOnly)

  return (
    <Dialog open onOpenChange={(open) => { if (!open) { access.clear(); onClose() } }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>
            {result ? "Accès parent créé" : initialAccess ? "Envoyer l’accès parent" : "Réinitialiser l’accès parent"}
          </DialogTitle>
          <DialogDescription>
            {parent.full_name}. {initialAccess ? "Un mot de passe temporaire sera généré." : "L’ancien mot de passe cessera de fonctionner."}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <ParentAccessCredentials
            result={result}
            states={states}
            statusError={access.statusError}
            notes={<>
              {!phoneAvailable ? <p className="text-sm text-muted-foreground">{smsEnabled ? "SMS : indisponible, numéro absent ou invalide" : "SMS : non inclus dans le plan de l’école"}</p> : null}
              {!emailAvailable ? <p className="text-sm text-muted-foreground">E-mail : indisponible, adresse absente ou invalide</p> : null}
            </>}
            actions={
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" className="min-h-10" onClick={() => void access.copy()}><Copy className="mr-2 h-4 w-4" />{copied ? "Copié" : "Copier l’accès"}</Button>
                {states.some((item) => item.status === "failed") ? (
                  <Button type="button" variant="outline" className="min-h-10" onClick={access.clear}>Générer un nouvel accès</Button>
                ) : null}
                <Button type="button" className="min-h-10" onClick={() => { access.clear(); onClose() }}>Fermer et effacer</Button>
              </div>
            }
          />
        ) : (
          <div className="space-y-4">
            <p className="text-sm">Choisissez les canaux ou la remise en main propre avant de créer le mot de passe temporaire (les identifiants apparaîtront ici une seule fois après transmission).</p>
            <label className="flex min-h-10 items-center gap-3 rounded-lg border p-3">
              <Checkbox checked={sms && phoneAvailable} onCheckedChange={(checked) => { setSms(checked === true); if (checked === true) setPhysicalDelivery(false) }} disabled={!phoneAvailable || pending} aria-label="Envoyer par SMS" />
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 text-sm">SMS <span className="block break-all text-muted-foreground">{!smsEnabled ? "Non inclus dans le plan de l’école" : phoneNumberValid ? formatIvorianPhone(parent.phone) : "Numéro absent ou invalide"}</span></span>
            </label>
            <label className="flex min-h-10 items-center gap-3 rounded-lg border p-3">
              <Checkbox checked={email} onCheckedChange={(checked) => { setEmail(checked === true); if (checked === true) setPhysicalDelivery(false) }} disabled={!emailAvailable || pending} aria-label="Envoyer par e-mail" />
              <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 text-sm">E-mail <span className="block break-all text-muted-foreground">{emailAvailable ? parent.email : "Adresse absente ou invalide"}</span></span>
            </label>
            <label className="flex min-h-10 items-center gap-3 rounded-lg border p-3">
              <Checkbox checked={physicalDelivery} onCheckedChange={(checked) => { setPhysicalDelivery(checked === true); if (checked === true) { setSms(false); setEmail(false) } }} disabled={pending} aria-label="Ne pas envoyer de notification, transmission physique" />
              <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 text-sm">Ne pas envoyer de notification <span className="block text-muted-foreground">Transmission physique au parent</span></span>
            </label>
            {manualOnly ? <Alert><AlertDescription>Aucun SMS ni e-mail ne sera envoyé. Copiez l’accès après la réinitialisation et remettez-le au parent en main propre.</AlertDescription></Alert> : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className="min-h-10" onClick={onClose} disabled={pending}>Annuler</Button>
              <Button type="button" className="min-h-10" onClick={submit} disabled={pending || (!selected.length && !manualOnly)}>
                {pending
                  ? "Préparation en cours…"
                  : manualOnly
                    ? initialAccess
                      ? "Préparer pour remise en main propre"
                      : "Réinitialiser pour remise en main propre"
                    : initialAccess
                      ? "Envoyer les identifiants"
                      : "Réinitialiser et envoyer"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
