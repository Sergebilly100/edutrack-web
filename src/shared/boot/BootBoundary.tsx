import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react"

import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { getLoginPathForPathname } from "@/shared/lib/login-path"
import { isMainPublicDomain } from "@/shared/lib/public-site"
import { readAuthSnapshot, useAuthStore } from "@/shared/store/auth.store"
import { BootScreen } from "./BootScreen"
import { BootUnreachableScreen } from "./BootUnreachableScreen"
import { isParentPortalPath, isPublicPage } from "./boot-destination"
import { removeBootShell, whenBootAnimationDone } from "./boot-shell"
import { useBootStore } from "./boot.store"
import { continueOffline } from "./offline-session"

export const SLOW_AFTER_MS = 4_000
export const UNREACHABLE_AFTER_MS = 12_000

type Waited = "short" | "slow" | "long"

function useWaited(ready: boolean): Waited {
  const [waited, setWaited] = useState<Waited>("short")
  useEffect(() => {
    if (ready) return
    const slow = window.setTimeout(() => setWaited("slow"), SLOW_AFTER_MS)
    const long = window.setTimeout(() => setWaited("long"), UNREACHABLE_AFTER_MS)
    return () => {
      window.clearTimeout(slow)
      window.clearTimeout(long)
    }
  }, [ready])
  return waited
}

/** Signale que le premier écran est monté (son code est chargé). */
function FirstScreen({ onMount }: { onMount: () => void }) {
  useEffect(onMount, [onMount])
  return null
}

type BootBoundaryProps = {
  /** Session restaurée et cache hors ligne relu. */
  ready: boolean
  /** Charge le code de la page de connexion avant de retirer le logo. */
  preloadLogin: (loginPath: string) => Promise<unknown>
  fallback: ReactNode
  children: ReactNode
}

/**
 * Ouverture de l'application : le logo reste affiché jusqu'au premier écran.
 * - Session active ou site public : aucune attente ajoutée.
 * - Vers une page de connexion : l'animation du logo se termine d'abord.
 * - Serveur lent : « Continuer hors ligne » si une session est mémorisée, sinon « Réessayer ».
 */
export function BootBoundary({ ready, preloadLogin, fallback, children }: BootBoundaryProps) {
  // Destination demandée à l'ouverture, avant toute redirection.
  const [pathname] = useState(() => window.location.pathname)
  const [isPublic] = useState(() => isPublicPage(window.location.pathname, isMainPublicDomain()))
  const [canContinue] = useState(() => !isPublic && !isParentPortalPath(window.location.pathname) && readAuthSnapshot() !== null)
  const hasStaffSession = useAuthStore((state) => state.user !== null)
  const hasParentSession = useParentAuthStore((state) => state.user !== null)
  const noResponse = useBootStore((state) => state.noResponse)
  const waited = useWaited(ready)
  const [isScreenMounted, setScreenMounted] = useState(false)
  const [isLoginReady, setLoginReady] = useState(false)
  const [isRevealed, setRevealed] = useState(false)

  const opensOnLogin = !isPublic && !hasStaffSession && !hasParentSession
  const isUnreachable = !isRevealed && opensOnLogin && (ready ? noResponse : waited === "long" && !canContinue)
  const canReveal = ready && isScreenMounted && !isUnreachable && (!opensOnLogin || isLoginReady)
  const markScreenMounted = useCallback(() => setScreenMounted(true), [])

  useEffect(() => {
    if (!ready || !opensOnLogin || isRevealed) return
    let cancelled = false
    void Promise.allSettled([whenBootAnimationDone(), preloadLogin(getLoginPathForPathname(pathname))]).then(() => {
      if (!cancelled) setLoginReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [ready, opensOnLogin, isRevealed, pathname, preloadLogin])

  useEffect(() => {
    if (!canReveal || isRevealed) return
    removeBootShell()
    setRevealed(true)
  }, [canReveal, isRevealed])

  return (
    <>
      {isRevealed ? null : isUnreachable ? (
        <BootUnreachableScreen onRetry={() => window.location.reload()} />
      ) : (
        <BootScreen slow={!ready && waited !== "short" && canContinue} onContinue={continueOffline} />
      )}
      {ready && !isUnreachable ? (
        <Suspense fallback={fallback}>
          {children}
          <FirstScreen onMount={markScreenMounted} />
        </Suspense>
      ) : null}
    </>
  )
}
