import { useState } from "react"

import type { PushAudience } from "@/shared/push/usePushNotifications"
import { useDeviceSetup } from "@/shared/pwa/useDeviceSetup"
import type { DiscoverySlide } from "../director-discovery"
import { DeviceSetup } from "./DeviceSetup"
import { FeatureList } from "./FeatureList"
import { WelcomeSlide } from "./WelcomeSlide"

export type PresentationSlide = DiscoverySlide & {
  /** Propose d'activer les notifications et d'installer l'application. */
  offersDeviceSetup?: boolean
}

type Action = { label: string; onClick: () => void }

type PresentationFlowProps = {
  slides: PresentationSlide[]
  audience: PushAudience
  /** Bouton principal et bouton secondaire du dernier écran. */
  finish: Action
  finishSecondary?: Action
  onSkip: () => void
}

/** Suite d'écrans d'une présentation (professeur, parent). */
export function PresentationFlow({ slides, audience, finish, finishSecondary, onSkip }: PresentationFlowProps) {
  const [index, setIndex] = useState(0)
  // Écoute dès le premier écran : l'invite d'installation du navigateur n'arrive qu'une fois.
  const setup = useDeviceSetup(audience)
  const slide = slides[index]
  const isLast = index === slides.length - 1

  return (
    <WelcomeSlide
      index={index}
      total={slides.length}
      title={slide.title}
      description={slide.description}
      illustration={slide.illustration}
      primary={isLast ? finish : { label: "Suivant", onClick: () => setIndex(index + 1) }}
      secondary={isLast ? finishSecondary : undefined}
      onBack={index > 0 ? () => setIndex(index - 1) : undefined}
      onSkip={onSkip}
    >
      {slide.features.length > 0 ? <FeatureList features={slide.features} /> : null}
      {slide.note ? <p className="rounded-lg bg-primary/10 px-4 py-2 text-center text-xs text-foreground lg:text-sm">{slide.note}</p> : null}
      {slide.offersDeviceSetup ? <DeviceSetup setup={setup} /> : null}
    </WelcomeSlide>
  )
}
