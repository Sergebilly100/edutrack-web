import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/components/ui/use-toast"
import { userMessageOf } from "@/shared/api/api-error"
import { copyText } from "@/shared/utils/clipboard"
import type { StudentParentAccessResetResult } from "@/modules/students/students.api"
import { getParentAccessStatuses, resetParentSubscriptionPassword, type ParentAccessResetResult } from "./subscriptions.api"
import type { ParentAccessChannel } from "./parent-access-channels"

export type ParentAccessSendState = { channel: ParentAccessChannel; status: "queued" | "sent" | "delivered" | "failed" }

export type UseParentAccessResetOptions = {
  parentId: string
  resetAccess?: (parentId: string, channels: ParentAccessChannel[], manualOnly?: boolean, signal?: AbortSignal) => Promise<ParentAccessResetResult | StudentParentAccessResetResult>
  getStatuses?: (parentId: string, rotationId: string) => Promise<ParentAccessSendState[]>
  statusScopeKey?: string
  onSuccess?: () => Promise<unknown> | void
}

/**
 * Création d'un mot de passe temporaire parent (premier accès ou réinitialisation), puis suivi des envois.
 * Le secret ne vit que dans l'état du composant : il disparaît avec lui, jamais mis en cache.
 */
export function useParentAccessReset({
  parentId,
  resetAccess = resetParentSubscriptionPassword,
  getStatuses = getParentAccessStatuses,
  statusScopeKey = "subscription",
  onSuccess,
}: UseParentAccessResetOptions) {
  const [result, setResult] = useState<ParentAccessResetResult | null>(null)
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)
  const submitting = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const { toast } = useToast()
  const queryClient = useQueryClient()

  useEffect(() => () => controller.current?.abort(), [])

  const statusQuery = useQuery({
    queryKey: ["parent-access", "status", statusScopeKey, parentId, result?.rotation_id],
    queryFn: () => getStatuses(parentId, result!.rotation_id),
    enabled: Boolean(result?.rotation_id && result.channels.length),
    refetchInterval: (query) => query.state.data?.some((item) => item.status === "queued") ? 3000 : false,
  })
  const states: ParentAccessSendState[] = statusQuery.data ?? result?.channels ?? []

  const submit = async (channels: ParentAccessChannel[], manualOnly: boolean) => {
    if (submitting.current || (!channels.length && !manualOnly)) return
    submitting.current = true
    setPending(true)
    const abort = new AbortController()
    controller.current = abort
    try {
      const access = await resetAccess(parentId, channels, manualOnly, abort.signal)
      if (abort.signal.aborted) return
      setResult(access)
      setCopied(false)
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "parents"], refetchType: "active" })
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "details", parentId], refetchType: "active" })
      await onSuccess?.()
      toast({ title: "Accès parent prêt", description: channels.length ? "Les envois demandés sont en cours." : "Remettez les identifiants affichés au parent." })
    } catch (error) {
      if (!abort.signal.aborted) {
        toast({ title: "Préparation de l’accès impossible", description: userMessageOf(error, "Réessayez."), variant: "destructive" })
      }
    } finally {
      submitting.current = false
      if (!abort.signal.aborted) setPending(false)
    }
  }

  const copy = async () => {
    if (!result) return
    if (await copyText(`Connexion : ${result.login}\nMot de passe temporaire : ${result.new_temp_password}`)) {
      setCopied(true)
      toast({ title: "Accès copié", description: "Transmettez-le au parent par un moyen sûr." })
    } else {
      toast({ title: "Copie impossible", description: "Sélectionnez et copiez les identifiants affichés.", variant: "destructive" })
    }
  }

  /** Efface le secret de l'écran (et annule une demande en cours). */
  const clear = () => {
    controller.current?.abort()
    setResult(null)
    setCopied(false)
  }

  return { result, pending, states, statusError: statusQuery.isError, copied, submit, copy, clear }
}
