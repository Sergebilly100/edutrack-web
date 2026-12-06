import { useLocation, useNavigate } from "react-router-dom"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useOnboardingContext } from "@/modules/onboarding/OnboardingReturn"
import { configurationLink } from "@/modules/onboarding/onboarding.progress"
import { useActionBadges } from "@/modules/dashboard/action-badges"
import { ActionBadge, actionBadgeId } from "@/shared/components/ActionBadge"

const ACADEMIC_ROUTES = {
  schoolYears: "/academic/school-years",
  levels: "/academic/levels",
  classes: "/academic/classes",
  subjects: "/academic/subjects",
} as const

export function AcademicNavigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const onboardingContext = useOnboardingContext()
  const { hasPermission } = usePermissions()
  const { detailsByPageTab } = useActionBadges()
  const canViewSchoolYears = hasPermission("school_years.view")
  const canViewClasses = hasPermission("classes.view")
  const isOnboardingFocus = Boolean(onboardingContext.target)
  const visibleTabCount = Number(canViewSchoolYears) + (canViewClasses ? (isOnboardingFocus ? 2 : 3) : 0)
  const navigateToAcademicPage = (path: string) => {
    const target = onboardingContext.target && onboardingContext.schoolId && onboardingContext.focusStep
      ? configurationLink(path, onboardingContext.schoolId, onboardingContext.focusStep)
      : path
    navigate(target)
  }
  const currentRoute = Object.values(ACADEMIC_ROUTES).includes(
    location.pathname as (typeof ACADEMIC_ROUTES)[keyof typeof ACADEMIC_ROUTES]
  )
    ? location.pathname
    : canViewSchoolYears
      ? ACADEMIC_ROUTES.schoolYears
      : ACADEMIC_ROUTES.classes

  const tab = (route: string, label: string) => {
    const details = detailsByPageTab[route]
    const badgeId = actionBadgeId("academic-tab", label)
    return (
      <TabsTrigger value={route} className="min-h-12 gap-2 whitespace-normal" aria-describedby={details ? badgeId : undefined}>
        {label}
        <ActionBadge count={details?.length} details={details} describedById={badgeId} />
      </TabsTrigger>
    )
  }

  // Étape 3 de l’assistant : seules les dates des périodes sont attendues, sans autres onglets.
  if (isOnboardingFocus && onboardingContext.focusStep === 3) return null

  return (
    // Activation manuelle : au toucher, Radix activait l'onglet au mousedown PUIS au focus (deux entrées
    // d'historique, retour arrière sans effet). Au clavier : flèches puis Entrée.
    <Tabs value={currentRoute} onValueChange={navigateToAcademicPage} activationMode="manual">
      <TabsList className={`h-auto w-full justify-start overflow-x-auto grid h-auto w-full rounded-xl border border-border grid-cols-2 ${visibleTabCount === 2 ? "" : visibleTabCount === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {canViewSchoolYears ? tab(ACADEMIC_ROUTES.schoolYears, "Années scolaires") : null}
        {canViewClasses ? (
          <>
            {tab(ACADEMIC_ROUTES.levels, "Niveaux")}
            {tab(ACADEMIC_ROUTES.subjects, "Matières")}
            {!isOnboardingFocus ? tab(ACADEMIC_ROUTES.classes, "Classes") : null}
          </>
        ) : null}
      </TabsList>
    </Tabs>
  )
}
