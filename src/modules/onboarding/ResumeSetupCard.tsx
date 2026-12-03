import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { schoolInfoQuery } from "@/shared/api/school-info.query"
import { useAuthStore } from "@/shared/store/auth.store"
import { WELCOME_PATH } from "@/modules/welcome/welcome.paths"
import { fetchOnboardingStatus, type OnboardingStatus } from "./onboarding.api"
import { countRequirements, onboardingRequirements, onboardingStepLabels, resumeStep } from "./onboarding.progress"

const describe = (status: OnboardingStatus): string => {
  const progress = `${countRequirements(status)} prérequis sur ${onboardingRequirements.length}.`
  if (!status.activeYear) return `${progress} L’année scolaire doit être ouverte par l’équipe IvoirEdu.`
  if (status.canComplete && status.schoolInfoConfirmed) return `${progress} Il reste à finaliser la configuration.`
  // La même étape que celle sur laquelle l’assistant va rouvrir.
  const step = resumeStep(status)
  return `${progress} Reprise à l’étape ${step} : ${onboardingStepLabels[step - 1]}.`
}

/**
 * Tableau de bord du directeur tant que la configuration initiale n'est pas finalisée : seul
 * chemin de retour vers l'assistant (les actions prioritaires renvoient, elles, à chaque réglage).
 * Non masquable : la carte disparaît quand la configuration est terminée.
 */
export function ResumeSetupCard() {
  const isDirector = useAuthStore((state) => state.user?.role === "director")
  const school = useQuery({ ...schoolInfoQuery, retry: false, enabled: isDirector, select: (data) => data.onboarding_completed })
  const isUnfinished = isDirector && school.data === false
  const queryClient = useQueryClient()
  const status = useQuery({ queryKey: ["onboarding-status", "resume"], queryFn: () => fetchOnboardingStatus(), enabled: isUnfinished, retry: false, staleTime: 0, refetchOnMount: "always" })

  // L'assistant garde son propre état en mémoire : sans cette mise à jour, il rouvrirait sur l'étape
  // d'avant, même quand les réglages ont été faits entre-temps depuis d'autres pages.
  useEffect(() => {
    if (status.data?.schoolId) queryClient.setQueryData(["onboarding-status", status.data.schoolId], status.data)
  }, [queryClient, status.data])

  if (!isUnfinished) return null

  // Sans étape 1 validée, on repasse par la présentation.
  const target = status.data && !status.data.schoolInfoConfirmed ? WELCOME_PATH : "/onboarding"

  return (
    <Card className="border-amber-500" data-testid="resume-setup">
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-semibold text-foreground">Configuration à terminer</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {status.data ? describe(status.data) : status.isError ? "Reprenez l’assistant pour voir ce qui reste à faire." : "Vérification des prérequis…"}
          </p>
        </div>
        <Button asChild className="min-h-[40px] w-full shrink-0 sm:w-auto">
          <Link to={target}>Reprendre la configuration</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
