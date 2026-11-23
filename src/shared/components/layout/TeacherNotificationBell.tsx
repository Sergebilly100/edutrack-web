import TeacherNotificationsPanel from "@/modules/attendance/components/TeacherNotificationsPanel"
import { useAuthStore } from "@/shared/store/auth.store"

/**
 * Cloche de notifications de l'espace professeur, affichée une seule fois : dans le bandeau commun (TeacherTopBar).
 * Ne rend rien pour les autres rôles : les pages partagées (Compte, centre d'aide) peuvent l'inclure sans condition,
 * et la requête des notifications n'est lancée que pour un professeur.
 */
export function TeacherNotificationBell({ className, indicator }: { className?: string; indicator?: "count" | "dot" }) {
  const role = useAuthStore((state) => state.user?.role)
  if (role !== "teacher") return null
  return <TeacherNotificationsPanel className={className} indicator={indicator} />
}
