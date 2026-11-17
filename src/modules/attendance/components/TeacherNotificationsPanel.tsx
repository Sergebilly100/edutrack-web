import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bell, BellOff, CheckCheck, X } from "lucide-react"

import { StatusBadge } from "@/shared/components/StatusBadge"
import type { StatusTone } from "@/shared/utils/status-tone"
import { Button } from "@/components/ui/button"
import {
  fetchTeacherNotifications,
  markAllTeacherNotificationsRead,
  markTeacherNotificationRead,
  type TeacherNotificationItem,
} from "@/modules/validations/validations.api"

const QUERY_KEY = ["teacher", "notifications"]

const formatDate = (value: string): string => {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
}

// Doit couvrir tous les types renvoyés par l'API prof (cf. whitelist backend
// validations.repository : présence, scan de fin et relance de saisie).
// Sans entrée ici, le code technique brut serait
// affiché à l'enseignant.
// Même code que partout : vert = bonne nouvelle, rouge = refus ou sanction, ambre = action attendue.
const notifTypeTone: Record<string, StatusTone> = {
  attendance_approved: "success",
  attendance_rejected: "danger",
  scan_end_warning: "warning",
  scan_end_sanction: "danger",
  scan_end_sanction_cancelled: "success",
  custom: "warning",
}

const notifTypeLabel: Record<string, string> = {
  attendance_approved: "Présence validée",
  attendance_rejected: "Présence refusée",
  scan_end_warning: "Scan de fin manquant",
  scan_end_sanction: "Heures non comptabilisées",
  scan_end_sanction_cancelled: "Sanction annulée",
  custom: "Saisie des notes attendue",
}

export default function TeacherNotificationsPanel() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchTeacherNotifications,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })

  const unreadCount = notifications.filter((n) => n.readAt === null).length

  const readMutation = useMutation({
    mutationFn: markTeacherNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })

  const readAllMutation = useMutation({
    mutationFn: markAllTeacherNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })

  const handleReadOne = (notification: TeacherNotificationItem) => {
    if (notification.readAt !== null) return
    readMutation.mutate(notification.id)
  }

  return (
    <div className="relative">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Mes notifications"
        onClick={() => setOpen((prev) => !prev)}
        className="relative min-h-12 min-w-12"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
            {unreadCount}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {open ? (
        <div className="!m-0 fixed inset-0 z-[1000] bg-black/30 backdrop-blur-sm transition-all" onClick={() => setOpen(false)}>
          <aside
            role="dialog"
            aria-modal="false"
            aria-label="Mes notifications"
            className="fixed inset-x-3 bottom-auto top-[7.5rem] z-[1001] flex min-h-0 max-h-[82vh] flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl md:inset-x-auto md:bottom-auto md:right-8 md:top-14 md:w-[calc(100vw-1.5rem)] md:max-w-md bg-[var(--stat-default-bg)] text-[var(--stat-default-fg)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b px-3 py-3">
              <div>
                <p className="text-sm font-semibold">Notifications</p>
                {unreadCount > 0 ? (
                  <p className="text-xs text-muted-foreground">{unreadCount} non lue(s)</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Tout est lu</p>
                )}
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => readAllMutation.mutate()}
                    disabled={readAllMutation.isPending}
                  >
                    <CheckCheck className="mr-1 h-3.5 w-3.5" />
                    Tout lire
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setOpen(false)}
                  aria-label="Fermer"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2 overscroll-contain">
              {isLoading ? (
                Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-16 animate-pulse rounded-lg border bg-muted" />
                ))
              ) : notifications.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center">
                  <BellOff className="h-8 w-8 text-muted-foreground/50" />
                  <p className="text-xs text-muted-foreground">Aucune notification pour le moment.</p>
                </div>
              ) : (
                notifications.map((notification) => (
                  <Button
                    key={notification.id}
                    type="button"
                    variant="ghost"
                    className={`h-auto w-full justify-start whitespace-normal rounded-lg border p-3 text-left shadow-sm transition-colors hover:bg-muted/50 hover:translate-y-0 active:translate-y-0 active:scale-100 ${
                      notification.readAt === null ? "border-amber-200 bg-amber-50" : "border-border bg-background"
                    }`}
                    onClick={() => handleReadOne(notification)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <StatusBadge tone={notifTypeTone[notification.type] ?? "warning"} className="text-[10px]">
                            {notifTypeLabel[notification.type] ?? "Notification"}
                          </StatusBadge>
                          {notification.readAt === null ? (
                            <span className="inline-block h-2 w-2 rounded-full bg-amber-500" aria-label="Non lu" />
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground line-clamp-3">{notification.message}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">{formatDate(notification.createdAt)}</p>
                      </div>
                    </div>
                  </Button>
                ))
              )}
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  )
}
