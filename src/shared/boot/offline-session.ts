import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { useBootStore } from "@/shared/boot/boot.store"
import { readAuthSnapshot, useAuthStore } from "@/shared/store/auth.store"

export type AuthSnapshot = NonNullable<ReturnType<typeof readAuthSnapshot>>

/** Remet en place la session mémorisée sur l'appareil (personnel et professeurs). */
export function restoreFromSnapshot(snapshot: AuthSnapshot): void {
  const auth = useAuthStore.getState()
  auth.setUser(snapshot.user)
  auth.setTenant(snapshot.tenant)
  auth.setPermissions(snapshot.permissions)
  useParentAuthStore.getState().setUser(null)
}

/**
 * Ouvre l'application avec la session mémorisée sans attendre le serveur.
 * La demande de refresh en cours n'est jamais annulée (jeton à rotation) : sa réponse,
 * quand elle arrive, confirme la session ou la ferme (voir useRestoreSession).
 */
export function continueOffline(): void {
  const snapshot = readAuthSnapshot()
  if (!snapshot) return
  useBootStore.getState().setContinuedUserId(snapshot.user.id)
  restoreFromSnapshot(snapshot)
  useAuthStore.getState().setSessionRestored()
}
