import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

type LogoutOfflineGuardDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  pendingCount: number
  onConfirm: () => void
}

/**
 * Dialog de confirmation de déconnexion.
 * - `pendingCount > 0` : le prof a des actions offline non synchronisées ; la file est
 *   conservée (rejouée à la prochaine connexion du même prof) plutôt que perdue.
 * - `pendingCount === 0` : simple confirmation (direction, professeur, parent).
 *
 * Partagé par les points de logout (TeacherTopBar, Sidebar, UserMenu, ParentPortalLayout)
 * pour éviter de dupliquer le markup et le wording.
 */
export function LogoutOfflineGuardDialog({
  open,
  onOpenChange,
  pendingCount,
  onConfirm,
}: LogoutOfflineGuardDialogProps) {
  const plural = pendingCount > 1
  const hasPending = pendingCount > 0
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {hasPending
              ? `${pendingCount} action${plural ? "s" : ""} non synchronisée${plural ? "s" : ""}`
              : "Se déconnecter ?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {hasPending
              ? `${plural ? "Ces actions seront envoyées" : "Cette action sera envoyée"} à votre prochaine connexion. Voulez-vous vous déconnecter maintenant ?`
              : "Vous devrez vous reconnecter pour accéder à votre espace."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-[48px]">Annuler</AlertDialogCancel>
          <AlertDialogAction className="min-h-[48px]" onClick={onConfirm}>
            Se déconnecter
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
