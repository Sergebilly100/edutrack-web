import { toast } from "@/components/ui/use-toast"
import { ToastAction } from "@/components/ui/toast"
import { ApiError } from "@/shared/api/client"

/** Messages techniques d'axios ou du navigateur, jamais montrés tels quels. */
const TECHNICAL_MESSAGE = /^(Network Error|Request failed|timeout of|Failed to fetch|Load failed)/i

/** Message lisible d'une erreur d'API, sinon le texte de repli. */
export const errorMessage = (error: unknown, fallback: string): string =>
  (error instanceof ApiError || error instanceof Error) && error.message && !TECHNICAL_MESSAGE.test(error.message)
    ? error.message
    : fallback

/**
 * Toast d'erreur conforme à AGENTS.md : 6 s, message actionnable et bouton « Réessayer »
 * quand l'action peut être relancée (audit F-T11-08 : plus d'échec silencieux).
 */
export const toastError = (input: {
  title: string
  error: unknown
  fallback?: string
  retry?: () => void
}) =>
  toast({
    title: input.title,
    description: errorMessage(input.error, input.fallback ?? "Vérifiez votre connexion puis réessayez."),
    variant: "destructive",
    duration: 6000,
    action: input.retry ? (
      <ToastAction altText="Réessayer" className="min-h-10" onClick={input.retry}>
        Réessayer
      </ToastAction>
    ) : undefined,
  })
