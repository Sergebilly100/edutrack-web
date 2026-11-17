import TeacherNotificationsPanel from "@/modules/attendance/components/TeacherNotificationsPanel"
import { useAuthStore } from "@/shared/store/auth.store"

/**
 * Cloche de notifications de l'espace professeur, à placer juste après le bouton « Aide » d'un en-tête.
 * Ne rend rien pour les autres rôles : les pages partagées (Compte, centre d'aide) peuvent l'inclure sans condition,
 * et la requête des notifications n'est lancée que pour un professeur.
 */
export function TeacherNotificationBell({ className }: { className?: string }) {
  const role = useAuthStore((state) => state.user?.role)
  if (role !== "teacher") return null
  return <TeacherNotificationsPanel className={className} />
}
