import { useNavigate, useLocation } from "react-router-dom"

import { PRESENTATION_PATH } from "@/modules/welcome/welcome.paths"
import { useAideStore } from "@/shared/aide/aide.store"
import { useAide } from "@/shared/aide/useAide"
import { ProfileMenuSheet } from "@/shared/components/layout/ProfileMenuSheet"
import { useAuthStore } from "@/shared/store/auth.store"

type TeacherProfileMenuProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ouvre la fenêtre « Application et notifications ». */
  onDeviceSetup: () => void
  onLogout: () => void
}

/** Délai laissé au panneau du bas pour se refermer avant d'ouvrir l'aide ou une fenêtre (évite deux volets superposés). */
const HELP_OPEN_DELAY_MS = 150

/**
 * Panneau du bas ouvert par le bouton profil du professeur : identité, apparence, aide, présentation et déconnexion.
 * « Aide et support » est le seul point d'entrée de l'aide : il ouvre l'aide de l'écran courant (qui renvoie vers
 * « Toute l'aide »), ou le centre d'aide quand l'écran n'a pas d'aide propre.
 */
export function TeacherProfileMenu({ open, onOpenChange, onDeviceSetup, onLogout }: TeacherProfileMenuProps) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const user = useAuthStore((state) => state.user)
  const { available: pageHelpAvailable, markOpened } = useAide()
  const setHelpPanelOpen = useAideStore((state) => state.setPanelOpen)

  const openHelp = () => {
    onOpenChange(false)
    if (pathname === "/aide") return
    if (!pageHelpAvailable) {
      navigate("/aide")
      return
    }
    window.setTimeout(() => {
      setHelpPanelOpen(true)
      markOpened()
    }, HELP_OPEN_DELAY_MS)
  }

  // La présentation ramène ensuite à l'écran d'où on l'a ouverte.
  const openPresentation = () => {
    onOpenChange(false)
    navigate(PRESENTATION_PATH, { state: { returnTo: `${pathname}${search}` } })
  }

  return (
    <ProfileMenuSheet
      open={open}
      onOpenChange={onOpenChange}
      name={user?.name ?? "Professeur"}
      subtitle="Professeur · IvoirEdu"
      photoUrl={user?.profilePhotoUrl}
      onHelp={openHelp}
      onPresentation={openPresentation}
      onDeviceSetup={() => {
        onOpenChange(false)
        window.setTimeout(onDeviceSetup, HELP_OPEN_DELAY_MS)
      }}
      onLogout={onLogout}
    />
  )
}
