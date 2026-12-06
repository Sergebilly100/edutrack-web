import axios from "axios"
import type { AxiosError, InternalAxiosRequestConfig } from "axios"

import { friendlyApiMessage } from "@/shared/api/friendly-error"
import { queryClient } from "@/shared/api/query-client"
import { reportServerReachable } from "@/shared/api/server-reachability"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { getLoginPathForPathname } from "@/shared/lib/login-path"
import { useAuthStore } from "@/shared/store/auth.store"
import { ApiError, isNetworkUnavailable, userMessageOf } from "@/shared/api/api-error"
import { isOfflineReplayActive, OFFLINE_REPLAY_HEADER } from "@/shared/api/offline-replay"

export { ApiError }

// 15s : sur réseau instable, axios attendait jusqu'à 60-120s avant d'échouer,
// laissant l'utilisateur incertain sur l'état réel de sa requête (le bug du
// paiement salaire "succès apparent" en offline venait en partie de là).
const REQUEST_TIMEOUT_MS = 15_000

/**
 * Imports Excel : traités dans la requête (jusqu'à 20 000 lignes côté API).
 * Avec le délai standard de 15 s, l'écran affichait une erreur alors que le
 * serveur terminait et enregistrait l'import (audit F-T6-03). Doit rester
 * inférieur ou égal au délai du proxy nginx (default.conf, 120 s).
 */
export const IMPORT_REQUEST_TIMEOUT_MS = 120_000

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
  timeout: REQUEST_TIMEOUT_MS,
})

apiClient.interceptors.request.use((config) => {
  const staffToken = useAuthStore.getState().accessToken
  const parentToken = useParentAuthStore.getState().accessToken
  const requestUrl = config.url ?? ""
  const isParentRoute = requestUrl.includes("/parent/")
  const token = isParentRoute ? parentToken : (staffToken ?? parentToken)
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${token}`
  }
  if (isOfflineReplayActive()) {
    config.headers = config.headers ?? {}
    config.headers[OFFLINE_REPLAY_HEADER] = "1"
  }
  return config
})

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean
}

let refreshPromise: Promise<string> | null = null
let isLogoutInProgress = false

/**
 * À appeler AVANT la requête POST /auth/logout.
 *
 * Un refresh en vol renvoie un nouveau cookie refresh_token (rotation). Si le
 * logout part pendant ce temps, sa réponse efface le cookie puis la réponse du
 * refresh le repose : l'utilisateur déconnecté est rétabli au rechargement.
 * On attend donc la fin du refresh en cours (le logout enverra ainsi le cookie
 * le plus récent) et on bloque tout nouveau refresh jusqu'à `endLogout()`.
 */
export const beginLogout = async (): Promise<void> => {
  isLogoutInProgress = true
  if (refreshPromise) {
    try {
      await refreshPromise
    } catch {
      // Un refresh en échec ne bloque pas la déconnexion.
    }
  }
}

export const endLogout = (): void => {
  isLogoutInProgress = false
}

/**
 * Refresh unique et partagé (single-flight). Le refresh token est à rotation : un
 * second POST /auth/refresh avec le même cookie est refusé. La restauration de
 * session au démarrage et l'intercepteur 401 (ex. synchro hors ligne lancée avant
 * que le jeton existe) passent TOUS par cette fonction, sinon ils se disputent le
 * cookie et le perdant déconnecte l'utilisateur à chaque actualisation.
 * Ne touche à aucun store : chaque appelant range le jeton où il le doit.
 */
export const requestSharedTokenRefresh = async (): Promise<string> => {
  if (isLogoutInProgress) {
    throw new Error("Déconnexion en cours")
  }
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await axios.post<{ accessToken: string }>(
        "/auth/refresh",
        {},
        {
          baseURL: import.meta.env.VITE_API_URL,
          withCredentials: true,
        }
      )
      return response.data.accessToken
    })().finally(() => {
      refreshPromise = null
    })
  }

  return refreshPromise as Promise<string>
}

const requestTokenRefresh = async (): Promise<string | null> => {
  const newAccessToken = await requestSharedTokenRefresh()
  if (window.location.pathname.startsWith("/parent")) {
    useParentAuthStore.getState().setAccessToken(newAccessToken)
  } else {
    useAuthStore.getState().setAccessToken(newAccessToken)
  }
  return newAccessToken
}

/** Fin de session prouvée par le serveur : déconnexion (file hors ligne gardée) et page de connexion. */
export const redirectToSessionExpired = (): void => {
  // Déconnexion volontaire en cours : la navigation vers la page de connexion
  // est gérée par l'appelant, pas de redirection « session expirée ».
  if (isLogoutInProgress) return
  const isParentPortal = window.location.pathname.startsWith("/parent")
  const isAlreadyOnLogin = window.location.pathname === getLoginPathForPathname(window.location.pathname)
  const hasSessionExpiredReason = new URLSearchParams(window.location.search).get("reason") === "session_expired"
  if (isParentPortal) {
    useParentAuthStore.getState().logout()
  } else {
    const authState = useAuthStore.getState()
    // Garder la queue offline lors d'une session expirée (401) - les actions
    // mises en queue avant l'expiration (check-in, QR, pointage) doivent être
    // rejouées après reconnexion, sinon le prof perd tout son travail offline.
    authState.logout({ keepOfflineQueue: true })
  }
  queryClient.clear()
  if (isAlreadyOnLogin && hasSessionExpiredReason) {
    return
  }
  window.location.href = `${getLoginPathForPathname(window.location.pathname)}?reason=session_expired`
}

const redirectToMaintenance = (message?: string): void => {
  const encoded = encodeURIComponent(message ?? "Mise à jour en cours")
  window.location.href = `/maintenance?message=${encoded}`
}

apiClient.interceptors.response.use(
  (response) => {
    reportServerReachable(true)
    return response
  },
  async (error: AxiosError) => {
    // Pas de réponse (serveur éteint, réseau coupé) : le bandeau hors ligne s'affiche même si le navigateur se croit en ligne.
    // Une annulation volontaire ou un délai dépassé ne prouvent rien : on ne les compte pas.
    if (error.response) reportServerReachable(true)
    else if (error.code === "ERR_NETWORK") reportServerReachable(false)
    const originalRequest = error.config as RetryableRequestConfig | undefined

    if (!originalRequest) {
      return Promise.reject(error)
    }

    const isUnauthorized = error.response?.status === 401
    const payload = error.response?.data as { error?: string; message?: string; code?: string } | undefined
    const isMaintenance = error.response?.status === 503 && payload?.code === "MAINTENANCE_MODE"
    const isForbidden = error.response?.status === 403
    const requestUrl = originalRequest.url ?? ""
    const isAuthEndpoint = requestUrl.includes("/auth/")
    const isPublicUnauthEndpoint =
      requestUrl.includes("/school/info") ||
      requestUrl.includes("/school/public-info") ||
      requestUrl.includes("/settings/public")

    if (isMaintenance) {
      redirectToMaintenance(payload?.error ?? payload?.message)
      return Promise.reject(error)
    }

    if (isForbidden) {
      const payload = error.response?.data as
        | { code?: string; error?: string; redirect?: string }
        | undefined
      if (payload?.code === "TENANT_SUSPENDED") {
        redirectToMaintenance(payload.error ?? "Abonnement suspendu - contactez l'administration")
        return Promise.reject(error)
      }
    }

    if (isUnauthorized && !originalRequest._retry && !isAuthEndpoint && !isPublicUnauthEndpoint) {
      originalRequest._retry = true

      try {
        const newAccessToken = await requestTokenRefresh()

        if (!newAccessToken) {
          redirectToSessionExpired()
          return Promise.reject(error)
        }

        originalRequest.headers = originalRequest.headers ?? {}
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
        return apiClient(originalRequest)
      } catch (refreshError) {
        // Réseau coupé ou serveur en erreur pendant le refresh : la session n'est pas invalidée.
        // L'erreur repart sans statut, pour que la file hors ligne la rejoue plus tard.
        if (isNetworkUnavailable(refreshError)) {
          return Promise.reject(
            new ApiError(userMessageOf(refreshError, "Connexion au serveur impossible. Réessayez."), { cause: refreshError })
          )
        }
        redirectToSessionExpired()
      }
    }

    const friendlyMessage = friendlyApiMessage(payload?.error ?? payload?.message, error.message, error.response?.status)

    return Promise.reject(
      new ApiError(friendlyMessage, {
        status: error.response?.status,
        code: payload?.code,
        cause: error,
      })
    )
  }
)
