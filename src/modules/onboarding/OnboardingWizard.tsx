import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom"
import axios from "axios"
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck2,
  Check,
  ChevronDown,
  DoorOpen,
  LockKeyhole,
  Moon,
  School,
  Sun,
  Users,
  Wallet,
  BellRing,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/shared/components/Spinner"
import { useToast } from "@/components/ui/use-toast"
import { useTheme } from "@/shared/hooks/useTheme"
import { useAuthStore } from "@/shared/store/auth.store"
import { fetchImportHistory } from "@/modules/import-export/import-export.api"
import { completeOnboarding, fetchOnboardingStatus, fetchSchoolInfo, patchSchoolInfo, saveOnboardingProgress, type OnboardingStatus, type SchoolInfoResponse } from "./onboarding.api"
import {
  clearProgress,
  canNavigateToStep,
  configurationLink,
  continueMessage,
  countRequirements,
  firstIncompleteStep,
  isRequirementDone,
  isStepComplete,
  isStepAccessible,
  onboardingRequirements,
  onboardingStepLabels,
  parseStep,
  remainingStepLabel,
  resumeStep,
  type OnboardingStep,
} from "./onboarding.progress"
import { userMessageOf } from "@/shared/api/api-error"
import { schoolInfoQuery, type SchoolInfoPayload as SharedSchoolInfo } from "@/shared/api/school-info.query"
import { SUPPORT_EMAIL } from "@/shared/lib/support-contact"
import { formatIvorianPhone, normalizeIvorianPhone, PHONE_CI_REGEX } from "@/shared/utils/phone"
import { SCHOOL_READY_PATH } from "@/modules/welcome/welcome.paths"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type SchoolInfoField = "name" | "address" | "phone"

/** Erreurs par champ de l'étape 1, dans l'ordre d'affichage (le focus va sur la première). */
function schoolInfoErrors(info: Record<SchoolInfoField, string>): Partial<Record<SchoolInfoField, string>> {
  const errors: Partial<Record<SchoolInfoField, string>> = {}
  if (info.name.trim().length < 2) errors.name = "Saisissez le nom de l’école."
  if (!PHONE_CI_REGEX.test(normalizeIvorianPhone(info.phone))) errors.phone = "Saisissez un numéro à 10 chiffres, par exemple 07 01 23 45 67."
  if (info.address.trim().length < 3) errors.address = "Saisissez l’adresse de l’école (quartier, ville)."
  return errors
}

const schoolInfoFieldIds: Record<SchoolInfoField, string> = { name: "school-name", phone: "school-phone", address: "school-address" }

const errorMessage = (error: unknown) =>
  userMessageOf(error, "Vérifiez votre connexion et réessayez.")

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-10 w-10 shrink-0"
      aria-label={isDark ? "Passer au thème clair" : "Passer au thème sombre"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  )
}

function StepAction({
  icon: Icon,
  title,
  description,
  ready,
  statusLabel,
  href,
  actionLabel,
}: {
  icon: typeof School
  title: string
  description: string
  ready: boolean
  statusLabel: string
  href: string
  actionLabel: string
}) {
  return (
    <section className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{title}</h3>
            <Badge variant={ready ? "success" : "outline"}>{statusLabel}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <Button asChild type="button" variant="outline" className="min-h-12 shrink-0">
        <Link to={href}>{actionLabel}</Link>
      </Button>
    </section>
  )
}

function UpcomingAction({
  index,
  title,
  href,
  disabledReason,
  done = false,
}: {
  index: number
  title: string
  href: string
  disabledReason?: string
  done?: boolean
}) {
  return (
    <li className="flex items-start gap-3 rounded-lg border p-4">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${done ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-muted"}`}>
        {done ? <Check className="h-4 w-4" aria-hidden="true" /> : index}
      </span>
      <div className="min-w-0 flex-1">
        {done ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link to={href} className="inline-flex min-h-10 items-center text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{title}</Link>
            <Badge variant="success">Fait</Badge>
          </div>
        ) : disabledReason ? (
          <>
            <p className="font-medium text-muted-foreground" aria-disabled="true">{title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{disabledReason}</p>
          </>
        ) : (
          <Link to={href} className="inline-flex min-h-10 items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            {title}
          </Link>
        )}
      </div>
    </li>
  )
}

/** Suite de la mise en route, dans l’ordre des dépendances ; ce qui est déjà fait est signalé comme tel. */
function buildNextActions(status: OnboardingStatus): Array<Omit<Parameters<typeof UpcomingAction>[0], "index">> {
  const { classes, teachers } = status
  const needsClass = !classes ? "Ouvrez d’abord au moins une classe." : undefined
  const needsTeachers = !teachers ? "Importez ou ajoutez d’abord les professeurs." : undefined
  return [
    { title: "Confirmer les dates des périodes et des décisions de fin d’année", href: "/academic/school-years", done: status.calendarConfirmed },
    ...(status.parentAlertsActive ? [{ title: "Fixer le tarif du Service Alertes Parents", href: "/settings?tab=finance", done: status.parentAlertsConfigured }] : []),
    { title: "Renseigner les documents requis par niveau", href: "/settings?tab=scolarite", done: status.requiredDocuments },
    ...(status.staffAllowed === false ? [] : [{ title: "Créer les postes et les comptes du personnel (facultatif si vous travaillez seul)", href: "/settings?tab=personnel", done: status.staffAccounts }]),
    { title: "Ouvrir au moins une classe", href: "/academic/classes", done: classes },
    { title: "Ajouter les professeurs", href: "/import?type=teachers", done: teachers },
    { title: "Effectuer les premières inscriptions", href: "/enrollments/new", disabledReason: needsClass },
    { title: "Affecter les professeurs aux matières et aux classes", href: "/teachers", done: status.teachingAssignments, disabledReason: needsClass ?? needsTeachers },
    { title: "Désigner le professeur principal de chaque classe", href: "/academic/classes", disabledReason: needsClass ?? needsTeachers },
    { title: "Envoyer leurs identifiants aux professeurs", href: "/teachers", done: teachers && status.teachersAwaitingCredentials === 0, disabledReason: needsTeachers },
    { title: "Importer l’emploi du temps", href: "/import?type=schedule", done: status.scheduleConfigured, disabledReason: !status.teachingAssignments ? "Ouvrez les classes puis affectez les professeurs avant l’emploi du temps." : undefined },
  ]
}

function SchoolOnboarding({ school, schoolId }: { school: SchoolInfoResponse; schoolId: string }) {
  const studentLabels = useStudentLabels()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const { toast } = useToast()
  const user = useAuthStore((state) => state.user)
  const [schoolInfo, setSchoolInfo] = useState({
    name: school.name ?? "",
    address: school.address ?? "",
    // Le numéro stocké (2250701234567) est montré comme sur un téléphone ; il est renormalisé à l'envoi.
    phone: formatIvorianPhone(school.phone ?? ""),
  })
  // Validation graduée : les erreurs de champ n'apparaissent qu'après une première tentative d'enregistrement.
  const [showFieldErrors, setShowFieldErrors] = useState(false)
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null)
  // Téléphone : la liste des étapes est repliée pour laisser le formulaire visible.
  const [isStepListOpen, setStepListOpen] = useState(false)

  const status = useQuery<OnboardingStatus, Error>({
    queryKey: ["onboarding-status", schoolId],
    queryFn: fetchOnboardingStatus,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: false,
  })
  const verified = status.data?.schoolId === schoolId
  const statusData = verified ? status.data : null
  const requestedStep = params.get("school") === schoolId ? parseStep(params.get("step")) : null
  const step = !statusData
    ? 1
    : !requestedStep
      ? resumeStep(statusData)
      : isStepAccessible(requestedStep, statusData) ? requestedStep : firstIncompleteStep(statusData)
  const shouldCorrectUrl = Boolean(statusData) &&
    (params.get("school") !== schoolId || parseStep(params.get("step")) !== step)
  const historicalStudentsImportQuery = useQuery({
    queryKey: ["import-history", user?.schemaName, user?.tenantId, { page: 1, type: "students" }],
    queryFn: () => fetchImportHistory({ limit: 100, page: 1, type: "students" }),
    enabled: step === 4 && verified,
    retry: false,
  })
  const historicalStudentsImport = historicalStudentsImportQuery.data?.items.find(
    (item) => item.historicalSchoolYearLabel !== null,
  )

  // La reprise vient du serveur : ce qu’une ancienne version a laissé sur l’appareil (dont les
  // infos d’une école, sans identifiant fiable) n’est plus lu et s’efface dès l’ouverture.
  useEffect(() => { clearProgress(schoolId) }, [schoolId])

  const shownStep = statusData && !shouldCorrectUrl && !school.onboarding_completed ? step : null
  // Enregistrement silencieux de la position, sans notification : ce n’est pas un geste de
  // l’utilisateur. En cas d’échec, l’assistant rouvre simplement sur l’étape précédente.
  const { mutate: saveStep } = useMutation({
    mutationFn: saveOnboardingProgress,
    // Une écriture à la fois : l’ordre des étapes visitées est respecté.
    scope: { id: "onboarding-progress" },
    onMutate: (progress) => {
      queryClient.setQueryData<OnboardingStatus>(["onboarding-status", schoolId], (cached) =>
        cached ? { ...cached, ...progress } : cached)
    },
  })
  useEffect(() => {
    if (shownStep) saveStep({ currentStep: shownStep })
  }, [saveStep, shownStep])

  const goToStep = (next: OnboardingStep, navigationStatus = statusData) => {
    if (!verified || !navigationStatus || !canNavigateToStep(next, step, navigationStatus)) return
    setParams({ step: String(next), school: schoolId })
  }

  const returnToPreviousStep = () => {
    if (step <= 1) return
    goToStep((step - 1) as OnboardingStep)
  }

  const saveSchool = useMutation({
    mutationFn: patchSchoolInfo,
    onSuccess: async () => {
      try {
        const freshStatus = await queryClient.fetchQuery({
          queryKey: ["onboarding-status", schoolId],
          queryFn: fetchOnboardingStatus,
          staleTime: 0,
        })
        if (freshStatus.schoolId !== schoolId) {
          setSaveFeedback("Les informations ont été enregistrées, mais le serveur a renvoyé le statut d’une autre école. Réessayez.")
          return
        }
        if (!isStepComplete(1, freshStatus)) {
          setSaveFeedback(continueMessage(1, freshStatus) ?? "Le serveur ne confirme pas encore tous les prérequis de cette étape.")
          return
        }

        // Enregistrée avant d’avancer : les étapes suivantes ne s’ouvrent qu’ensuite.
        await saveOnboardingProgress({ schoolInfoConfirmed: true })
        const confirmed = { ...freshStatus, schoolInfoConfirmed: true }
        queryClient.setQueryData<OnboardingStatus>(["onboarding-status", schoolId], confirmed)
        setSaveFeedback(null)
        goToStep(2, confirmed)
        toast({ title: "Informations de l’école enregistrées", duration: 3000 })
      } catch (error) {
        setSaveFeedback(`Les informations ont été enregistrées, mais la vérification des prérequis a échoué. ${errorMessage(error)}`)
      }
    },
    onError: (error) => toast({
      title: "Enregistrement impossible",
      description: errorMessage(error),
      variant: "destructive",
      duration: 6000,
    }),
  })

  const complete = useMutation({
    mutationFn: completeOnboarding,
    onSuccess: () => {
      queryClient.setQueriesData<SchoolInfoResponse>({ queryKey: ["school-info"] }, (cached) =>
        cached?.id === schoolId ? { ...cached, onboarding_completed: true } : cached)
      // Le tableau de bord lit la requête partagée : sa carte « Configuration à terminer » doit disparaître.
      queryClient.setQueriesData<SharedSchoolInfo>({ queryKey: schoolInfoQuery.queryKey }, (cached) =>
        cached ? { ...cached, onboarding_completed: true } : cached)
      // Pas de notification en plus : l'écran « Votre école est prête » est la confirmation, et la
      // notification en masquait le titre.
      navigate(SCHOOL_READY_PATH, { replace: true })
    },
    onError: async (error) => {
      await status.refetch()
      toast({
        title: "Finalisation impossible",
        description: errorMessage(error),
        variant: "destructive",
        duration: 6000,
      })
    },
  })

  if (school.onboarding_completed) {
    // Finalisation faite ici : écran « école prête ». Configuration déjà terminée : tableau de bord.
    return <Navigate to={complete.isPending || complete.isSuccess ? SCHOOL_READY_PATH : "/dashboard"} replace />
  }

  // Sans étape demandée, la reprise attend la réponse du serveur : une copie gardée sur l’appareil
  // peut dater d’avant la dernière étape quittée. Hors ligne, la copie sert faute de mieux.
  const awaitsFreshResume = !requestedStep && !status.isFetchedAfterMount && status.fetchStatus === "fetching"

  if (status.isPending || awaitsFreshResume) {
    return <Skeleton className="mx-auto h-72 w-full max-w-6xl" aria-label="Vérification des prérequis" />
  }
  if (!statusData) {
    return (
      <Alert variant="destructive" className="mx-auto max-w-4xl">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          Impossible de vérifier les prérequis de cette école. Aucune étape ne sera validée sans réponse du serveur.
          <Button type="button" variant="outline" className="min-h-12" onClick={() => void status.refetch()}>
            Réessayer
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (shouldCorrectUrl) {
    return <Navigate replace to={`/onboarding?step=${step}&school=${encodeURIComponent(schoolId)}`} />
  }

  const progress = onboardingStepLabels.map((_, index) =>
    isStepComplete((index + 1) as OnboardingStep, statusData),
  )
  const nextStepMessage = step >= 2 && !isStepAccessible((step + 1) as OnboardingStep, statusData)
    ? continueMessage(firstIncompleteStep(statusData), statusData)
    : null
  const currentContinueMessage = step === 1 ? continueMessage(step, statusData) : nextStepMessage
  const fieldErrors = showFieldErrors ? schoolInfoErrors(schoolInfo) : {}
  const submitSchoolInfo = () => {
    setSaveFeedback(null)
    const errors = schoolInfoErrors(schoolInfo)
    const firstInvalid = (Object.keys(schoolInfoFieldIds) as SchoolInfoField[]).find((field) => errors[field])
    if (firstInvalid) {
      setShowFieldErrors(true)
      document.getElementById(schoolInfoFieldIds[firstInvalid])?.focus()
      return
    }
    saveSchool.mutate({ ...schoolInfo, phone: normalizeIvorianPhone(schoolInfo.phone) })
  }
  const nextActions = buildNextActions(statusData)

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/dashboard" className="flex min-h-12 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <img src="/logo.png" alt="" className="h-10 w-10 rounded-md object-contain" />
            <span className="text-lg font-semibold tracking-tight">IvoirEdu</span>
          </Link>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <p className="hidden text-sm font-medium text-muted-foreground sm:block" aria-live="polite">
              {remainingStepLabel(step)}
            </p>
            <Button asChild variant="ghost" className="min-h-[48px] text-primary">
              <Link to="/dashboard">Terminer plus tard</Link>
            </Button>
            <ThemeToggle />
          </div>
        </div>
        <div className="grid grid-cols-5 gap-2" role="progressbar" aria-label="Progression de la configuration" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step}>
          {onboardingStepLabels.map((label, index) => {
            const filled = index + 1 <= step
            return <span key={label} aria-hidden="true" className={`h-1.5 rounded-full ${filled ? "bg-primary" : "bg-muted"}`} />
          })}
        </div>
      </header>

      <Card className="overflow-hidden border-border shadow-none">
        <div className="grid min-h-[34rem] lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="border-b bg-muted/20 p-4 lg:border-b-0 lg:border-r lg:p-5">
            <Collapsible open={isStepListOpen} onOpenChange={setStepListOpen}>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="outline" className="h-auto min-h-[48px] w-full justify-between gap-3 whitespace-normal bg-card py-2 text-left lg:hidden">
                <span>
                  <span className="block font-semibold">Étape {step} sur 5 · {onboardingStepLabels[step - 1]}</span>
                  <span className="block text-sm font-normal text-muted-foreground">{countRequirements(statusData)} prérequis sur {onboardingRequirements.length}</span>
                </span>
                <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 ${isStepListOpen ? "rotate-180" : ""}`} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent forceMount className="data-[state=closed]:hidden data-[state=open]:mt-3 lg:!mt-0 lg:!block">
            <nav aria-label="Étapes de configuration" className="space-y-1">
              {onboardingStepLabels.map((label, index) => {
                const targetStep = (index + 1) as OnboardingStep
                const isCurrent = step === targetStep
                const accessible = canNavigateToStep(targetStep, step, statusData)
                const isComplete = targetStep < step && progress[index]
                const Icon = isComplete ? Check : !accessible ? LockKeyhole : null
                return (
                  <Button
                    key={label}
                    type="button"
                    variant="ghost"
                    disabled={!accessible}
                    aria-disabled={!accessible}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => {
                      setStepListOpen(false)
                      goToStep(targetStep)
                    }}
                    className={`min-h-12 w-full justify-start gap-3 px-3 text-left ${isCurrent ? "bg-primary/10 text-primary hover:bg-primary/10 dark:bg-primary/15 dark:text-primary dark:hover:bg-primary/15" : ""} ${!accessible ? "cursor-not-allowed text-muted-foreground" : ""} ${isComplete ? "text-foreground" : ""}`}
                  >
                    {Icon ? (
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${isComplete ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-muted text-muted-foreground"}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                        {targetStep}
                      </span>
                    )}
                    <span className="truncate">{label}</span>
                  </Button>
                )
              })}
            </nav>

            <section className="mt-5 border-t pt-4" aria-labelledby="onboarding-followup-title">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="onboarding-followup-title" className="text-sm font-semibold">
                  Obligatoire · {countRequirements(statusData)} sur {onboardingRequirements.length}
                </h2>
                {status.isFetching ? <Spinner size="sm" /> : null}
              </div>
              <ul className="space-y-2" aria-label="Suivi des prérequis">
                {onboardingRequirements.map(({ key, label }) => {
                  const done = isRequirementDone(key, statusData)
                  return (
                    <li key={key} className="flex min-h-8 items-center gap-2 text-sm">
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${done ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-muted text-muted-foreground"}`}>
                        {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <span className="h-2 w-2 rounded-full border border-current" aria-hidden="true" />}
                      </span>
                      <span className={done ? "text-muted-foreground" : "font-medium"}>{label}</span>
                      {/* L’icône seule ne dit rien à un lecteur d’écran. */}
                      <span className="sr-only">: {done ? "Prêt" : "À compléter"}</span>
                    </li>
                  )
                })}
              </ul>
            </section>
            </CollapsibleContent>
            </Collapsible>
          </aside>

          <div className="flex min-w-0 flex-col p-5 md:p-8">
            <div className="flex-1 space-y-6">
              {status.isFetching ? <p role="status" className="text-sm text-muted-foreground">Mise à jour des prérequis…</p> : null}
              {status.isError && !saveFeedback ? (
                <Alert variant="destructive">
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                    Impossible d’actualiser le statut. Les informations déjà chargées restent visibles.
                    <Button type="button" variant="outline" className="min-h-12" onClick={() => void status.refetch()}>
                      Réessayer
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : null}
              {!statusData.activeYear ? (
                // Information permanente, pas une alerte : les messages d'erreur gardent seuls ce rôle.
                <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground">
                  Aucune année scolaire active : seule l’équipe IvoirEdu peut l’ouvrir. Écrivez-lui à{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-4">{SUPPORT_EMAIL}</a>.
                </p>
              ) : null}

              {step === 1 ? (
                <section className="space-y-6" aria-labelledby="school-info-heading">
                  {saveFeedback ? (
                    <Alert variant="destructive">
                      <AlertDescription>{saveFeedback}</AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-primary">Étape 1 sur 5</p>
                    <h1 id="school-info-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">Informations de l&apos;école</h1>
                    <p className="max-w-2xl text-muted-foreground">Renseignez le nom, l’adresse et le téléphone qui apparaîtront sur les documents de l’école.</p>
                  </div>
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="school-name">Nom de l’école</Label>
                      <Input id="school-name" className="min-h-12" value={schoolInfo.name} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "school-name-error" : undefined} onChange={(event) => setSchoolInfo((current) => ({ ...current, name: event.target.value }))} />
                      {fieldErrors.name ? <p id="school-name-error" className="text-sm font-medium text-destructive">{fieldErrors.name}</p> : null}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="school-phone">Téléphone du directeur</Label>
                      <Input id="school-phone" type="tel" inputMode="tel" autoComplete="tel" className="min-h-12" value={schoolInfo.phone} aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? "school-phone-error" : "school-phone-hint"} onChange={(event) => setSchoolInfo((current) => ({ ...current, phone: event.target.value }))} />
                      {fieldErrors.phone
                        ? <p id="school-phone-error" className="text-sm font-medium text-destructive">{fieldErrors.phone}</p>
                        : <p id="school-phone-hint" className="text-sm text-muted-foreground">10 chiffres, par exemple 07 01 23 45 67. C’est aussi votre identifiant de connexion.</p>}
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="school-address">Adresse</Label>
                      <Input id="school-address" className="min-h-12" value={schoolInfo.address} aria-invalid={Boolean(fieldErrors.address)} aria-describedby={fieldErrors.address ? "school-address-error" : undefined} onChange={(event) => setSchoolInfo((current) => ({ ...current, address: event.target.value }))} />
                      {fieldErrors.address ? <p id="school-address-error" className="text-sm font-medium text-destructive">{fieldErrors.address}</p> : null}
                    </div>
                  </div>
                </section>
              ) : null}

              {step === 2 ? (
                <section className="space-y-5" aria-labelledby="academic-setup-heading">
                  {!statusData.schoolInfoComplete ? (
                    <Alert>
                      <AlertDescription>
                        L’année scolaire est active et vous pouvez continuer. Le nom, l’adresse ou le téléphone de l’école manque encore : complétez-les à l’étape 1 avant de finaliser la configuration.
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-primary">Étape 2 sur 5</p>
                    <h1 id="academic-setup-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">Référentiel scolaire</h1>
                    <p className="max-w-2xl text-muted-foreground">Ajoutez les niveaux et les matières enseignées avant de créer les classes.</p>
                  </div>
                  <div className="space-y-3">
                    <StepAction icon={School} title="Niveaux" description="Organisez les niveaux de l’école dans leur ordre d’affichage." ready={statusData.levels} statusLabel={statusData.levels ? "Configuré" : "À faire"} href={configurationLink("/academic/levels", schoolId, 2)} actionLabel="Configurer les niveaux" />
                    <StepAction icon={BookOpen} title="Matières" description="Ajoutez les matières enseignées et leurs coefficients par niveau." ready={statusData.subjects} statusLabel={statusData.subjects ? "Configuré" : "À faire"} href={configurationLink("/academic/subjects", schoolId, 2)} actionLabel="Configurer les matières" />
                  </div>
                </section>
              ) : null}

              {step === 3 ? (
                <section className="space-y-5" aria-labelledby="rooms-fees-heading">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-primary">Étape 3 sur 5</p>
                    <h1 id="rooms-fees-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">Salles et frais</h1>
                    <p className="max-w-2xl text-muted-foreground">Ajoutez une salle active, définissez les frais de scolarité et confirmez les dates des périodes de l’année.</p>
                  </div>
                  <div className="space-y-3">
                    <StepAction icon={DoorOpen} title="Salles" description="Créez au moins une salle active pour organiser les cours." ready={statusData.rooms} statusLabel={statusData.rooms ? "Configuré" : "À faire"} href={configurationLink("/rooms", schoolId, 3)} actionLabel="Configurer les salles" />
                    <StepAction icon={Wallet} title="Frais de l’année" description="Définissez le montant annuel et la part à régler à l’inscription par niveau." ready={statusData.fees} statusLabel={statusData.fees ? "Configuré" : "À faire"} href={configurationLink("/onboarding/fees", schoolId, 3)} actionLabel="Configurer les frais" />
                    {statusData.parentAlertsActive ? <StepAction icon={BellRing} title="Service Alertes Parents" description="IvoirEdu a activé ce service payant : fixez son tarif mensuel. Vous pouvez continuer et le faire plus tard." ready={Boolean(statusData.parentAlertsConfigured)} statusLabel={statusData.parentAlertsConfigured ? "Configuré" : "À configurer"} href={configurationLink("/settings?tab=finance", schoolId, 3)} actionLabel="Configurer les alertes" /> : null}
                    <StepAction icon={CalendarCheck2} title="Confirmation des périodes scolaires" description="Les dates des périodes et des décisions de fin d’année sont proposées automatiquement : vérifiez-les. Vous pouvez continuer et le faire plus tard." ready={Boolean(statusData.calendarConfirmed)} statusLabel={statusData.calendarConfirmed ? "Confirmées" : "À confirmer"} href={configurationLink("/academic/school-years", schoolId, 3)} actionLabel={statusData.calendarConfirmed ? "Revoir les dates" : "Vérifier les dates"} />
                  </div>
                </section>
              ) : null}

              {step === 4 ? (
                <section className="space-y-5" aria-labelledby="teachers-setup-heading">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-primary">Étape 4 sur 5</p>
                    <h1 id="teachers-setup-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">Profils à préparer (Facultatif)</h1>
                    <p className="max-w-2xl text-muted-foreground">Importez les profils et contrats maintenant, ou poursuivez sans import et revenez-y plus tard.</p>
                  </div>
                  <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">Facultatif : vous pourrez importer ces fichiers plus tard. Les affectations des professeurs interviendront après les inscriptions.</p>
                  {historicalStudentsImportQuery.isError ? (
                    <Alert variant="destructive">
                      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                        Impossible de vérifier si des profils {studentLabels.pluralLower} historiques ont déjà été importés.
                        <Button type="button" variant="outline" className="min-h-12" onClick={() => void historicalStudentsImportQuery.refetch()}>
                          Réessayer
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="space-y-3">
                    <StepAction icon={Users} title="Profils des professeurs" description="Importez le fichier des enseignants de l’école." ready={statusData.teachers} statusLabel={statusData.teachers ? "Profils disponibles" : "Facultatif"} href={configurationLink("/import?type=teachers", schoolId, 4)} actionLabel="Importer les professeurs" />
                    <StepAction
                      icon={BookOpen}
                      title={`Profils ${studentLabels.pluralLower} historiques`}
                      description={historicalStudentsImport
                        ? `Import historique ${historicalStudentsImport.historicalSchoolYearLabel} effectué · ${historicalStudentsImport.importedCount} profil(s) créé(s).`
                        : "Préparez les profils et l’année scolaire de leur historique."}
                      ready={Boolean(historicalStudentsImport)}
                      statusLabel={historicalStudentsImport
                        ? "Import effectué"
                        : historicalStudentsImportQuery.isPending || historicalStudentsImportQuery.isFetching
                          ? "Vérification…"
                          : historicalStudentsImportQuery.isError
                            ? "Statut indisponible"
                            : "Facultatif"}
                      href={configurationLink("/import?type=students", schoolId, 4)}
                      actionLabel={historicalStudentsImport ? `Importer d’autres ${studentLabels.pluralLower}` : `Importer les ${studentLabels.pluralLower}`}
                    />
                  </div>
                </section>
              ) : null}

              {step === 5 ? (
                <section className="space-y-5" aria-labelledby="finish-setup-heading">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-primary">Étape 5 sur 5</p>
                    <h1 id="finish-setup-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">Terminer la configuration</h1>
                    <p className="max-w-2xl text-muted-foreground">Voici la suite de la mise en route, dans l’ordre : chaque action prépare les suivantes. Vous la retrouverez dans les actions prioritaires du tableau de bord.</p>
                  </div>
                  <ol className="space-y-3">
                    {nextActions.map((action, index) => <UpcomingAction key={action.title} index={index + 1} {...action} />)}
                  </ol>
                </section>
              ) : null}
            </div>

            <footer className="mt-8 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-h-12 items-center">
                {step > 1 ? (
                  <Button type="button" variant="outline" className="min-h-12" onClick={returnToPreviousStep}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Retour
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-col gap-2 sm:items-end">
                {currentContinueMessage && step < 4 && !saveFeedback ? (
                  <p id="continue-requirement-message" className="max-w-md text-sm text-muted-foreground sm:text-right" role="status">{currentContinueMessage}</p>
                ) : null}
                {step === 1 ? (
                  <Button
                    type="button"
                    className="min-h-12 w-full sm:w-auto"
                    disabled={saveSchool.isPending || status.isFetching}
                    onClick={submitSchoolInfo}
                  >
                    {saveSchool.isPending ? <><Spinner size="sm" className="mr-2" />Enregistrement…</> : statusData.activeYear ? "Enregistrer et continuer" : "Enregistrer les informations"}
                  </Button>
                ) : null}
                {step === 2 || step === 3 ? (
                  <Button
                    type="button"
                    className="min-h-12 w-full sm:w-auto"
                    disabled={!isStepAccessible((step + 1) as OnboardingStep, statusData) || status.isFetching}
                    aria-describedby={currentContinueMessage ? "continue-requirement-message" : undefined}
                    onClick={() => goToStep((step + 1) as OnboardingStep)}
                  >
                    Continuer
                  </Button>
                ) : null}
                {step === 4 ? (
                  <Button type="button" className="min-h-12 w-full sm:w-auto" disabled={!isStepAccessible(5, statusData) || status.isFetching} onClick={() => goToStep(5)}>
                    Continuer sans import
                  </Button>
                ) : null}
                {step === 5 ? (
                  <>
                    {!isStepComplete(5, statusData) ? (
                      <p role="status" className="max-w-md text-sm text-muted-foreground sm:text-right">
                        {continueMessage(firstIncompleteStep(statusData), statusData) ?? "Complétez les prérequis pour finaliser la configuration."}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      className="min-h-12 w-full sm:w-auto"
                      disabled={!verified || !isStepComplete(5, statusData) || status.isFetching || complete.isPending}
                      onClick={() => complete.mutate()}
                    >
                      {complete.isPending ? <><Spinner size="sm" className="mr-2" />Finalisation…</> : "Accéder au tableau de bord"}
                    </Button>
                  </>
                ) : null}
              </div>
            </footer>
          </div>
        </div>
      </Card>
    </div>
  )
}

export default function OnboardingWizard() {
  const user = useAuthStore((state) => state.user)
  const canConfigure = user?.role === "director"
  const school = useQuery({
    queryKey: ["school-info", user?.schemaName, user?.tenantId],
    queryFn: fetchSchoolInfo,
    enabled: canConfigure,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })

  if (!canConfigure) {
    return <Alert><AlertDescription>Seul le directeur de l’école peut accéder à cette configuration.</AlertDescription></Alert>
  }
  if (school.isPending) {
    return <div className="min-h-screen bg-muted/20 px-4 py-6"><Skeleton className="mx-auto h-72 w-full max-w-6xl" aria-label="Chargement de l’école" /></div>
  }
  if (!school.data?.id) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            Impossible de charger l’école.
            <Button type="button" variant="outline" className="min-h-12" onClick={() => void school.refetch()}>Réessayer</Button>
          </AlertDescription>
        </Alert>
      </div>
    )
  }
  return (
    <div className="min-h-screen bg-muted/20 px-4 py-5 md:px-8 md:py-7">
      {school.isError ? (
        <Alert variant="destructive" className="mx-auto mb-5 max-w-6xl">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            Impossible d’actualiser les informations de l’école. Vos saisies restent conservées.
            <Button type="button" variant="outline" className="min-h-12" onClick={() => void school.refetch()}>
              Réessayer
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <SchoolOnboarding key={school.data.id} school={school.data} schoolId={school.data.id} />
    </div>
  )
}
