import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { StatusBadge } from "@/shared/components/StatusBadge"
import { NotificationsBellButton, NotificationsPopup } from "@/shared/components/layout/NotificationsPopup"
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

/** Les notifications « custom » se distinguent par leur `metadata.kind`. */
const KIND_LABEL: Record<string, string> = {
  evaluation_reminder: "Saisie des notes attendue",
  report_card_claim: "Correction de note demandée",
  subject_closure_reminder: "Moyennes à valider",
}

const labelOf = (notification: TeacherNotificationItem): string => {
  const kind = typeof notification.metadata?.kind === "string" ? notification.metadata.kind : null
  if (notification.type === "custom" && kind && KIND_LABEL[kind]) return KIND_LABEL[kind]
  return notifTypeLabel[notification.type] ?? "Notification"
}

/** Écran à ouvrir au clic (seulement un chemin interne de l'application). */
const targetOf = (notification: TeacherNotificationItem): string | null => {
  const url = notification.metadata?.url
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : null
}

const notifTypeLabel: Record<string, string> = {
  attendance_approved: "Présence validée",
  attendance_rejected: "Présence refusée",
  scan_end_warning: "Scan de fin manquant",
  scan_end_sanction: "Heures non comptabilisées",
  scan_end_sanction_cancelled: "Sanction annulée",
  custom: "Saisie des notes attendue",
}

type TeacherNotificationsPanelProps = {
  /** Classes du bouton cloche (ex. hauteur alignée sur les autres contrôles d'un en-tête). */
  className?: string
  /** Voir NotificationsBellButton : « dot » pour l'en-tête bleu de l'espace professeur. */
  indicator?: "count" | "dot"
}

export default function TeacherNotificationsPanel({ className, indicator }: TeacherNotificationsPanelProps = {}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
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
    if (notification.readAt === null) readMutation.mutate(notification.id)
    const target = targetOf(notification)
    if (target) {
      setOpen(false)
      navigate(target)
    }
  }

  return (
    <>
      <NotificationsBellButton
        label="Mes notifications"
        unreadCount={unreadCount}
        onClick={() => setOpen((prev) => !prev)}
        className={className}
        indicator={indicator}
      />

      {open ? (
        <NotificationsPopup
          unreadCount={unreadCount}
          isLoading={isLoading}
          isEmpty={notifications.length === 0}
          emptyMessage="Aucune notification pour le moment."
          onReadAll={() => readAllMutation.mutate()}
          readAllPending={readAllMutation.isPending}
          onClose={() => setOpen(false)}
        >
          {notifications.map((notification) => (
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
                      {labelOf(notification)}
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
          ))}
        </NotificationsPopup>
      ) : null}
    </>
  )
}
