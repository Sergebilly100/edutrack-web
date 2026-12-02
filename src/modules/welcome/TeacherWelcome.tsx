import { useLocation, useNavigate } from "react-router-dom"

import { useAideStore } from "@/shared/aide/aide.store"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { PresentationFlow } from "./components/PresentationFlow"
import { teacherSlides } from "./teacher-presentation"

type TeacherWelcomeProps = {
  /** `ready` : première connexion ; `replay` : « Revoir la présentation » depuis le menu du profil ou l'aide. */
  mode: "ready" | "replay"
}

export default function TeacherWelcome({ mode }: TeacherWelcomeProps) {
  const navigate = useNavigate()
  const labels = useStudentLabels()
  const requestTour = useAideStore((state) => state.requestTour)
  const isReplay = mode === "replay"
  // Revue : retour à l'écran d'où le menu du profil l'a ouverte ; sans indication, au centre d'aide.
  const openedFrom = (useLocation().state as { returnTo?: string } | null)?.returnTo
  const returnTo = isReplay ? openedFrom ?? "/aide" : "/dashboard"
  const finishLabel = !isReplay ? "Aller à l’accueil" : returnTo === "/aide" ? "Retour à l’aide" : "Terminer"
  const leave = () => navigate(returnTo, { replace: true })
  // La visite guidée ne démarre que sur demande : l'accueil la lance en arrivant.
  const showOnScreen = () => {
    requestTour("teacher-dashboard")
    navigate("/dashboard", { replace: true })
  }

  return (
    <PresentationFlow
      slides={teacherSlides(labels)}
      audience="user"
      finish={{ label: finishLabel, onClick: leave }}
      finishSecondary={{ label: "Me montrer à l’écran", onClick: showOnScreen }}
      onSkip={leave}
    />
  )
}
