import { useCallback, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronDown, ChevronLeft, GraduationCap } from "lucide-react"
import { Link, useLocation } from "react-router-dom"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { logout } from "@/modules/auth/auth.api"
import { LogoutOfflineGuardDialog } from "@/shared/components/LogoutOfflineGuardDialog"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { OfflineQueueBadge } from "@/shared/components/OfflineQueueBadge"
import { TEACHER_HEADER_OVERLAP, useTeacherBand } from "@/shared/components/layout/TeacherBand"
import { TeacherNotificationBell } from "@/shared/components/layout/TeacherNotificationBell"
import { TeacherProfileMenu } from "@/shared/components/layout/TeacherProfileMenu"
import { DeviceInviteDialog } from "@/shared/pwa/DeviceInviteDialog"
import {
  useLogoutWithOfflineGuard,
  type LogoutExecutorOptions,
} from "@/shared/hooks/useLogoutWithOfflineGuard"
import { useAuthStore } from "@/shared/store/auth.store"
import { getInitials } from "@/shared/utils/avatar"

/** Écrans dont les actions fonctionnent hors ligne (pointage, appel, accueil du jour) : le message rassure au lieu d'avertir. */
const OFFLINE_CAPABLE_PATHS = ["/dashboard", "/attendance"]
const isOfflineCapablePath = (pathname: string) =>
  OFFLINE_CAPABLE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))

const BAND_CONTROL = "h-11 w-11 rounded-button border-0 bg-white/15 text-band-foreground shadow-none hover:translate-y-0 hover:bg-white/25 hover:text-band-foreground"

/**
 * Bandeau bleu commun à tous les écrans de l'espace professeur (ligne 1 : logo, cloche, profil).
 * Le titre de l'écran vient de <TeacherPageBand>, rendu dans l'emplacement ci-dessous.
 * Le nom du professeur n'y figure pas : il est dans le menu profil.
 */
export function TeacherTopBar({ children }: { children?: ReactNode } = {}) {
  const user = useAuthStore((state) => state.user)
  const logoutStore = useAuthStore((state) => state.logout)
  const queryClient = useQueryClient()
  const { page, compact: titleScrolled, scrolled } = useTeacherBand()
  const { pathname } = useLocation()
  const compact = titleScrolled && page !== null
  // L'ombre n'apparaît que lorsque la ligne 1 flotte au-dessus du contenu (pas devant le bandeau bleu).
  const floating = scrolled && (!page || compact)
  const [menuOpen, setMenuOpen] = useState(false)
  const [deviceInviteOpen, setDeviceInviteOpen] = useState(false)

  const performLogout = useCallback(
    async ({ keepOfflineQueue }: LogoutExecutorOptions) => {
      try {
        await logout()
      } finally {
        logoutStore({ keepOfflineQueue })
        queryClient.clear()
      }
    },
    [logoutStore, queryClient]
  )

  const { confirmOpen, setConfirmOpen, pendingCount, requestLogout, confirmLogout } =
    useLogoutWithOfflineGuard((options) => void performLogout(options), { alwaysConfirm: true })

  const name = user?.name ?? "Professeur"

  return (
    <header
      className={cn(
        // Coins arrondis permanents : le bandeau d'écran passe dessous (voir TEACHER_HEADER_OVERLAP).
        "relative z-30 shrink-0 rounded-b-band bg-band pb-3 text-band-foreground",
        TEACHER_HEADER_OVERLAP,
      )}
    >
      {/* Ombre portée sur une couche à part : seule son opacité s'anime (pas de repeinture du flou au défilement). */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 rounded-b-band shadow-nav transition-opacity duration-200 ease-out motion-reduce:transition-none",
          floating ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="relative mx-auto w-full max-w-lg px-5 pt-[max(env(safe-area-inset-top),0.75rem)] lg:max-w-4xl">
        <div className="relative flex min-h-11 items-center justify-between gap-3">
          {/* Les deux identités se superposent et se fondent l'une dans l'autre (pas de saut de largeur). */}
          <div className={cn("flex min-w-0 items-center gap-3 transition-opacity duration-300 ease-out", compact ? "pointer-events-none opacity-0" : "opacity-100")} aria-hidden={compact}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-white text-primary" aria-hidden="true">
              <img src="/logo-white.webp" alt="Logo white IvoirEdu"/>
            </span>
            <div className="min-w-0">
              <p className="truncate text-section font-extrabold leading-tight">IvoirEdu</p>
              <p className="truncate text-[13px] leading-tight text-band-muted">Professeur</p>
            </div>
          </div>
          {page ? (
            <div className={cn("absolute inset-y-0 left-0 right-36 flex min-w-0 items-center gap-1 transition-opacity duration-300 ease-out", compact ? "opacity-100" : "pointer-events-none opacity-0")} aria-hidden={!compact}>
              {page.back ? (
                <Button variant="ghost" size="icon" className={cn(BAND_CONTROL, "-ml-2 shrink-0 bg-transparent")} asChild>
                  <Link to={page.back.to} aria-label={page.back.label} tabIndex={compact ? 0 : -1}>
                    <ChevronLeft className="!size-5" aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
              <p className="truncate text-section font-extrabold">{page.title}</p>
            </div>
          ) : null}

          <div className="flex shrink-0 items-center gap-2">
            <OfflineQueueBadge />
            <span data-tour="teacher-dashboard-notifications" className="flex"><TeacherNotificationBell className={BAND_CONTROL} indicator="dot" /></span>
            <Button
              type="button"
              variant="ghost"
              aria-label="Ouvrir le menu du profil"
              aria-haspopup="dialog"
              className="h-11 gap-1 rounded-full border-0 bg-white/15 pl-1.5 pr-3 text-band-foreground hover:translate-y-0 hover:bg-white/25 hover:text-band-foreground"
              onClick={() => setMenuOpen(true)}
            >
              <Avatar className="h-8 w-8">
                <AvatarImage src={user?.profilePhotoUrl ?? undefined} alt="" />
                <AvatarFallback className="bg-white text-xs font-extrabold text-brand-strong">{getInitials(name)}</AvatarFallback>
              </Avatar>
              <ChevronDown className="!size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <OfflineIndicator appearance="chip" offlineCapable={isOfflineCapablePath(pathname)} />
      </div>
      {children}

      <TeacherProfileMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        onDeviceSetup={() => setDeviceInviteOpen(true)}
        onLogout={() => {
          setMenuOpen(false)
          requestLogout()
        }}
      />
      {/* Invitation à installer l'application et activer les notifications : seule sur l'accueil, à la demande ailleurs. */}
      <DeviceInviteDialog audience="user" open={deviceInviteOpen} onOpenChange={setDeviceInviteOpen} autoOpen={pathname === "/dashboard"} />
      <LogoutOfflineGuardDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        pendingCount={pendingCount}
        onConfirm={confirmLogout}
      />
    </header>
  )
}

