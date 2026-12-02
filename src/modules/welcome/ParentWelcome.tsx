import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"

import { schoolInfoQuery } from "@/shared/api/school-info.query"
import { PresentationFlow } from "./components/PresentationFlow"
import { parentSlides } from "./parent-presentation"

type ParentWelcomeProps = {
  /** `ready` : première connexion ; `replay` : « Revoir la présentation » depuis le menu du profil. */
  mode: "ready" | "replay"
}

export default function ParentWelcome({ mode }: ParentWelcomeProps) {
  const navigate = useNavigate()
  const smsMode = useQuery({ ...schoolInfoQuery, retry: false, select: (data) => data.sms_mode ?? null }).data
  const leave = () => navigate("/parent/dashboard", { replace: true })

  return (
    <PresentationFlow
      slides={parentSlides(smsMode)}
      audience="parent"
      finish={{ label: mode === "replay" ? "Terminer" : "Voir mon enfant", onClick: leave }}
      onSkip={leave}
    />
  )
}
