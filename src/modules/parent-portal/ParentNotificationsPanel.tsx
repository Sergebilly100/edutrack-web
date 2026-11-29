import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CalendarDays, ChevronRight, Inbox, NotebookText, ReceiptText, ScrollText, type LucideIcon } from "lucide-react"
import { useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { NotificationsBellButton, NotificationsPopup } from "@/shared/components/layout/NotificationsPopup"
import {
  listParentNotifications,
  markAllParentNotificationsRead,
  markParentNotificationRead,
  type ParentNotification,
} from "./parent.api"

const QUERY_KEY = ["parent", "notifications"]

// Ajouter ici tout nouveau type renvoyé par l'API (cf. ParentNotification.type).
const notificationTypeLabel: Record<ParentNotification["type"], string> = {
  payment_reminder: "Rappel de scolarité",
  "evaluation.planifiee": "Évaluation",
  "notes.disponibles": "Notes",
  "cahier.publie": "Cahier de textes",
  daily_summary: "Résumé du jour",
}

/** Une icône par type : calendrier (évaluation), parchemin (notes), cahier (cahier de textes). */
const notificationTypeIcon: Record<ParentNotification["type"], LucideIcon> = {
  payment_reminder: ReceiptText,
  "evaluation.planifiee": CalendarDays,
  "notes.disponibles": ScrollText,
  "cahier.publie": NotebookText,
  daily_summary: Inbox,
}

const relativeTime = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" })

/** « il y a 5 minutes », « hier »… puis la date au-delà d'une semaine. */
const formatRelativeTime = (value: string, now = Date.now()): string => {
  const seconds = Math.round((new Date(value).getTime() - now) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 60) return "à l’instant"
  if (abs < 3600) return relativeTime.format(Math.round(seconds / 60), "minute")
  if (abs < 86_400) return relativeTime.format(Math.round(seconds / 3600), "hour")
  if (abs < 7 * 86_400) return relativeTime.format(Math.round(seconds / 86_400), "day")
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(value))
}

/** Cloche de l'en-tête parent : le badge compte les nouveautés, le clic ouvre la fenêtre des notifications. */
export default function ParentNotificationsPanel() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)

  const notificationsQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: listParentNotifications,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
  const notifications = notificationsQuery.data?.notifications ?? []
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0

  const refreshNotifications = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY })
  const markReadMutation = useMutation({ mutationFn: markParentNotificationRead, onSuccess: refreshNotifications })
  const markAllMutation = useMutation({
    mutationFn: markAllParentNotificationsRead,
    onSuccess: refreshNotifications,
    onError: () => toast({ title: "Impossible de marquer les notifications comme lues", description: "Vérifiez votre connexion puis réessayez.", variant: "destructive" }),
  })

  const openNotification = (notification: ParentNotification) => {
    if (!notification.readAt) markReadMutation.mutate(notification.id)
    if (notification.link) {
      setOpen(false)
      navigate(notification.link)
    } else if (notification.studentId) {
      setOpen(false)
      navigate(`/parent/payments?student=${encodeURIComponent(notification.studentId)}`)
    }
  }

  return (
    <>
      <NotificationsBellButton
        label="Voir les notifications"
        unreadCount={unreadCount}
        onClick={() => setOpen((previous) => !previous)}
        indicator="dot"
        dotClassName="border-card bg-primary"
        className="h-11 min-h-11 w-11 min-w-11 rounded-full border-border bg-card text-foreground shadow-none hover:translate-y-0 hover:bg-card [&_svg]:size-5"
      />

      {open ? (
        <NotificationsPopup
          unreadCount={unreadCount}
          isLoading={notificationsQuery.isLoading}
          isEmpty={notifications.length === 0}
          emptyMessage="Aucune notification pour le moment. Évaluations, notes, cahier de textes et relances de l’établissement apparaîtront ici."
          errorMessage={notificationsQuery.isError && !notificationsQuery.data ? "Impossible de charger vos notifications." : null}
          onRetry={() => void notificationsQuery.refetch()}
          onReadAll={() => markAllMutation.mutate()}
          readAllPending={markAllMutation.isPending}
          onClose={() => setOpen(false)}
          className="top-[4.5rem] md:top-[4.5rem]"
        >
          {notifications.map((notification) => {
            const isUnread = !notification.readAt
            const TypeIcon = notificationTypeIcon[notification.type] ?? ReceiptText
            const isFeed = notification.type !== "payment_reminder"
            return (
              <Button
                key={notification.id}
                type="button"
                variant="ghost"
                className={`h-auto w-full justify-start whitespace-normal rounded-card border p-3 text-left font-normal shadow-none transition-colors hover:bg-muted/50 hover:text-current hover:translate-y-0 active:translate-y-0 active:scale-100 ${
                  isUnread ? "border-warning-border bg-warning-tint" : "border-border bg-background"
                }`}
                onClick={() => openNotification(notification)}
              >
                <span className="flex w-full items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
                    <TypeIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{isFeed ? notification.message : notificationTypeLabel[notification.type] ?? "Notification"}</span>
                      {isUnread ? <StatusBadge tone="warning" icon={null} className="text-[10px]">Nouveau</StatusBadge> : null}
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">{isFeed ? notification.body : notification.message}</span>
                    <span className="mt-1 block text-[10px] text-muted-foreground">
                      {notification.studentName ? `${notification.studentName} · ` : ""}
                      <time dateTime={notification.createdAt}>{formatRelativeTime(notification.createdAt)}</time>
                    </span>
                  </span>
                  {notification.link || notification.studentId ? <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                </span>
              </Button>
            )
          })}
        </NotificationsPopup>
      ) : null}
    </>
  )
}
