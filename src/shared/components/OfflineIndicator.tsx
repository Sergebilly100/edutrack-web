import { useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { OfflineIcon, OnlineIcon } from "@/shared/components/icons"
import { useTeacherBand } from "@/shared/components/layout/TeacherBand"
import { useServerUnreachable } from "@/shared/api/server-reachability"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"

type ForceState = "auto" | "offline" | "recovered"

type OfflineIndicatorProps = {
  forceState?: ForceState
  // Indique si la page courante supporte vraiment l'offline (mutations
  // en queue + sync auto). Si false, le bandeau prévient l'utilisateur
  // que ses actions échoueront au lieu de prétendre qu'elles sont
  // sauvegardées localement.
  offlineCapable?: boolean
  /**
   * « bar » : bandeau pleine largeur (défaut). « card » : carte arrondie aux tokens du thème (portail parent).
   * « chip » : pastille posée dans le bandeau bleu de l'espace professeur (rendue une seule fois par TeacherTopBar).
   */
  appearance?: "bar" | "card" | "chip"
}

export function OfflineIndicator({
  forceState = "auto",
  offlineCapable = false,
  appearance = "bar",
}: OfflineIndicatorProps) {
  const { isOnline: networkOnline, wasOffline } = useNetworkStatus()
  // En ligne côté navigateur ne suffit pas : un serveur injoignable compte comme une coupure.
  const serverUnreachable = useServerUnreachable()
  const isOnline = networkOnline && !serverUnreachable
  // Dans l'espace professeur, le shell affiche déjà l'état de connexion sur tous les écrans :
  // les bandeaux propres aux pages s'effacent pour ne pas faire doublon.
  const { hasShell } = useTeacherBand()
  const [showRecovered, setShowRecovered] = useState(false)
  const previousIsOnline = useRef(isOnline)

  useEffect(() => {
    if (forceState !== "auto") {
      return
    }

    if (previousIsOnline.current === false && isOnline && wasOffline) {
      setShowRecovered(true)
      const timeout = window.setTimeout(() => {
        setShowRecovered(false)
      }, 3000)

      previousIsOnline.current = isOnline
      return () => window.clearTimeout(timeout)
    }

    previousIsOnline.current = isOnline

    return undefined
  }, [forceState, isOnline, wasOffline])

  const mode = useMemo(() => {
    if (forceState === "offline") {
      return "offline"
    }

    if (forceState === "recovered") {
      return "recovered"
    }

    if (!isOnline) {
      return "offline"
    }

    if (showRecovered) {
      return "recovered"
    }

    return "hidden"
  }, [forceState, isOnline, showRecovered])

  const isVisible = mode !== "hidden"

  if (appearance === "chip") {
    const offline = mode === "offline"
    const message = offline
      ? offlineCapable
        ? "Hors ligne - vos actions sont sauvegardées localement"
        : "Hors ligne - les actions sur cette page sont indisponibles"
      : offlineCapable
        ? "Connexion rétablie - synchronisation en cours..."
        : "Connexion rétablie"
    // Ligne toujours montée (région vocale stable) : seule sa hauteur s'anime, sans toucher au défilement.
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          isVisible ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          {isVisible ? (
            <p className="mt-3 flex min-h-10 items-center gap-2 rounded-field bg-white/15 px-3 py-2 text-sm font-semibold leading-snug text-band-foreground">
              <span
                aria-hidden="true"
                className={cn("h-2.5 w-2.5 shrink-0 rounded-full", !offline ? "bg-status-present" : offlineCapable ? "bg-alert-dot" : "bg-status-absent")}
              />
              <span className="min-w-0">{message}</span>
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  if (hasShell) return null

  if (appearance === "card") {
    if (!isVisible) return null
    const offline = mode === "offline"
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "flex items-center gap-2 rounded-card border px-4 py-3 text-sm font-semibold",
          offline
            ? "border-danger-border bg-danger-tint text-danger-strong"
            : "border-success-border bg-success-tint text-success-soft-foreground"
        )}
      >
        {offline ? <OfflineIcon className="h-4 w-4 shrink-0" /> : <OnlineIcon className="h-4 w-4 shrink-0" />}
        <span>
          {offline
            ? offlineCapable
              ? "Hors ligne - vos actions sont sauvegardées localement"
              : "Hors ligne - les actions sur cette page sont indisponibles"
            : offlineCapable
              ? "Connexion rétablie - synchronisation en cours..."
              : "Connexion rétablie"}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "sticky top-0 z-50 overflow-hidden transition-all duration-300 ease-in-out",
        isVisible ? "max-h-12" : "max-h-0"
      )}
      aria-live="polite"
    >
      {mode === "offline" ? (
        <div
          className={cn(
            "text-white text-sm font-medium py-2 px-4 flex items-center gap-2",
            offlineCapable ? "bg-amber-500" : "bg-red-600"
          )}
        >
          <OfflineIcon className="h-4 w-4" />
          <span>
            {offlineCapable
              ? "Hors ligne - vos actions sont sauvegardées localement"
              : "Hors ligne - les actions sur cette page sont indisponibles"}
          </span>
        </div>
      ) : null}

      {mode === "recovered" ? (
        <div className="bg-green-600 text-white text-sm font-medium py-2 px-4 flex items-center gap-2">
          <OnlineIcon className="h-4 w-4" />
          <span>
            {offlineCapable
              ? "Connexion rétablie - synchronisation en cours..."
              : "Connexion rétablie"}
          </span>
        </div>
      ) : null}
    </div>
  )
}
