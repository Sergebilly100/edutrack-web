import type { ReactNode } from "react"
import { CheckCircle2, CircleAlert, Clock } from "lucide-react"

import type { ParentAccessResetResult } from "../subscriptions.api"
import type { ParentAccessSendState } from "../useParentAccessReset"
import { formatIvorianPhone } from "@/shared/utils/phone"

const STATUS_LABEL: Record<ParentAccessSendState["status"], string> = {
  queued: "mis en file",
  sent: "envoyé",
  delivered: "envoyé",
  failed: "échec, copiez l’accès ou générez-en un nouveau",
}

/** Identifiants du parent (affichés une seule fois) et état de chaque envoi demandé. */
export function ParentAccessCredentials({ result, states, statusError, notes, actions }: {
  result: ParentAccessResetResult
  states: ParentAccessSendState[]
  statusError: boolean
  /** Lignes d'information supplémentaires (voies indisponibles…). */
  notes?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
        <p className="break-all">Identifiant : <strong>{formatIvorianPhone(result.login)}</strong></p>
        <p className="break-all">Mot de passe temporaire : <strong>{result.new_temp_password}</strong></p>
        <p className="text-xs text-muted-foreground">Affiché une seule fois : il disparaît en quittant cet écran.</p>
      </div>
      <div className="space-y-2" aria-label="État des envois">
        {statusError ? <p className="text-sm text-warning-strong">État des envois momentanément indisponible. Vous pouvez copier l’accès.</p> : null}
        {states.map((item) => {
          const Icon = item.status === "failed" ? CircleAlert : item.status === "queued" ? Clock : CheckCircle2
          return (
            <p key={item.channel} className="flex items-center gap-2 text-sm">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {item.channel === "sms" ? "SMS" : "E-mail"} : {STATUS_LABEL[item.status]}
            </p>
          )
        })}
        {notes}
        {!states.length ? <p className="text-sm text-warning-strong">Aucune notification demandée. Copiez l’accès et remettez-le au parent en main propre.</p> : null}
      </div>
      {actions}
    </div>
  )
}
