import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Navigate, useNavigate } from "react-router-dom"
import { Check } from "lucide-react"

import { Skeleton } from "@/components/ui/skeleton"
import { fetchOnboardingStatus } from "@/modules/onboarding/onboarding.api"
import { schoolInfoQuery } from "@/shared/api/school-info.query"
import { FeatureList } from "./components/FeatureList"
import { WelcomeSlide } from "./components/WelcomeSlide"
import { adaptDiscoverySlide, directorDiscoverySlides } from "./director-discovery"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useDirectorSchool } from "./useDirectorSchool"

type DirectorDiscoveryProps = {
  /** `ready` : juste après l'assistant ; `replay` : « Revoir la présentation » depuis l'aide. */
  mode: "ready" | "replay"
}

export default function DirectorDiscovery({ mode }: DirectorDiscoveryProps) {
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const isReady = mode === "ready"
  const school = useDirectorSchool()
  const studentLabels = useStudentLabels()
  const smsMode = useQuery({ ...schoolInfoQuery, retry: false, select: (data) => data.sms_mode ?? null }).data
  const status = useQuery({ queryKey: ["onboarding-status", "welcome"], queryFn: () => fetchOnboardingStatus(), enabled: isReady, retry: false })

  if (isReady && school.isPending) {
    return <Skeleton className="m-6 h-72" aria-label="Chargement de votre école" />
  }
  // « Votre école est prête » ne s'affiche jamais pour une configuration restée ouverte.
  if (isReady && school.data?.onboarding_completed === false) return <Navigate to="/onboarding" replace />

  const slides = directorDiscoverySlides(smsMode).map((slide) => adaptDiscoverySlide(slide, studentLabels))
  const offset = isReady ? 1 : 0
  const total = slides.length + offset
  const leave = () => navigate(isReady ? "/dashboard" : "/aide", { replace: true })

  if (isReady && index === 0) {
    const recap = [
      ["Infos école", "Enregistrées"],
      ["Niveaux et matières", "Créés"],
      ["Salles et frais", "Définis"],
      ...(status.data?.teachers ? [["Professeurs", "Profils disponibles"]] : []),
    ]
    return (
      <WelcomeSlide
        index={0}
        total={total}
        title="Votre école est prête"
        description="Découvrez ce que vous pouvez piloter."
        illustration="/illustrations/accueil/direction-ecole-prete.webp"
        primary={{ label: "Découvrir mon espace", onClick: () => setIndex(1) }}
        secondary={{ label: "Entrer directement", onClick: leave }}
      >
        <ul className="space-y-2 text-left" aria-label="Configuration effectuée">
          {recap.map(([title, state]) => (
            <li key={title} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
              <Check className="h-4 w-4 shrink-0 text-green-600" aria-hidden="true" />
              <span className="text-sm"><span className="font-semibold">{title}</span> <span className="text-muted-foreground">· {state}</span></span>
            </li>
          ))}
        </ul>
      </WelcomeSlide>
    )
  }

  const slide = slides[index - offset]
  const isLast = index === total - 1
  return (
    <WelcomeSlide
      index={index}
      total={total}
      title={slide.title}
      description={slide.description}
      illustration={slide.illustration}
      preview={slide.preview}
      primary={isLast
        ? { label: isReady ? "Entrer dans IvoirEdu" : "Terminer", onClick: leave }
        : { label: "Suivant", onClick: () => setIndex(index + 1) }}
      onBack={index > 0 ? () => setIndex(index - 1) : undefined}
      onSkip={leave}
    >
      <FeatureList features={slide.features} />
      {slide.note ? <p className="rounded-lg bg-primary/10 px-4 py-2 text-center text-xs text-foreground lg:text-sm">{slide.note}</p> : null}
    </WelcomeSlide>
  )
}
