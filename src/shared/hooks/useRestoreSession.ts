import { useEffect, useRef } from "react"
import axios from "axios"

import { redirectToSessionExpired, requestSharedTokenRefresh } from "@/shared/api/client"
import { useBootStore } from "@/shared/boot/boot.store"
import { restoreFromSnapshot } from "@/shared/boot/offline-session"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { readAuthSnapshot, useAuthStore } from "@/shared/store/auth.store"
import { decodeJwtPayload } from "@/shared/utils/jwt"
import type { AuthTenant, AuthUser } from "@/shared/store/auth.store"
import { hasNoServerResponse, isNetworkUnavailable } from "@/shared/api/api-error"

type MeResponse = {
  user: {
    id: string
    role: AuthUser["role"]
    name: string
    phone: string | null
    email: string | null
    profilePhotoUrl: string | null
    mustChangePassword?: boolean
    positionNames?: string[]
    primaryPosition?: string | null
    username?: string
  }
  tenant?: AuthTenant | null
}

type JwtPayloadPartial = {
  sub?: string
  schemaName?: string
  role?: string
  studentIds?: string[]
  mustChangePassword?: boolean
  phone?: string
  fullName?: string
  email?: string
}

/**
 * Après « Continuer hors ligne », l'utilisateur a pu se déconnecter ou changer de compte avant
 * que le serveur réponde : cette réponse tardive ne doit alors rien rétablir.
 */
const isSuperseded = (): boolean => {
  const { continuedUserId } = useBootStore.getState()
  return continuedUserId !== null && useAuthStore.getState().user?.id !== continuedUserId
}

/**
 * Tente de restaurer la session au démarrage de l'app via le cookie HttpOnly
 * refresh_token posé par le backend.
 *
 * Séquence :
 *   1. POST /auth/refresh  - withCredentials envoie le cookie automatiquement
 *   2. Décoder le JWT pour extraire schemaName (lecture client-side, sans vérif signature)
 *   3. GET  /auth/me et GET /permissions/me en parallèle (même jeton)
 *   4. Hydrater user + accessToken dans le store
 *   5. Dans tous les cas → marquer isSessionRestored = true
 *
 * Ce hook doit être appelé une seule fois, à la racine de l'app (App.tsx),
 * avant tout rendu de route protégée.
 */
export function useRestoreSession(): void {
  const setParentAccessToken = useParentAuthStore((state) => state.setAccessToken)
  const setParentUser = useParentAuthStore((state) => state.setUser)
  const setAccessToken = useAuthStore((state) => state.setAccessToken)
  const setUser = useAuthStore((state) => state.setUser)
  const setTenant = useAuthStore((state) => state.setTenant)
  const setSessionRestored = useAuthStore((state) => state.setSessionRestored)
  const setPermissions = useAuthStore((state) => state.setPermissions)
  const isSessionRestored = useAuthStore((state) => state.isSessionRestored)
  const { refreshPermissions } = usePermissions()
  const hasAttemptedRestore = useRef(false)

  useEffect(() => {
    if (isSessionRestored || hasAttemptedRestore.current) {
      return
    }
    hasAttemptedRestore.current = true

    const restoreSession = async (): Promise<void> => {
      try {
        // Étape 1 - Obtenir un nouveau accessToken via le cookie refresh HttpOnly
        // Refresh partagé avec l'intercepteur 401 : le refresh token est à rotation, deux
        // POST concurrents avec le même cookie feraient échouer le second (= déconnexion).
        const newAccessToken = await requestSharedTokenRefresh()
        if (isSuperseded()) return

        // Étape 2 - Extraire claims du JWT (non-sensible, public dans le payload)
        const jwtClaims = decodeJwtPayload<JwtPayloadPartial>(newAccessToken)
        const schemaName = jwtClaims.schemaName ?? "unknown"
        const role = jwtClaims.role

        if (role === "parent") {
          // Le cookie appartient à un parent : la session personnel ouverte hors ligne n'est pas la sienne.
          if (useBootStore.getState().continuedUserId) useAuthStore.getState().logout({ keepOfflineQueue: true })
          setParentAccessToken(newAccessToken)
          setParentUser({
            id: jwtClaims.sub ?? "",
            role: "parent",
            phone: jwtClaims.phone ?? "",
            fullName: jwtClaims.fullName,
            email: jwtClaims.email,
            studentIds: Array.isArray(jwtClaims.studentIds) ? jwtClaims.studentIds : [],
            mustChangePassword: Boolean(jwtClaims.mustChangePassword),
          })
          return
        }

        setAccessToken(newAccessToken)

        // Étape 3 - Profil complet et permissions EN PARALLÈLE : les deux ne dépendent que du
        // jeton (audit F-T11-04 : un aller-retour réseau de moins avant le premier écran).
        const permissionsLoaded = refreshPermissions()
        const meResponse = await axios.get<MeResponse>("/auth/me", {
          baseURL: import.meta.env.VITE_API_URL,
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${newAccessToken}`,
          },
        }).catch(async (error: unknown) => {
          await permissionsLoaded
          throw error
        })

        if (isSuperseded()) return
        const { user, tenant } = meResponse.data

        // Étape 4 - Hydrater le store
        setUser({
          id: user.id,
          name: user.name,
          role: user.role,
          phone: user.phone,
          email: user.email,
          profilePhotoUrl: user.profilePhotoUrl,
          mustChangePassword: Boolean(user.mustChangePassword ?? jwtClaims.mustChangePassword),
          positionNames: Array.isArray(user.positionNames) ? user.positionNames : [],
          primaryPosition: user.primaryPosition ?? null,
          tenantId: schemaName,
          schemaName,
          plan: "standard",
        })
        setTenant(tenant ?? null)
        await permissionsLoaded
      } catch (error) {
        if (isSuperseded()) return
        const unavailable = isNetworkUnavailable(error)
        const snapshot = unavailable ? readAuthSnapshot() : null

        if (snapshot) {
          restoreFromSnapshot(snapshot)
        } else if (!unavailable && useBootStore.getState().continuedUserId) {
          // Session ouverte hors ligne puis refusée par le serveur : déconnexion explicite.
          redirectToSessionExpired()
        } else {
          // Cookie absent, expiré ou révoqué → session invalide, comportement normal.
          // La redirection vers /login est gérée par App.tsx (RoleRedirect)
          // une fois isSessionRestored = true.
          if (hasNoServerResponse(error)) useBootStore.getState().setNoResponse()
          setPermissions([])
          setParentUser(null)
        }
      } finally {
        setSessionRestored()
      }
    }

    void restoreSession()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
