import { OnboardingReturn, useOnboardingContext } from "@/modules/onboarding/OnboardingReturn"
import { Link } from "react-router-dom"
import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowLeft, ChevronLeft, ChevronRight, Info } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { fetchImportContext, fetchImportHistory, type ImportType } from "@/modules/import-export/import-export.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Spinner } from "@/shared/components/Spinner"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { ContextualHelp } from "@/shared/components/ContextualHelp"
import { useOfflineGuard } from "@/shared/hooks/useOfflineGuard"
import { CalendarClockIcon } from "@/shared/components/icons"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useStudentLabels, type StudentLabels } from "@/shared/hooks/useStudentLabel"
import { useAuthStore } from "@/shared/store/auth.store"
import { PageHeader, HEADER_CONTROL_HEIGHT } from "@/shared/components/PageHeader"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { historicalStudentsImportTourSteps, importTourSteps } from "@/shared/lib/tour-steps"
import ImportWizard from "./ImportWizard"
import { HistoricalStudentsImport } from "./HistoricalStudentsImport"

const HISTORY_PAGE_SIZE = 10

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

const buildLabelByType = (labels: StudentLabels): Record<ImportType, string> => ({
  students: labels.plural,
  teachers: "Professeurs",
  schedule: "Emploi du temps",
})

// Build a list of the last 12 months as "YYYY-MM" for the month filter
const buildMonthOptions = (): Array<{ value: string; label: string }> => {
  const options: Array<{ value: string; label: string }> = []
  const now = new Date()
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1))
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
    const label = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })
    options.push({ value, label })
  }
  return options
}

const MONTH_OPTIONS = buildMonthOptions()

export default function ImportPage() {
  const [searchParams] = useSearchParams()
  const onboardingContext = useOnboardingContext()
  const guidedReturn = onboardingContext.target
  const { hasPermission } = usePermissions()
  const studentLabels = useStudentLabels()
  const { isBlocked: isImportBlocked } = useOfflineGuard()
  const labelByType = buildLabelByType(studentLabels)
  const user = useAuthStore((state) => state.user)
  const isDirector = user?.role === "director"
  const tour = useTourGuide("import", !guidedReturn)
  const canImportStudents = isDirector || hasPermission("import.students")
  const canImportTeachers = isDirector || hasPermission("import.teachers")
  const canImportSchedule = isDirector || hasPermission("import.schedule")
  const canReturnToSchedule = isDirector || hasPermission("schedule.view")
  const accessQuery = useQuery({
    queryKey: ["import-context", user?.schemaName, user?.tenantId], queryFn: fetchImportContext,
    enabled: canImportStudents || canImportTeachers || canImportSchedule, staleTime: 0,
  })
  const initialProfileContext = Boolean(guidedReturn) && accessQuery.data?.canImportProfiles === true
  const isInitialTeacherImport = initialProfileContext && searchParams.get("type") !== "students"
  const allowedImportTypes = useMemo(() => ([
    initialProfileContext && searchParams.get("type") === "students" && canImportStudents ? "students" : null,
    initialProfileContext && searchParams.get("type") !== "students" && canImportTeachers ? "teachers" : null,
    !initialProfileContext && canImportSchedule ? "schedule" : null,
  ].filter((value): value is ImportType => value !== null)), [canImportStudents, canImportTeachers, canImportSchedule, initialProfileContext, searchParams])
  const canViewHistory = (canImportStudents || canImportTeachers || canImportSchedule) && accessQuery.isSuccess && !initialProfileContext
  const requestedType = searchParams.get("type")
  const [activeImportType, setActiveImportType] = useState<ImportType>(
    requestedType === "teachers" || requestedType === "schedule" || requestedType === "students" ? requestedType : allowedImportTypes[0] ?? "students"
  )

  const selectedImportType = allowedImportTypes.includes(activeImportType) ? activeImportType : allowedImportTypes[0]
  const isHistoricalStudentsImport = initialProfileContext && selectedImportType === "students"
  // Contexte ordinaire : seul l'emploi du temps est importable, la page n'a pas à se présenter comme un import générique.
  const isScheduleOnlyImport = allowedImportTypes.length === 1 && allowedImportTypes[0] === "schedule"
  const checkingAccess = accessQuery.isLoading

  // History filter state
  const [historyPage, setHistoryPage] = useState(1)
  const [historyMonth, setHistoryMonth] = useState<string | undefined>(undefined)
  const [historyType, setHistoryType] = useState<ImportType | undefined>(undefined)

  const historyQuery = useQuery({
    queryKey: ["import-history", user?.schemaName, user?.tenantId, { page: historyPage, month: historyMonth, type: historyType }],
    queryFn: () =>
      fetchImportHistory({
        limit: HISTORY_PAGE_SIZE,
        page: historyPage,
        month: historyMonth,
        type: historyType,
      }),
    enabled: canViewHistory,
    // Changement de page ou de filtre : on garde l'historique précédent (atténué).
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    if (!allowedImportTypes.length) return
    if (!allowedImportTypes.includes(activeImportType)) {
      setActiveImportType(allowedImportTypes[0])
    }
  }, [activeImportType, allowedImportTypes])
  useEffect(() => {
    if (requestedType === "teachers" || requestedType === "schedule" || requestedType === "students") {
      if (allowedImportTypes.includes(requestedType)) setActiveImportType(requestedType)
    }
  }, [allowedImportTypes, requestedType])

  // Reset to page 1 when filters change
  const handleMonthChange = (value: string) => {
    setHistoryMonth(value === "all" ? undefined : value)
    setHistoryPage(1)
  }

  const handleTypeChange = (value: string) => {
    setHistoryType(value === "all" ? undefined : (value as ImportType))
    setHistoryPage(1)
  }

  const historyResult = historyQuery.data
  const historyItems = historyResult?.items ?? []
  const totalPages = historyResult?.totalPages ?? 1
  const totalItems = historyResult?.total ?? 0

  return (
    <>
      {!guidedReturn ? (
        <TourGuide
          steps={
            isHistoricalStudentsImport
              ? historicalStudentsImportTourSteps
              : importTourSteps
          }
          run={tour.run}
          stepIndex={tour.stepIndex}
          onStepChange={tour.setStepIndex}
          onFinish={tour.markDone}
        />
      ) : null}
      <div className="space-y-6">
        <OfflineIndicator />
        <OnboardingReturn />
        <PageHeader
          tourId="import-header"
          className="!mt-0"
          title={isScheduleOnlyImport ? "Import de l’emploi du temps" : "Import de données"}
          hideAide={Boolean(guidedReturn)}
          subtitle={
            <>
              {isHistoricalStudentsImport
                ? `Profils ${studentLabels.pluralLower} et contacts parents pour les réinscriptions.`
                : isInitialTeacherImport
                  ? "Importez les profils et contrats des professeurs. Les affectations viendront après les inscriptions."
                  : "Importez l’emploi du temps et consultez les opérations déjà effectuées."}
              {initialProfileContext ? <span className="mt-1 block">Facultatif : vous pourrez importer ces profils plus tard.</span> : null}
            </>
          }
          actions={
            !guidedReturn && canReturnToSchedule ? (
              <Button asChild variant="outline" className={HEADER_CONTROL_HEIGHT}>
                <Link to="/schedule"><ArrowLeft aria-hidden="true" className="mr-1.5 h-4 w-4" />Retour à l&apos;EDT</Link>
              </Button>
            ) : null
          }
        />

        <div>
          {checkingAccess ? (
            <div
              role="status"
              className="flex min-h-64 items-center justify-center gap-3 rounded-lg bg-muted text-sm text-muted-foreground"
            >
              <Spinner size="sm" />
              Vérification du contexte d’import…
            </div>
          ) : accessQuery.isError ? (
            <QueryErrorState
              message="Impossible de vérifier le contexte d’import."
              onRetry={() => {
                void accessQuery.refetch();
              }}
            />
          ) : (
            <>
              {!initialProfileContext && accessQuery.data?.canImportProfiles ? (
                <ContextualHelp
                  title="Imports de profils pendant l’initialisation"
                  className="mb-4"
                >
                  {user?.tenantId ? (
                    <div className="space-y-3">
                      <p>
                        Les {studentLabels.pluralLower} et les professeurs peuvent être importés en
                        plusieurs lots avant la finalisation de la configuration
                        initiale.
                      </p>
                      <Button asChild variant="outline" className="min-h-10">
                        <Link
                          to={`/onboarding?step=4&school=${encodeURIComponent(user.tenantId)}`}
                        >
                          Préparer les profils à l’étape 4
                        </Link>
                      </Button>
                    </div>
                  ) : (
                    <p>Préparez les profils depuis l’étape 4 de l’initialisation.</p>
                  )}
                </ContextualHelp>
              ) : null}
              {allowedImportTypes.length > 0 ? (
                isImportBlocked ? (
                  <ContextualHelp
                    title="Import indisponible hors ligne"
                    tone="warning"
                  >
                    L'import de fichiers nécessite une connexion réseau active.
                    Reconnectez-vous puis recommencez.
                  </ContextualHelp>
                ) : isHistoricalStudentsImport ? (
                  <div className="space-y-4">
                    <HistoricalStudentsImport
                      key={`${user?.schemaName}:${user?.tenantId}`}
                    />
                  </div>
                ) : (
                  <ImportWizard
                    selectedImportType={selectedImportType}
                    onImportTypeChange={setActiveImportType}
                    allowedImportTypes={allowedImportTypes}
                    maxTeacherFileSizeMb={isInitialTeacherImport ? 10 : undefined}
                  />
                )
              ) : (
                <ContextualHelp
                  title="Import indisponible pour votre poste"
                  tone="warning"
                >
                  Aucun import n’est disponible pour votre poste dans ce
                  contexte.
                </ContextualHelp>
              )}
            </>
          )}
        </div>

        {canViewHistory ? (
          <Card data-tour="import-history">
            <CardHeader className=" border-none">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CalendarClockIcon className="h-5 w-5" />
                    Historique des imports
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Opérations d’import confirmées.
                  </CardDescription>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={historyMonth ?? "all"}
                    onValueChange={handleMonthChange}
                  >
                    <SelectTrigger className="min-h-10 w-[160px] text-xs">
                      <SelectValue placeholder="Tous les mois" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous les mois</SelectItem>
                      {MONTH_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={historyType ?? "all"}
                    onValueChange={handleTypeChange}
                  >
                    <SelectTrigger className="min-h-10 w-[150px] text-xs">
                      <SelectValue placeholder="Tous les types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous les types</SelectItem>
                      <SelectItem value="students">
                        {studentLabels.plural}
                      </SelectItem>
                      <SelectItem value="teachers">Professeurs</SelectItem>
                      <SelectItem value="schedule">Emploi du temps</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className={`space-y-4 ${busyZoneClass(historyQuery.isPlaceholderData)}`} aria-busy={historyQuery.isPlaceholderData}>
              {historyQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">
                  Chargement de l’historique...
                </p>
              ) : null}

              {historyQuery.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    Impossible de charger l’historique des imports.
                  </AlertDescription>
                </Alert>
              ) : null}

              {!historyQuery.isLoading &&
              !historyQuery.isError &&
              historyItems.length === 0 ? (
                <EmptyState
                  headingLevel={2}
                  title="Aucun import trouvé"
                  description={
                    (historyMonth ?? historyType)
                      ? "Aucun import ne correspond aux filtres sélectionnés."
                      : "Les imports validés apparaîtront ici."
                  }
                />
              ) : null}

              {!historyQuery.isLoading &&
              !historyQuery.isError &&
              historyItems.length > 0 ? (
                <>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Action par</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead className="text-right">Importés</TableHead>
                          <TableHead className="text-right">
                            Mis à jour
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historyItems.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              {formatDateTime(item.importedAt)}
                            </TableCell>
                            <TableCell>
                              <p className="font-medium">
                                {item.importedByName ?? "Utilisateur inconnu"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {item.importedByRole ?? "Rôle non renseigné"}
                              </p>
                            </TableCell>
                            <TableCell>
                              <p>{labelByType[item.type]}</p>
                              {item.schedulePeriod && (
                                <p className="text-xs text-muted-foreground">
                                  (Période de validité : {item.schedulePeriod})
                                </p>
                              )}
                              {item.historicalSchoolYearLabel ? (
                                <p className="text-xs text-muted-foreground">
                                  Historique {item.historicalSchoolYearLabel}
                                </p>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              {item.importedCount}
                            </TableCell>
                            <TableCell className="text-right">
                              {item.updatedCount > 0 ? (
                                <span className="text-green-600">
                                  {item.updatedCount}
                                </span>
                              ) : (
                                <Badge variant="outline">Aucune</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination */}
                  <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>
                      {totalItems} résultat{totalItems !== 1 ? "s" : ""}
                      {totalPages > 1
                        ? ` · page ${historyPage}/${totalPages}`
                        : ""}
                    </span>
                    {totalPages > 1 ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-12 w-12"
                          disabled={historyPage <= 1 || historyQuery.isFetching}
                          onClick={() => setHistoryPage((p) => p - 1)}
                          aria-label="Page précédente"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-12 w-12"
                          disabled={
                            historyPage >= totalPages || historyQuery.isFetching
                          }
                          onClick={() => setHistoryPage((p) => p + 1)}
                          aria-label="Page suivante"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
