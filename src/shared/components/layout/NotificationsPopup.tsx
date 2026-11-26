import { useEffect, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Bell, BellOff, CheckCheck, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Cloche + fenêtre de notifications des espaces professeur et parent.
 * Les deux espaces partagent le même gabarit : seul le rendu d'une ligne diffère (children).
 */

type NotificationsBellButtonProps = {
  unreadCount: number
  onClick: () => void
  label: string
  className?: string
  /** « count » : pastille avec le nombre (défaut). « dot » : simple point d'alerte, le nombre reste dans le libellé accessible. */
  indicator?: "count" | "dot"
  /** Couleurs du point d'alerte (par défaut : ambre cerclé du bandeau bleu de l'espace professeur). */
  dotClassName?: string
}

export function NotificationsBellButton({ unreadCount, onClick, label, className, indicator = "count", dotClassName }: NotificationsBellButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={unreadCount > 0 ? `${label} (${unreadCount} non lue${unreadCount > 1 ? "s" : ""})` : label}
      onClick={onClick}
      className={cn("relative min-h-10 min-w-10", className)}
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {unreadCount > 0 && indicator === "dot" ? (
        <span aria-hidden="true" className={cn("absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-band bg-alert-dot", dotClassName)} />
      ) : null}
      {unreadCount > 0 && indicator === "count" ? (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white"
        >
          {unreadCount}
        </span>
      ) : null}
    </Button>
  )
}

type NotificationsPopupProps = {
  title?: string
  unreadCount: number
  isLoading: boolean
  isEmpty: boolean
  emptyMessage: string
  /** Erreur de chargement : message affiché à la place de la liste, avec un bouton « Réessayer ». */
  errorMessage?: string | null
  onRetry?: () => void
  onReadAll: () => void
  readAllPending: boolean
  onClose: () => void
  /** Surcharge la position de la fenêtre (ex. sous un en-tête plus haut). */
  className?: string
  children: ReactNode
}

export function NotificationsPopup({
  title = "Notifications",
  unreadCount,
  isLoading,
  isEmpty,
  emptyMessage,
  errorMessage,
  onRetry,
  onReadAll,
  readAllPending,
  onClose,
  className,
  children,
}: NotificationsPopupProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  if (typeof document === "undefined") return null

  // Portail : l'en-tête de page porte un backdrop-filter qui piégerait un élément « fixed » dans sa propre boîte.
  return createPortal(
    <div className="!m-0 fixed inset-0 z-[1000] bg-black/30 backdrop-blur-sm transition-all" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-popup-title"
        className={cn(
          "fixed inset-x-3 bottom-auto top-[7.5rem] z-[1001] flex min-h-0 max-h-[82dvh] flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl md:inset-x-auto md:bottom-auto md:right-8 md:top-14 md:w-[calc(100vw-1.5rem)] md:max-w-md bg-[var(--stat-default-bg)] text-[var(--stat-default-fg)]",
          className
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b px-3 py-3">
          <div>
            <p id="notifications-popup-title" className="text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {unreadCount > 0 ? `${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : "Tout est lu"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-10 text-xs"
                onClick={onReadAll}
                disabled={readAllPending}
              >
                <CheckCheck className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Tout lire
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10"
              onClick={onClose}
              aria-label="Fermer les notifications"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-lg border bg-muted" />
            ))
          ) : errorMessage ? (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100">
              <span>{errorMessage}</span>
              {onRetry ? (
                <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onRetry}>
                  Réessayer
                </Button>
              ) : null}
            </div>
          ) : isEmpty ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center">
              <BellOff className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
              <p className="text-xs text-muted-foreground">{emptyMessage}</p>
            </div>
          ) : (
            children
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
