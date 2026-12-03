import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Navigate, useNavigate } from "react-router-dom"

import { Skeleton } from "@/components/ui/skeleton"
import { saveOnboardingProgress } from "@/modules/onboarding/onboarding.api"
import { onboardingStepLabels } from "@/modules/onboarding/onboarding.progress"
import { useAuthStore } from "@/shared/store/auth.store"
import { StepTimeline } from "./components/StepTimeline"
import { WelcomeSlide } from "./components/WelcomeSlide"
import { useDirectorSchool } from "./useDirectorSchool"

const stepDetails = [
  "Nom, adresse, téléphone",
  "Niveaux, matières, coefficients",
  "Salles, scolarité et inscription",
  "Facultatif : import Excel",
  "Vérification finale",
] as const

const steps = onboardingStepLabels.map((title, index) => ({ title, text: stepDetails[index], optional: index === 3 }))

/** Avant l'assistant : bienvenue, puis les étapes qui attendent le directeur. */
export default function DirectorIntro() {
  const navigate = useNavigate()
  const userName = useAuthStore((state) => state.user?.name)
  const school = useDirectorSchool()
  const [index, setIndex] = useState(0)
  // Silencieux : en cas d’échec, la présentation sera simplement proposée à nouveau.
  const { mutate: markIntroSeen } = useMutation({ mutationFn: () => saveOnboardingProgress({ introSeen: true }) })

  if (school.isPending) {
    return <Skeleton className="m-6 h-72" aria-label="Chargement de votre école" />
  }
  if (school.data?.onboarding_completed) return <Navigate to="/dashboard" replace />

  const leave = (path: string, replace = false) => {
    markIntroSeen()
    navigate(path, { replace })
  }

  if (index === 0) {
    return (
      <WelcomeSlide
        index={0}
        total={2}
        title={userName ? `Bienvenue, ${userName}` : "Bienvenue"}
        description={`Préparons ${school.data?.name?.trim() || "votre école"}. Munissez-vous des niveaux, matières, salles et frais de l’année.`}
        illustration="/illustrations/accueil/direction-bienvenue.webp"
        primary={{ label: "Voir les étapes", onClick: () => setIndex(1) }}
        secondary={{ label: "Plus tard", onClick: () => leave("/dashboard", true) }}
      />
    )
  }

  return (
    <WelcomeSlide
      index={1}
      total={2}
      title={`${steps.length} étapes de configuration`}
      description="Vous pouvez vous arrêter et reprendre."
      primary={{ label: "Commencer la configuration", onClick: () => leave("/onboarding") }}
      onBack={() => setIndex(0)}
    >
      <StepTimeline steps={steps} />
      <p className="rounded-lg bg-primary/10 px-4 py-3 text-xs text-foreground lg:mx-auto lg:max-w-2xl lg:text-sm">
        L’année scolaire est ouverte par l’équipe IvoirEdu. Les anciens élèves s’importent avant « Terminer » : cet import se ferme ensuite.
      </p>
    </WelcomeSlide>
  )
}
