import { Suspense, useEffect, useRef, useState } from "react"
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { logout as logoutRequest } from "@/modules/auth/auth.api"
import { fetchParentSchoolInfo } from "@/modules/parent-portal/parent.api"
import { ParentBottomNav } from "@/modules/parent-portal/ParentBottomNav"
import { ParentTopBar } from "@/modules/parent-portal/ParentTopBar"
import { ParentCardsSkeleton } from "@/modules/parent-portal/ParentUi"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { PARENT_PRESENTATION_PATH } from "@/modules/welcome/welcome.paths"
import { AideButton } from "@/shared/aide/AideButton"
import { useAideStore } from "@/shared/aide/aide.store"
import { useAide } from "@/shared/aide/useAide"
import { LogoutOfflineGuardDialog } from "@/shared/components/LogoutOfflineGuardDialog"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { TourGuide } from "@/shared/components/TourGuide"
import { ProfileMenuSheet } from "@/shared/components/layout/ProfileMenuSheet"
import { DeviceInviteDialog } from "@/shared/pwa/DeviceInviteDialog"
import { SkipLink } from "@/shared/components/SkipLink"
import { MAIN_CONTENT_ID, useRouteFocus } from "@/shared/hooks/useRouteFocus"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { parentPortalTourSteps } from "@/shared/lib/tour-steps"

export default function ParentPortalLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const user = useParentAuthStore((state) => state.user)
  const logout = useParentAuthStore((state) => state.logout)
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [deviceInviteOpen, setDeviceInviteOpen] = useState(false)
  const { available: helpAvailable, markOpened: markHelpOpened } = useAide()
  const setHelpPanelOpen = useAideStore((state) => state.setPanelOpen)
  useQuery({
    queryKey: ["parent", "school-info"],
    queryFn: fetchParentSchoolInfo,
    enabled: Boolean(user),
  })
  const tour = useTourGuide("parent-portal", true)
  const mainRef = useRef<HTMLElement>(null)
  useRouteFocus(mainRef)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "auto"
    // Habillage du portail parent (tokens de index.css) : posé sur <html> pour atteindre aussi les panneaux en portail.
    document.documentElement.classList.add("parent-space")
    return () => {
      document.body.style.overflow = previousOverflow
      document.documentElement.classList.remove("parent-space")
    }
  }, [])

  const performLogout = async () => {
    try {
      await logoutRequest()
    } finally {
      logout()
      navigate("/parent/login", { replace: true })
    }
  }

  // « Aide et support » ouvre l'aide de la page courante (panneau hébergé plus bas, sans bouton d'en-tête).
  const openHelp = () => {
    setMenuOpen(false)
    window.setTimeout(() => {
      setHelpPanelOpen(true)
      markHelpOpened()
    }, 150)
  }

  if (!user) {
    return <Navigate to="/parent/login" replace />
  }
  if (user.mustChangePassword && location.pathname !== "/parent/first-login-password") {
    return <Navigate to="/parent/first-login-password" replace />
  }

  const parentName = user.fullName ?? "Parent"

  return (
    <>
      <TourGuide
        steps={parentPortalTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
      <SkipLink />
      <AideButton hideTrigger />
      {/* h-dvh + overflow-y-auto : le body a overflow:hidden, c'est donc ce
          conteneur qui porte le défilement. L'en-tête reste collé en haut. */}
      <div className="h-dvh overflow-y-auto overscroll-y-contain bg-background text-base text-foreground">
        <ParentTopBar name={parentName} showBell={!user.mustChangePassword} onOpenMenu={() => setMenuOpen(true)} />

        <ProfileMenuSheet
          open={menuOpen}
          onOpenChange={setMenuOpen}
          name={parentName}
          subtitle="Parent"
          onHelp={helpAvailable ? openHelp : undefined}
          onPresentation={user.mustChangePassword ? undefined : () => {
            setMenuOpen(false)
            navigate(PARENT_PRESENTATION_PATH)
          }}
          onDeviceSetup={user.mustChangePassword ? undefined : () => {
            setMenuOpen(false)
            window.setTimeout(() => setDeviceInviteOpen(true), 150)
          }}
          onLogout={() => {
            setMenuOpen(false)
            setLogoutConfirmOpen(true)
          }}
        />
        {/* Invitation à installer l'application et activer les notifications : seule sur l'accueil, à la demande ailleurs. */}
        <DeviceInviteDialog
          audience="parent"
          open={deviceInviteOpen}
          onOpenChange={setDeviceInviteOpen}
          autoOpen={!user.mustChangePassword && location.pathname === "/parent/dashboard"}
        />
        <LogoutOfflineGuardDialog
          open={logoutConfirmOpen}
          onOpenChange={setLogoutConfirmOpen}
          pendingCount={0}
          onConfirm={() => {
            setLogoutConfirmOpen(false)
            void performLogout()
          }}
        />

        {/* pb-32 : place réservée sous le contenu pour la barre flottante (64 px + marge de 20 px). */}
        <main ref={mainRef} id={MAIN_CONTENT_ID} tabIndex={-1} className="mx-auto w-full max-w-2xl space-y-2 px-3 pb-32 pt-2 outline-none">
          <OfflineIndicator appearance="card" />
          {/* Suspense local : charger l'écran suivant ne remplace pas toute la page (barre du haut, menu du bas) par le chargeur de session. */}
          <Suspense fallback={<ParentCardsSkeleton label="Chargement de l'écran" count={3} cardClassName="h-24" />}>
            <Outlet />
          </Suspense>
        </main>

        <ParentBottomNav />
      </div>
    </>
  )
}
