import { MutationCache, QueryClient } from "@tanstack/react-query"
import type { QueryKey } from "@tanstack/react-query"
import { del, get, set } from "idb-keyval"

import { markActionItemsStale } from "./action-surface-freshness"

const QUERY_CACHE_STORAGE_KEY = "edutrack-query-cache-v1"
const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000
const QUERY_CACHE_SAVE_DEBOUNCE_MS = 750
const NON_PERSISTED_QUERY_PREFIXES = new Set([
  "auth",
  "admin",
  "parent-auth",
])

type PersistedQuery = {
  queryKey: QueryKey
  data: unknown
  updatedAt: number
}

type PersistedQueryCache = {
  version: 1
  savedAt: number
  /** Propriétaire du cache (`école:utilisateur` ou `parent:id`) - audit F-T5-03. */
  owner?: string
  queries: PersistedQuery[]
}

const isBrowser = typeof window !== "undefined"

const shouldPersistQuery = (queryKey: QueryKey): boolean => {
  const [prefix] = queryKey
  return typeof prefix === "string" && !NON_PERSISTED_QUERY_PREFIXES.has(prefix)
}

/**
 * Propriétaire du cache persisté, lu depuis les sessions mémorisées (sans
 * jeton). Les appareils de l'école sont partagés : le cache d'un compte ne doit
 * jamais être restauré ni montré à un autre (audit F-T5-03).
 */
export const resolveQueryCacheOwner = (): string | null => {
  if (!isBrowser) return null
  try {
    if (window.location.pathname.startsWith("/parent")) {
      const parent = JSON.parse(window.localStorage.getItem("parent-auth") ?? "null") as
        | { state?: { user?: { id?: string } | null } }
        | null
      return parent?.state?.user?.id ? `parent:${parent.state.user.id}` : null
    }
    const staff = JSON.parse(window.localStorage.getItem("edutrack-auth-snapshot-v1") ?? "null") as
      | { user?: { id?: string; schemaName?: string } }
      | null
    return staff?.user?.id ? `${staff.user.schemaName ?? ""}:${staff.user.id}` : null
  } catch {
    return null
  }
}

const removePersistedQueryCache = async (): Promise<void> => {
  try {
    await del(QUERY_CACHE_STORAGE_KEY)
  } catch {
    // Un stockage IndexedDB indisponible ne doit pas empêcher le rendu de l'app.
  }
}

/**
 * Sources uniques des alertes directeur et des pastilles du menu : après toute mutation réussie
 * elles sont rechargées (le serveur recalcule les actions prioritaires à la lecture), sans rechargement de page.
 */
export const ACTION_SURFACE_QUERY_KEYS: ReadonlyArray<QueryKey> = [
  ["dashboard", "action-items"],
  ["validations", "pending", "count"],
  ["conduct", "decision-workspace"],
]

let actionSurfaceTimer: ReturnType<typeof setTimeout> | null = null
const refreshActionSurfaces = (): void => {
  if (actionSurfaceTimer !== null) return
  // Regroupe les mutations rapprochées (sélection groupée, mutations en chaîne) en un seul rechargement.
  actionSurfaceTimer = setTimeout(() => {
    actionSurfaceTimer = null
    markActionItemsStale()
    for (const queryKey of ACTION_SURFACE_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey })
  }, 300)
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({ onSuccess: refreshActionSurfaces }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
      // 30s stale window: two refetches within that window dedupe to a single request.
      // Live data (attendance/dashboard) overrides this per-query.
      staleTime: 30_000,
      gcTime: 24 * 60 * 60_000,
      // offlineFirst : la query part toujours, même si onlineManager dit
      // offline. Si elle échoue, Workbox/cache TanStack persiste la réponse
      // précédente - donc l'UI continue à montrer les dernières données
      // chargées. Sans ça, en offline les queries restent en `pending` ad
      // vitam et affichent un état vide même si le cache contient les data.
      networkMode: "offlineFirst",
    },
    mutations: {
      retry: 0,
      // Les mutations offline passent par useOfflineMutation qui queue
      // explicitement. networkMode: "offlineFirst" ici évite que TanStack
      // mette en pause les mutations passantes (validations, etc.) quand
      // onlineManager croit à tort qu'on est offline.
      networkMode: "offlineFirst",
    },
  },
})

let cacheRestoreCompleted = false

export const isQueryCacheRestored = (): boolean => cacheRestoreCompleted

export async function restoreQueryCache(): Promise<void> {
  if (!isBrowser) {
    cacheRestoreCompleted = true
    return
  }

  try {
    const cache = await get<PersistedQueryCache>(QUERY_CACHE_STORAGE_KEY)
    if (!cache) return

    const owner = resolveQueryCacheOwner()
    if (
      cache.version !== 1 ||
      Date.now() - cache.savedAt > QUERY_CACHE_MAX_AGE_MS ||
      !owner ||
      cache.owner !== owner
    ) {
      await removePersistedQueryCache()
      return
    }

    for (const query of cache.queries) {
      if (!shouldPersistQuery(query.queryKey)) continue
      // Réponse tardive d'IndexedDB : une donnée plus récente déjà chargée du serveur est conservée.
      if ((queryClient.getQueryState(query.queryKey)?.dataUpdatedAt ?? 0) >= query.updatedAt) continue
      queryClient.setQueryData(query.queryKey, query.data, { updatedAt: query.updatedAt })
      // L'instantané peut précéder la dernière action (écriture différée, page rechargée aussitôt) :
      // il s'affiche tout de suite, y compris hors ligne, mais reste à revérifier auprès du serveur
      // dès qu'un écran le lit en ligne, sans attendre la fin du staleTime (défaut du 05/12).
      void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true, refetchType: "none" })
    }
  } catch {
    await removePersistedQueryCache()
  } finally {
    // Le flag autorise App.tsx à débloquer le rendu : sans cela, on
    // affiche des pages vides en offline parce que les useQuery partent
    // avant que setQueryData ait écrit le cache hydraté.
    cacheRestoreCompleted = true
  }
}

/** IndexedDB peut ne jamais répondre (appareil réveillé après une longue absence) : le cache est facultatif. */
export const QUERY_CACHE_MAX_WAIT_MS = 3_000

/** Résolue quand le cache est relu, ou après QUERY_CACHE_MAX_WAIT_MS : l'ouverture n'attend pas plus. */
export function whenQueryCacheReady(maxWaitMs: number = QUERY_CACHE_MAX_WAIT_MS): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, maxWaitMs)
    void queryCacheRestorePromise.finally(() => {
      window.clearTimeout(timer)
      resolve()
    })
  })
}

let pendingCacheWrite: Promise<void> = Promise.resolve()

/** Write the current cache immediately after a mutation changes school population. */
export function persistQueryCacheNow(client: QueryClient = queryClient): Promise<void> {
  if (!isBrowser) return Promise.resolve()

  const queries = client
    .getQueryCache()
    .findAll()
    .filter((query) => query.state.status === "success")
    .filter((query) => query.state.data !== undefined)
    .filter((query) => shouldPersistQuery(query.queryKey))
    .map((query) => ({
      queryKey: query.queryKey,
      data: query.state.data,
      updatedAt: query.state.dataUpdatedAt,
    }))

  // Serialize writes so a pending debounce cannot restore a pre-confirmation
  // snapshot after the explicit post-confirmation write.
  const owner = resolveQueryCacheOwner()
  pendingCacheWrite = pendingCacheWrite.then(async () => {
    try {
      // Pas de session identifiée ou cache vidé (déconnexion) : rien ne doit
      // rester sur l'appareil.
      if (!owner || queries.length === 0) {
        await removePersistedQueryCache()
        return
      }
      await set(QUERY_CACHE_STORAGE_KEY, { version: 1, savedAt: Date.now(), owner, queries })
    } catch {
      // Quota dépassé : on garde le cache mémoire et on évite de casser l'app.
    }
  })
  return pendingCacheWrite
}

function installQueryCachePersistence(): void {
  if (!isBrowser) return

  let saveTimer: number | null = null
  queryClient.getQueryCache().subscribe(() => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer)
    }
    // Cache vidé (déconnexion, session expirée) : purge immédiate, sans attendre
    // le délai d'écriture - une redirection pourrait l'empêcher (F-T5-03).
    if (queryClient.getQueryCache().getAll().length === 0) {
      saveTimer = null
      void removePersistedQueryCache()
      return
    }

    saveTimer = window.setTimeout(() => {
      saveTimer = null
      void persistQueryCacheNow()
    }, QUERY_CACHE_SAVE_DEBOUNCE_MS)
  })
  // Fermeture ou rechargement pendant le délai d'écriture : on écrit sans attendre (au mieux).
  window.addEventListener("pagehide", () => {
    if (saveTimer === null) return
    window.clearTimeout(saveTimer)
    saveTimer = null
    void persistQueryCacheNow()
  })
}

export const queryCacheRestorePromise = restoreQueryCache()
installQueryCachePersistence()
