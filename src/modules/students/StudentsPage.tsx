import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Column, ColumnDef } from "@tanstack/react-table"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import axios from "axios"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Phone, Search } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { listClasses, listLevels } from "@/modules/academic/academic.api"
import { listEnrollments } from "@/modules/enrollments/enrollments.api"
import { fetchFinancialSummary } from "@/modules/finance/finance.api"
import StudentAbsencePanel from "@/modules/students/components/StudentAbsencePanel"
import { StudentsExportButton } from "@/modules/students/components/StudentsExportButton"
import {
  getStudentAbsenceStats,
  getParentAccessMode,
  listStudents,
  sendPendingStudentParentAccess,
  type StudentItem,
  type StudentParentAccessDispatchResult,
} from "@/modules/students/students.api"
import { DataTable, EmptyState, PageLayout, StatusPill } from "@/shared/components"
import { KeyFigure } from "@/shared/components/KeyFigure"
import { ResetFiltersButton } from "@/shared/components/ResetFiltersButton"
import { TourGuide } from "@/shared/components/TourGuide"
import { HomeroomTeacherReminder } from "@/shared/components/HomeroomTeacherReminder"
import { AddIcon, AppIcon, ChevronRightIcon, StudentsIcon } from "@/shared/components/icons"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { isStaffRole, useAuthStore } from "@/shared/store/auth.store"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatFcfa } from "@/shared/utils/formatting"
import { getInitials } from "@/shared/utils/avatar"
import { studentsTourSteps } from "@/shared/lib/tour-steps"
import { userMessageOf } from "@/shared/api/api-error"
import { formatIvorianPhone } from "@/shared/utils/phone"

type StudentTableRow = StudentItem & {
  name: string
  parentDisplayName: string
  parentPhoneDisplay: string
  monthlyAbsences: number
}

const STUDENTS_PAGE_SIZE = 20

const toMonthRange = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: end.toISOString().slice(0, 10),
  }
}

const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count > 1 ? pluralForm : singular}`
const CARD = "rounded-lg border bg-card shadow-soft"


function SortableHeader<TData>({ column, label }: { column: Column<TData, unknown>; label: string }) {
  return (
    <span className={cn("text-sm font-medium", column.getIsSorted() ? "text-foreground" : "text-muted-foreground")}>
      {label}
    </span>
  )
}

export default function StudentsPage() {
  const { toast } = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const { hasPermission } = usePermissions()
  const studentLabels = useStudentLabels()
  const canViewStudents = hasPermission("students.view")
  const canViewAttendance = hasPermission("attendance.view")
  const activeTab = canViewAttendance && (!canViewStudents || searchParams.get("tab") === "absences") ? "absences" : "liste"
  const classFilter = searchParams.get("list_class") ?? "all"
  const levelFilter = searchParams.get("list_level") ?? "all"
  const rawStatus = searchParams.get("list_status")
  const statusFilter: "all" | "active" | "inactive" =
    rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "all"
  const searchTerm = searchParams.get("list_search") ?? ""
  // F2-U8-10 : la saisie est locale ; l'adresse (donc la requête) n'est mise à jour que 300 ms après la dernière frappe.
  const [searchInput, setSearchInput] = useState(searchTerm)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    setSearchInput((previous) => (previous.trim() === searchTerm ? previous : searchTerm))
  }, [searchTerm])
  useEffect(() => () => {
    if (searchTimerRef.current !== null) clearTimeout(searchTimerRef.current)
  }, [])
  const requestedPage = Number(searchParams.get("list_page") ?? "1")
  const listPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const returnTo = `${window.location.pathname}${window.location.search}`
  const canCreateStudent = hasPermission("students.create")
  const canEditStudents = hasPermission("students.edit")
  const [parentDispatchResult, setParentDispatchResult] = useState<StudentParentAccessDispatchResult | null>(null)
  const setListParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(searchParams)
    if (value === fallback || value.length === 0) next.delete(key)
    else next.set(key, value)
    if (key !== "list_page") next.delete("list_page")
    if (!next.has("tab")) next.set("tab", "liste")
    setSearchParams(next, { replace: true })
  }
  const resetListFilters = () => {
    const next = new URLSearchParams(searchParams)
    for (const key of ["list_class", "list_level", "list_status", "list_search", "list_page"]) next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const monthRange = useMemo(() => toMonthRange(), [])
  const monthAbsencesQuery = useQuery({
    queryKey: ["students", "kpi", "absences", monthRange.dateFrom, monthRange.dateTo],
    queryFn: () => getStudentAbsenceStats({ from: monthRange.dateFrom, to: monthRange.dateTo, minAbsences: 1 }),
    enabled: canViewStudents && canViewAttendance,
  })
  const classesQuery = useQuery({
    queryKey: ["students", "classes"],
    queryFn: () => listClasses(),
    enabled: canViewStudents,
  })
  const levelsQuery = useQuery({
    queryKey: ["students", "levels"],
    queryFn: listLevels,
    enabled: canViewStudents,
  })

  useEffect(() => {
    const classes = classesQuery.data?.classes
    if (!classes || classFilter === "all" || levelFilter === "all") return
    const selected = classes.find((item) => item.id === classFilter)
    if (!selected || selected.level.id !== levelFilter) {
      const next = new URLSearchParams(searchParams)
      next.delete("list_class")
      next.delete("list_page")
      setSearchParams(next, { replace: true })
    }
  }, [classesQuery.data, classFilter, levelFilter, searchParams, setSearchParams])

  const studentsQuery = useQuery({
    queryKey: ["students", "list", levelFilter, classFilter, statusFilter, searchTerm, listPage],
    queryFn: () =>
      listStudents({
        page: listPage,
        limit: STUDENTS_PAGE_SIZE,
        classId: classFilter === "all" ? undefined : classFilter,
        levelId: levelFilter === "all" ? undefined : levelFilter,
        isActive: statusFilter === "all" ? undefined : statusFilter === "active",
        search: searchTerm.trim() || undefined,
        sortByName: true,
      }),
    enabled: canViewStudents,
    // Changement de filtre, de recherche ou de page : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData,
  })

  const parentAccessModeQuery = useQuery({
    queryKey: ["students", "parent-access-mode"],
    queryFn: getParentAccessMode,
    enabled: canEditStudents,
  })

  const sendPendingParentAccessMutation = useMutation({
    mutationFn: sendPendingStudentParentAccess,
    onSuccess: (result) => {
      setParentDispatchResult(result)
      const alreadySent = result.items.filter((item) => item.status === "already_sent").length
      const missing = result.items.filter((item) => item.status === "not_found").length
      const failed = result.items.filter((item) => item.status === "failed").length
      toast({
        title: "Envoi groupé terminé",
        description: `${result.queued} en file, ${alreadySent} déjà transmis, ${missing} introuvable(s), ${failed} échec(s).`,
      })
    },
    onError: (error) => {
      toast({
        title: "Envoi impossible",
        description:
          userMessageOf(error, "Impossible d’envoyer les accès parents."),
        variant: "destructive",
      })
    },
  })

  useEffect(() => {
    // Le nombre de pages d'un ancien filtre ne doit pas ramener la page demandée en arrière.
    if (studentsQuery.isPlaceholderData) return
    const totalPages = studentsQuery.data?.pagination.totalPages
    if (totalPages === undefined || listPage <= Math.max(1, totalPages)) return
    const next = new URLSearchParams(searchParams)
    if (totalPages <= 1) next.delete("list_page")
    else next.set("list_page", String(totalPages))
    setSearchParams(next, { replace: true })
  }, [studentsQuery.data?.pagination.totalPages, studentsQuery.isPlaceholderData, listPage, searchParams, setSearchParams])


  const students = studentsQuery.data?.data ?? []

  // Absences du mois par élève : même source que l'indicateur « Absences du mois » (absences + justifiées, appels faits).
  const absencesMap = useMemo<Record<string, number>>(
    () => Object.fromEntries((monthAbsencesQuery.data ?? []).map((row) => [row.studentId, row.absenceCount + row.excusedCount])),
    [monthAbsencesQuery.data]
  )

  const tableData = useMemo<StudentTableRow[]>(
    () =>
      students.map((student) => ({
        ...student,
        name: `${formatPersonName({ lastName: student.lastName, firstName: student.firstName })}`.trim(),
        parentDisplayName: student.parentName ?? student.parentName2 ?? "Non renseigné",
        parentPhoneDisplay: formatIvorianPhone(student.parentPhone ?? student.parentPhone2) || "Non renseigné",
        monthlyAbsences: absencesMap[student.id] ?? 0,
      })),
    [absencesMap, students]
  )

  // Indicateurs d'en-tête : toute l'école (année active), indépendants des filtres de la liste.
  const canViewEnrollments = hasPermission("enrollments.view")
  const canViewPayments = hasPermission("payments.view")
  const totalQuery = useQuery({
    queryKey: ["students", "kpi", "total"],
    queryFn: () => listStudents({ page: 1, limit: 1 }),
    enabled: canViewStudents,
  })
  const newEnrollmentsQuery = useQuery({
    queryKey: ["students", "kpi", "enrollments", "new_registration"],
    queryFn: () => listEnrollments({ page: 1, limit: 1, type: "new_registration", status: "confirmed" }),
    enabled: canViewStudents && canViewEnrollments,
  })
  const reEnrollmentsQuery = useQuery({
    queryKey: ["students", "kpi", "enrollments", "re_registration"],
    queryFn: () => listEnrollments({ page: 1, limit: 1, type: "re_registration", status: "confirmed" }),
    enabled: canViewStudents && canViewEnrollments,
  })
  const financialSummaryQuery = useQuery({
    queryKey: ["students", "kpi", "financial-summary"],
    queryFn: () => fetchFinancialSummary(),
    enabled: canViewStudents && canViewPayments,
  })

  const newCount = newEnrollmentsQuery.data?.pagination.total ?? 0
  const reCount = reEnrollmentsQuery.data?.pagination.total ?? 0
  const absenceRows = monthAbsencesQuery.data ?? []
  const unjustifiedAbsences = absenceRows.reduce((sum, row) => sum + row.absenceCount, 0)
  const monthAbsences = unjustifiedAbsences + absenceRows.reduce((sum, row) => sum + row.excusedCount, 0)
  const lateStudents = financialSummaryQuery.data?.school?.students_late_count ?? 0
  const lateRemaining = Number(financialSummaryQuery.data?.school?.remaining_to_collect ?? 0)
  const filtersActive = levelFilter !== "all" || classFilter !== "all" || statusFilter !== "all" || searchTerm.length > 0

  const columns = useMemo<ColumnDef<StudentTableRow>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label={studentLabels.singular} />,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="h-10 w-10 flex-shrink-0">
              <AvatarFallback className="bg-brand-tint text-sm font-semibold text-brand-strong">{getInitials(row.original.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-semibold">{row.original.name}</p>
              <p className="text-sm text-muted-foreground">
                {row.original.matricule ? `Matricule : ${row.original.matricule}` : studentLabels.singular}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "className",
        header: "Classe",
        cell: ({ row }) => <span className="block max-w-[14rem] truncate font-medium">{row.original.className ?? "Classe indisponible"}</span>,
      },
      {
        id: "parent",
        accessorFn: (row) => `${row.parentDisplayName} ${row.parentPhoneDisplay}`,
        header: "Parent à contacter",
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium">{row.original.parentDisplayName}</p>
            <p className="flex max-w-[14rem] items-center gap-1.5 truncate text-sm text-muted-foreground">
              <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {row.original.parentPhoneDisplay}
            </p>
          </div>
        ),
      },
      ...(canViewAttendance ? [{
        accessorKey: "monthlyAbsences",
        header: ({ column }) => <SortableHeader column={column} label="Absences du mois" />,
        cell: ({ row }) => (
          <span
            aria-label={plural(row.original.monthlyAbsences, "absence")}
            className={cn(
              "inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-sm font-semibold tabular-nums",
              row.original.monthlyAbsences > 3 ? "bg-danger-soft text-danger-strong" : row.original.monthlyAbsences > 0 ? "bg-warning-soft text-warning-strong" : "bg-muted text-muted-foreground"
            )}
          >
            {row.original.monthlyAbsences}
          </span>
        ),
      } satisfies ColumnDef<StudentTableRow>] : []),
      {
        accessorKey: "isActive",
        header: "Statut",
        cell: ({ row }) => <StatusPill tone={row.original.isActive ? "success" : "neutral"}>{row.original.isActive ? "Actif" : "Inactif"}</StatusPill>,
      },
      {
        id: "open",
        header: () => <span className="sr-only">Ouvrir</span>,
        cell: () => <ChevronRightIcon className="ml-auto h-4 w-4 text-muted-foreground" aria-hidden="true" />,
      },
    ],
    [canViewAttendance, studentLabels.singular]
  )

  const tour = useTourGuide("students", Boolean(user && (user.role === "director" || isStaffRole(user.role))))

  if (!user) {
    return null
  }

  if (user.role !== "director" && !isStaffRole(user.role)) {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive">
          <AlertDescription>Cette page est réservée au staff et à la direction.</AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <>
    <TourGuide
      steps={studentsTourSteps}
      run={tour.run}
      stepIndex={tour.stepIndex}
      onStepChange={tour.setStepIndex}
      onFinish={tour.markDone}
    />
    <PageLayout
      title={studentLabels.plural}
      subtitle={`Liste des ${studentLabels.pluralLower} et suivi des absences`}
      actions={
        <>
          {parentAccessModeQuery.data?.available ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-10"
              disabled={sendPendingParentAccessMutation.isPending}
              onClick={() => {
                setParentDispatchResult(null)
                sendPendingParentAccessMutation.mutate()
              }}
            >
              {sendPendingParentAccessMutation.isPending ? "Envoi des accès…" : "Envoyer les accès parents en attente"}
            </Button>
          ) : null}
          {canViewStudents ? <Button asChild variant="default" className="min-h-10" data-tour="students-dossiers-btn"><Link to="/students/history">Tous les dossiers {studentLabels.pluralLower}</Link></Button> : null}
          {canViewStudents ? (
            <StudentsExportButton iconOnly noun={studentLabels.pluralLower} levelFilter={levelFilter} classFilter={classFilter} statusFilter={statusFilter} searchTerm={searchTerm} />
          ) : null}
        </>
      }
    >
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const next = new URLSearchParams(searchParams)
          next.set("tab", value === "absences" ? "absences" : "liste")
          setSearchParams(next, { replace: true })
        }}
        className="space-y-5"
      >
        <HomeroomTeacherReminder />
        <TabsList data-tour="students-tablist" className={cn("grid h-auto w-full rounded-xl border border-border bg-muted/50 p-1 sm:w-full", canViewStudents && canViewAttendance ? "grid-cols-2 md:w-[420px]" : "grid-cols-1 md:w-[220px]")}>
          {canViewStudents ? (
            <TabsTrigger value="liste" className="min-h-12 rounded-lg text-sm font-medium">Liste</TabsTrigger>
          ) : null}
          {canViewAttendance ? (
            <TabsTrigger value="absences" className="min-h-12 rounded-lg text-sm font-medium">Absences</TabsTrigger>
          ) : null}
        </TabsList>

        {canViewStudents ? (
        <TabsContent value="liste" className="space-y-5">
          {parentAccessModeQuery.isError ? (
            <Alert variant="destructive"><AlertDescription>Impossible de vérifier le mode d’accès parent.</AlertDescription></Alert>
          ) : null}
          {parentDispatchResult ? (
            <Alert aria-live="polite">
              <AlertDescription>
                {parentDispatchResult.items.length === 0
                  ? `Aucun compte parent éligible n’est lié à un ${studentLabels.singularLower} confirmé.`
                  : `${parentDispatchResult.queued} en file · ${parentDispatchResult.items.filter((item) => item.status === "already_sent").length} déjà transmis · ${parentDispatchResult.items.filter((item) => item.status === "not_found").length} introuvable(s) · ${parentDispatchResult.items.filter((item) => item.status === "failed").length} échec(s).`}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="students-overview">
            <KeyFigure variant="boxed" size="xl" label="Effectif total"
              value={totalQuery.isPending ? "…" : totalQuery.isError ? "-" : totalQuery.data.pagination.total}
              hint={totalQuery.isError ? "Effectif indisponible" : "Inscrits"} />
            {canViewEnrollments ? (
              <KeyFigure variant="boxed" size="xl" label={`Nouveaux ${studentLabels.pluralLower}`}
                value={newEnrollmentsQuery.isPending ? "…" : newEnrollmentsQuery.isError ? "-" : newCount}
                hint={newEnrollmentsQuery.isError || reEnrollmentsQuery.isError
                  ? "Inscriptions indisponibles"
                  : reEnrollmentsQuery.isPending ? "…" : `${plural(reCount, "réinscrit")} · ${newCount + reCount > 0 ? Math.round((reCount / (newCount + reCount)) * 100) : 0} %`} />
            ) : null}
            {canViewAttendance ? (
              <KeyFigure variant="boxed" size="xl" label="Absences du mois" tone={monthAbsences > 0 ? "warning" : "default"}
                value={monthAbsencesQuery.isPending ? "…" : monthAbsencesQuery.isError ? "-" : monthAbsences}
                hint={monthAbsencesQuery.isError
                  ? "Absences indisponibles"
                  : `${plural(absenceRows.length, studentLabels.singularLower, studentLabels.pluralLower)} · ${plural(unjustifiedAbsences, "non justifiée", "non justifiées")}`} />
            ) : null}
            {canViewPayments ? (
              <KeyFigure variant="boxed" size="xl" label="Scolarité en retard"
                value={financialSummaryQuery.isPending ? "…" : financialSummaryQuery.isError || !financialSummaryQuery.data.school ? "-" : lateStudents}
                hint={financialSummaryQuery.isError || (financialSummaryQuery.isSuccess && !financialSummaryQuery.data.school)
                  ? "Situation financière indisponible"
                  : `${lateStudents > 1 ? studentLabels.pluralLower : studentLabels.singularLower} · ${formatFcfa(lateRemaining)} restants`} />
            ) : null}
          </div>

          <div className={cn(CARD, "p-4")} data-tour="students-filters">
            {classesQuery.isError || levelsQuery.isError ? (
              <Alert variant="destructive" className="mb-3"><AlertDescription>Impossible de charger les niveaux et classes.</AlertDescription></Alert>
            ) : null}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]">
              <div className="relative md:col-span-2 xl:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  className="min-h-10 pl-9"
                  value={searchInput}
                  aria-label={`Rechercher un ${studentLabels.singularLower} par nom`}
                  onChange={(event) => {
                    const next = event.target.value
                    setSearchInput(next)
                    if (searchTimerRef.current !== null) clearTimeout(searchTimerRef.current)
                    searchTimerRef.current = setTimeout(() => setListParam("list_search", next.trim(), ""), 300)
                  }}
                  placeholder={`Rechercher un ${studentLabels.singularLower} par nom`}
                />
              </div>
              <Select value={levelFilter} onValueChange={(value) => {
                const next = new URLSearchParams(searchParams)
                if (value === "all") next.delete("list_level")
                else next.set("list_level", value)
                const selected = classesQuery.data?.classes.find((item) => item.id === classFilter)
                if (classFilter !== "all" && value !== "all" && (!selected || selected.level.id !== value)) next.delete("list_class")
                next.delete("list_page")
                setSearchParams(next, { replace: true })
              }}>
                <SelectTrigger className="min-h-10" aria-label="Niveau de la liste"><SelectValue placeholder="Niveau" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les niveaux</SelectItem>
                  {(levelsQuery.data ?? []).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select
                value={classFilter}
                onValueChange={(value) => setListParam("list_class", value, "all")}
              >
                <SelectTrigger className="min-h-10" aria-label="Classe de la liste">
                  <SelectValue placeholder="Classe" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les classes</SelectItem>
                  {(classesQuery.data?.classes ?? []).filter((item) => levelFilter === "all" || item.level.id === levelFilter).map((classItem) => (
                    <SelectItem key={classItem.id} value={classItem.id}>
                      {classItem.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(value: "all" | "active" | "inactive") =>
                  setListParam("list_status", value, "all")
                }
              >
                <SelectTrigger className="min-h-10" aria-label="Statut de la liste">
                  <SelectValue placeholder="Statut" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  <SelectItem value="active">Actifs</SelectItem>
                  <SelectItem value="inactive">Inactifs</SelectItem>
                </SelectContent>
              </Select>
              <ResetFiltersButton active={filtersActive} onReset={resetListFilters} />
            </div>
          </div>

          {studentsQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{`Impossible de charger la liste des ${studentLabels.pluralLower}.`}</AlertDescription>
            </Alert>
          ) : null}

          {!studentsQuery.isError ? (
            <div data-tour="students-table" >
            <DataTable
              paginationNoun={studentLabels.pluralLower}
              columns={columns}
              data={tableData}
              isLoading={studentsQuery.isLoading}
              busy={studentsQuery.isPlaceholderData}
              pageSize={STUDENTS_PAGE_SIZE}
              serverPagination={{
                pageIndex: listPage - 1,
                pageCount: studentsQuery.data?.pagination.totalPages ?? 0,
                total: studentsQuery.data?.pagination.total ?? 0,
                onPageChange: (pageIndex) => setListParam("list_page", String(pageIndex + 1), "1"),
              }}
              onRowClick={(student) =>
                navigate(`/students/${student.id}?returnTo=${encodeURIComponent(returnTo)}`)
              }
              emptyState={
                <EmptyState
                  icon={<AppIcon icon={StudentsIcon} size="md" className="text-muted-foreground" />}
                  title={`Aucun ${studentLabels.singularLower}`}
                  message={!filtersActive
                    ? "Aucune inscription confirmée pour l’année active. Les dossiers en attente restent dans Inscriptions."
                    : `Aucun ${studentLabels.singularLower} trouvé avec les filtres actuels.`}
                  action={
                    hasPermission("enrollments.create")
                      ? { label: `Inscrire un ${studentLabels.singularLower}`, onClick: () => navigate("/enrollments/new"), icon: AddIcon }
                      : undefined
                  }
                />
              }
              mobileCard={(student) => (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 whitespace-normal rounded-xl border bg-card p-4 text-left shadow-sm"
                  onClick={() =>
                    navigate(`/students/${student.id}?returnTo=${encodeURIComponent(returnTo)}`)
                  }
                >
                  <Avatar className="h-10 w-10 flex-shrink-0">
                    <AvatarFallback className="bg-brand-tint text-sm font-semibold text-brand-strong">{getInitials(student.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{student.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {student.matricule ? `${student.className ?? "Classe indisponible"} · ${student.matricule}` : student.className ?? "Classe indisponible"}
                    </p>
                  </div>
                  <div className="min-w-0 flex flex-col items-end gap-1">
                    {canViewAttendance ? (
                      <span className="text-xs font-semibold tabular-nums text-muted-foreground">{student.monthlyAbsences} abs.</span>
                    ) : null}
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{student.parentPhoneDisplay}</span>
                  </div>
                  <ChevronRightIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                </Button>
              )}
            />
            </div>
          ) : null}
        </TabsContent>
        ) : null}

        {canViewAttendance ? (
          <TabsContent value="absences">
            <StudentAbsencePanel />
          </TabsContent>
        ) : null}
      </Tabs>

    </PageLayout>
    </>
  )
}
