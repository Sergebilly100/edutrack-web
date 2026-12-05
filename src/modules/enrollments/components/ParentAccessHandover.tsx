import { useState } from "react"
import { CheckCircle2, KeyRound, UserRound } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ParentAccessResetDialog } from "@/modules/subscriptions/components/ParentAccessResetDialog"
import { usePermissions } from "@/shared/hooks/usePermissions"
import type { CreateEnrollmentResult } from "../enrollments.api"

type ParentAccess = NonNullable<CreateEnrollmentResult["parentAccess"]>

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
  const canDeliver = hasPermission("subscriptions.password.reset")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [delivered, setDelivered] = useState(false)

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl"><KeyRound className="h-5 w-5 text-primary" aria-hidden="true" />Accès du parent</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          L’abonnement Alertes Parents de <strong>{studentName}</strong> est actif. Parent titulaire : <strong>{access.fullName}</strong> ({access.phone}).
        </p>
        {documentWarning ? <Alert><AlertDescription>{documentWarning}</AlertDescription></Alert> : null}

        {access.hasAccess || delivered ? (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertDescription>
              {delivered
                ? "L’accès a été préparé pour ce parent."
                : "Ce parent dispose déjà d’un accès : ses identifiants ne changent pas, l’élève apparaît dans son espace."}
            </AlertDescription>
          </Alert>
        ) : canDeliver ? (
          <p className="text-sm text-muted-foreground">Ce parent n’a pas encore ses identifiants. Envoyez-les par SMS ou e-mail, ou remettez-les en main propre.</p>
        ) : (
          <Alert>
            <UserRound className="h-4 w-4" />
            <AlertDescription className="space-y-2">
              <p>Ce parent n’a pas encore ses identifiants et votre poste ne permet pas de les remettre. Orientez-le vers :</p>
              {access.managers.length > 0 ? (
                <ul className="space-y-1">
                  {access.managers.map((manager) => (
                    <li key={`${manager.name}-${manager.position ?? ""}`}><strong>{manager.name}</strong>{manager.position ? ` · ${manager.position}` : ""}</li>
                  ))}
                </ul>
              ) : <p>la direction de l’école.</p>}
              <p>La remise se fait depuis le menu « Abonnements ».</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          {canDeliver && !delivered ? (
            <Button type="button" variant={access.hasAccess ? "outline" : "default"} className="min-h-12" onClick={() => setDialogOpen(true)}>
              {access.hasAccess ? "Réinitialiser l’accès" : "Transmettre les identifiants"}
            </Button>
          ) : null}
          <Button type="button" variant={canDeliver && !access.hasAccess && !delivered ? "outline" : "default"} className="min-h-12" onClick={onDone}>
            Retour aux inscriptions
          </Button>
        </div>

        {dialogOpen ? (
          <ParentAccessResetDialog
            parent={{ parent_id: access.parentId, full_name: access.fullName, phone: access.phone, email: access.email }}
            initialAccess={!access.hasAccess}
            onSuccess={() => setDelivered(true)}
            onClose={() => setDialogOpen(false)}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}
