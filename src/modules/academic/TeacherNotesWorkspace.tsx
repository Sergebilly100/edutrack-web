import { useEffect, useRef, useState } from "react"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { teacherNotesTourSteps } from "@/shared/lib/tour-steps"
import { BAND_TABS_LIST, BAND_TABS_TRIGGER, TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { cn } from "@/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router-dom"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ActionBadge } from "@/shared/components/ActionBadge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { fetchConductDecisionWorkspace, fetchConductTeacherActions } from "./academic.api"
import { getOpenConductScopes } from "./conduct-navigation"
import ConductPage from "./ConductPage"
import NotesPage from "./NotesPage"
import TeacherAveragesPage from "./TeacherAveragesPage"
import { TeacherClaimsPanel } from "./components/TeacherClaimsPanel"
import { NotesFilters } from "./components/NotesChrome"
import { useNotesSelection } from "./useNotesSelection"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"

type NotesTab = "evaluations" | "moyennes" | "conduite"

/**
 * Dernier état connu de l'onglet Conduite pour cet appareil. L'onglet n'est confirmé qu'après deux requêtes ;
 * sans repère, la barre d'onglets passerait de deux à trois colonnes en plein chargement (les onglets bougent).
 */
const CONDUCT_TAB_HINT_KEY = "ivoiredu:teacher-notes:conduct-tab"
const readConductTabHint = (): boolean => {
  try { return window.localStorage.getItem(CONDUCT_TAB_HINT_KEY) === "1" } catch { return false }
}
const writeConductTabHint = (visible: boolean) => {
  try { window.localStorage.setItem(CONDUCT_TAB_HINT_KEY, visible ? "1" : "0") } catch { /* repère facultatif */ }
}

export default function TeacherNotesWorkspace() {
  const tour = useTourGuide("teacher-notes", true)
  const [searchParams, setSearchParams] = useSearchParams()
  const evaluationsTabRef = useRef<HTMLButtonElement>(null)
  const [reviewNotice, setReviewNotice] = useState<"ended" | "unavailable" | null>(null)
  const hadOpenConduct = useRef(false)
  // L'ancien onglet « Décisions » est fusionné dans « Conduite » (décision de Serge, nov. 2026).
  const rawTab = searchParams.get("tab")
  const requestedTab = (rawTab === "decisions" ? "conduite" : rawTab) as NotesTab | null
  const selection = useNotesSelection()
  const workspaceQuery = useQuery({
    queryKey: ["conduct", "decision-workspace"],
    queryFn: fetchConductDecisionWorkspace,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    retry: false,
  })
  const teacherActionsQuery = useQuery({
    queryKey: ["conduct", "teacher-actions"],
    queryFn: fetchConductTeacherActions,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    retry: false,
  })
  const openScopes = teacherActionsQuery.data?.teacherOpenScopes ?? []
  const decisionScopes = workspaceQuery.isSuccess ? getOpenConductScopes(workspaceQuery.data) : []
  const conductPendingCount = (teacherActionsQuery.data?.teacherActions ?? []).reduce((total, action) => total + action.pendingCount, 0)
    + decisionScopes.reduce((total, scope) => total + scope.pendingCount, 0)
  const reviewVerified = teacherActionsQuery.isSuccess && teacherActionsQuery.isFetchedAfterMount
  const decisionsSettled = !workspaceQuery.isLoading
  const canConduct = (reviewVerified && openScopes.length > 0) || decisionScopes.length > 0
  const conductVerified = reviewVerified && decisionsSettled
  const [conductTabHint] = useState(readConductTabHint)
  // Tant que la vérification court, l'onglet garde sa place d'après le cache de requêtes ou le dernier état connu.
  const showConductTab = conductVerified
    ? canConduct
    : canConduct || openScopes.length > 0 || conductTabHint
  useEffect(() => {
    if (conductVerified) writeConductTabHint(canConduct)
  }, [conductVerified, canConduct])
  useEffect(() => {
    if (rawTab !== "decisions") return
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set("tab", "conduite")
      return next
    }, { replace: true })
  }, [rawTab, setSearchParams])
  useEffect(() => {
    if (canConduct) {
      hadOpenConduct.current = true
      setReviewNotice(null)
    }
    if (requestedTab !== "conduite" || !conductVerified || canConduct) return
    setReviewNotice(hadOpenConduct.current ? "ended" : "unavailable")
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set("tab", "evaluations")
      next.delete("classId")
      next.delete("gradingPeriodId")
      return next
    }, { replace: true })
    evaluationsTabRef.current?.focus()
  }, [requestedTab, conductVerified, canConduct, setSearchParams])
  const tab: NotesTab = requestedTab === "moyennes" ? "moyennes"
    : requestedTab === "conduite" && canConduct ? "conduite" : "evaluations"
  const verifyingReview = requestedTab === "conduite" && !canConduct && !conductVerified

  return  <div className="min-w-0 space-y-1">
    <TourGuide steps={teacherNotesTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
    <OfflineIndicator />
    <InstallPwaCard
      audience="user"
      headline="Installez IvoirEdu pour pointer plus vite"
      className="!mb-4 !mt-0"
    />
    // Activation manuelle : sinon le toucher active l'onglet deux fois (deux entrées d'historique).
    <Tabs value={tab} activationMode="manual" onValueChange={(value) => {
      setReviewNotice(null)
      setSearchParams((current) => {
        const next = new URLSearchParams(current)
        next.set("tab", value)
        return next
      })
    }}>
      {/* Les onglets vivent dans le bandeau bleu (portail) : le contexte Radix Tabs les suit. */}
      <TeacherPageBand title="Notes">
        <TabsList aria-label="Sections de Notes" data-tour="notes-tabs" className={cn(BAND_TABS_LIST, showConductTab ? "grid-cols-3" : "grid-cols-2")}>
          <TabsTrigger ref={evaluationsTabRef} value="evaluations" className={BAND_TABS_TRIGGER}>Évaluations</TabsTrigger>
          <TabsTrigger value="moyennes" className={BAND_TABS_TRIGGER}>Moyennes</TabsTrigger>
          {showConductTab ? <TabsTrigger value="conduite" className={cn(BAND_TABS_TRIGGER, "gap-1")}>Conduite<ActionBadge count={conductPendingCount} label={`${conductPendingCount} action(s) de conduite à faire`} /></TabsTrigger> : null}
        </TabsList>
      </TeacherPageBand>
    </Tabs>
    <TeacherClaimsPanel />
    {tab !== "conduite" && selection.periods.length > 0 ? (
      <NotesFilters periods={selection.periods} periodId={selection.periodId} classes={selection.classes} classId={selection.classId}
        onPeriodChange={selection.setPeriodId} onClassChange={selection.setClassId} tourTarget={tab === "moyennes" ? "averages-filters" : "notes-context"} />
    ) : null}
    {verifyingReview && !teacherActionsQuery.isError ? <p role="status">Vérification de la fenêtre de revue…</p> : null}
    {requestedTab === "conduite" && teacherActionsQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de vérifier la fenêtre de revue. <Button type="button" variant="outline" className="min-h-10" onClick={() => void teacherActionsQuery.refetch()}>Réessayer</Button></AlertDescription></Alert> : null}
    {requestedTab === "conduite" && workspaceQuery.isError ? <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-2"><span>Impossible de vérifier vos décisions de conduite. Vos avis restent accessibles.</span><Button type="button" variant="outline" className="min-h-10" onClick={() => void workspaceQuery.refetch()}>Réessayer</Button></AlertDescription></Alert> : null}
    {reviewNotice ? <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{reviewNotice === "ended" ? "Fenêtre de revue terminée." : "Aucune fenêtre de revue de conduite ouverte pour vos classes."} Évaluations est maintenant sélectionné.</p> : null}
    {tab === "evaluations" && !verifyingReview ? <NotesPage /> : null}
    {tab === "moyennes" ? <TeacherAveragesPage /> : null}
    {tab === "conduite" ? <ConductPage openScopes={openScopes} decisionScopes={decisionScopes} /> : null}
  </div>
}
