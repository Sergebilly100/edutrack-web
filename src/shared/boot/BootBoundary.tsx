import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react"

import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { getLoginPathForPathname } from "@/shared/lib/login-path"
import { isMainPublicDomain } from "@/shared/lib/public-site"
import { readAuthSnapshot, useAuthStore } from "@/shared/store/auth.store"
import { BootCrashBoundary } from "./BootCrashBoundary"
import { BootScreen } from "./BootScreen"
import { BootUnreachableScreen } from "./BootUnreachableScreen"
import { isParentPortalPath, isPublicPage } from "./boot-destination"
import { removeBootShell, whenBootLogoSeen } from "./boot-shell"
import { useBootStore } from "./boot.store"
import { continueOffline } from "./offline-session"

export const SLOW_AFTER_MS = 4_000
export const UNREACHABLE_AFTER_MS = 12_000
/** Délai, une fois la session prête, au-delà duquel le premier écran est jugé bloqué. */
export const STALLED_AFTER_MS = 8_000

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

/** Vrai quand `active` dure depuis STALLED_AFTER_MS sans que le premier écran soit apparu. */
function useStalled(active: boolean): boolean {
  const [stalled, setStalled] = useState(false)
  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => setStalled(true), STALLED_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [active])
  return stalled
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
 * - Application (connexion, actualisation avec session) : le logo a le temps d'être vu.
 * - Site public : aucune attente ajoutée.
 * - Serveur lent : « Continuer hors ligne » si une session est mémorisée, sinon « Réessayer ».
 * - Premier écran qui ne vient pas (code introuvable, réseau figé au réveil) : « Réessayer » plutôt qu'un logo sans fin.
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
  const [isLogoDone, setLogoDone] = useState(false)
  const [isRevealed, setRevealed] = useState(false)
  const [isCrashed, setCrashed] = useState(false)

  const opensOnLogin = !isPublic && !hasStaffSession && !hasParentSession
  const isUnreachable = !isRevealed && opensOnLogin && (ready ? noResponse : waited === "long" && !canContinue)
  const isStalled = useStalled(ready && !isRevealed && !isUnreachable) || isCrashed
  const canReveal = ready && isScreenMounted && !isUnreachable && (isPublic || isLogoDone)
  const markScreenMounted = useCallback(() => setScreenMounted(true), [])
  const markCrashed = useCallback(() => setCrashed(true), [])

  useEffect(() => {
    if (!ready || isPublic || isRevealed) return
    let cancelled = false
    const loginCode = opensOnLogin ? preloadLogin(getLoginPathForPathname(pathname)) : undefined
    void Promise.allSettled([whenBootLogoSeen(), loginCode]).then(() => {
      if (!cancelled) setLogoDone(true)
    })
    return () => {
      cancelled = true
    }
  }, [ready, isPublic, opensOnLogin, isRevealed, pathname, preloadLogin])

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
        <BootScreen
          slow={!ready && waited !== "short" && canContinue}
          stalled={isStalled}
          onContinue={continueOffline}
          onRetry={() => window.location.reload()}
        />
      )}
      {ready && !isUnreachable ? (
        <BootCrashBoundary onCrash={markCrashed}>
          <Suspense fallback={fallback}>
            {children}
            <FirstScreen onMount={markScreenMounted} />
          </Suspense>
        </BootCrashBoundary>
      ) : null}
    </>
  )
}
