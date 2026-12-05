import { dateRangeIssue, updateDateRange } from "@/shared/lib/date-validation"
import { useMemo, useState } from "react"
import type { ColumnDef, Column } from "@tanstack/react-table"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import axios from "axios"

import { Search } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import TeacherAnalysisPanel from "@/modules/teachers/components/TeacherAnalysisPanel"
import TeacherForm from "@/modules/teachers/components/TeacherForm"
import {
  blockTeacher,
  createTeacher,
  exportTeacherHours,
  exportTeachersExcel,
  fetchTeacherAttendanceStats,
  getTeacherCompliance,
  getTeachers,
  sendCredentialsToTeachers,
  unblockTeacher,
  type DashboardTeacherComplianceItem,
  type TeacherListItem,
} from "@/modules/teachers/teachers.api"
import { formatMonthLabel, getCurrentMonth, getNextMonth, getPreviousMonth, isFutureMonth } from "@/shared/utils/month"
import {
  AddIcon,
  AppIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MoreIcon,
  TeachersIcon,
  ViewIcon,
} from "@/shared/components/icons"
import { ConfirmActionDialog, DataTable, EmptyState, OfflineGuard, PageLayout, StatusPill, MonthPicker } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { KeyFigure } from "@/shared/components/KeyFigure"
import { ListPagination } from "@/shared/components/ListPagination"
import { getInitials } from "@/shared/utils/avatar"
import { TourGuide } from "@/shared/components/TourGuide"
import { HomeroomTeacherReminder } from "@/shared/components/HomeroomTeacherReminder"
import { ExportListDialog } from "@/shared/components/ExportListDialog"
import { ResetFiltersButton } from "@/shared/components/ResetFiltersButton"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { isStaffRole, useAuthStore } from "@/shared/store/auth.store"
import { teachersTourSteps } from "@/shared/lib/tour-steps"
import { withMatricule } from "@/shared/utils/person-name"
import { useSchoolYearMonths } from "@/shared/hooks/useSchoolYearMonths"
import { apiErrorStatus, userMessageOf } from "@/shared/api/api-error"


const THIRTY_DAYS_MS = 1000 * 60 * 60 * 24 * 30

const toISODate = (date: Date) => date.toISOString().slice(0, 10)

const getDefaultExportPeriod = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { dateFrom: toISODate(start), dateTo: toISODate(end) }
}

const getLast30DaysPeriod = () => {
  const end = new Date()
  const start = new Date(end.getTime() - THIRTY_DAYS_MS)
  return { dateFrom: toISODate(start), dateTo: toISODate(end) }
}

const getApiErrorMessage = (error: unknown, fallback: string) =>
  userMessageOf(error, fallback)

type TeacherStatsMap = Record<
  string,
  { attendanceRate: number; hoursWorked: number; amountDue: number }
>

type TeacherTableRow = TeacherListItem & {
  name: string
  attendanceRate: number
}

type RankingTeacherRow = DashboardTeacherComplianceItem & {
  subjects: string[]
}


function SortableHeader<TData>({
  column,
  label,
}: {
  column: Column<TData, unknown>
  label: string
}) {
  return (
    <span
      className={cn(
        "text-sm font-medium",
        column.getIsSorted() ? "text-foreground" : "text-muted-foreground"
      )}
    >
      {label}
    </span>
  )
}

// teacherRowActions permet de gérer les actions spécifiques à chaque ligne du tableau (voir profil, bloquer/débloquer, exporter PDF) sans recréer les handlers à chaque rendu de ligne, 
// ce qui améliore les performances et évite les problèmes de focus dans le menu déroulant. Les handlers sont passés en props depuis la définition des colonnes, 
// garantissant ainsi une meilleure stabilité et réactivité de l'interface utilisateur.
function TeacherRowActions({
  teacher,
  onViewProfile,
  onToggleBlocked,
  onExportPdf,
  canToggleBlocked,
}: {
  teacher: TeacherTableRow
  onViewProfile: () => void
  onToggleBlocked: () => void
  onExportPdf: () => void
  canToggleBlocked: boolean
}) {
  return (
    <div onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={(event) => event.stopPropagation()}
          >
            <MoreIcon className="h-4 w-4" />
            <span className="sr-only">Actions pour {teacher.name}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={onViewProfile}>
            <ViewIcon className="mr-2 h-4 w-4" />
            Voir le profil
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const RANKING_PAGE_SIZE = 10
const CARD = "rounded-lg border bg-card shadow-soft"

type RateTone = "success" | "warning" | "danger" | "neutral"
/** Pastilles du classement : vert = 100 %, ambre = 50 à 99 %, rouge = moins de 50 % ; gris sans cours programmé. */
const rateTone = (rate: number, scheduled: boolean): RateTone => !scheduled ? "neutral" : rate >= 100 ? "success" : rate >= 50 ? "warning" : "danger"
const RATE_TEXT: Record<RateTone, string> = {
  success: "text-success-soft-foreground",
  warning: "text-warning-strong",
  danger: "text-danger-strong",
  neutral: "text-muted-foreground",
}
const RATE_DOT: Record<RateTone, string> = {
  success: "bg-status-present",
  warning: "bg-warning-strong",
  danger: "bg-status-absent",
  neutral: "bg-status-neutral",
}

const NotRanked = ({ label }: { label: string }) => <span className="font-semibold text-muted-foreground" aria-label={`${label} : non classé`}>-</span>

function RateCell({ label, rate, scheduled, ranked = true }: { label: string; rate: number; scheduled: boolean; ranked?: boolean }) {
  if (!ranked) return <NotRanked label={label} />
  const tone = rateTone(rate, scheduled)
  return (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap font-semibold tabular-nums", RATE_TEXT[tone])} aria-label={`${label} : ${Math.round(rate)} %`}>
      <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", RATE_DOT[tone])} />
      {Math.round(rate)} %
    </span>
  )
}

// TeacherRankingPanel affiche le classement de conformité des professeurs pour un mois donné, avec la possibilité de filtrer par matière.
export function TeacherRankingPanel({
  teachers,
}: {
  teachers: TeacherListItem[]
}) {
  const studentLabels = useStudentLabels()
  const navigate = useNavigate()
  const { hasPermission } = usePermissions()
  const canOpenProfile = hasPermission("teachers.view")
  const [month, setMonth] = useState(() => getCurrentMonth())
  const [subject, setSubject] = useState("all")
  const [page, setPage] = useState(1)
  // Liste complète des professeurs : options de matière et matières affichées sous chaque nom.
  const rankingTeachersQuery = useQuery({
    queryKey: ["teachers", "ranking", "subject-options"],
    queryFn: () => getTeachers({ page: 1, limit: 200 }),
    staleTime: 60_000,
  })
  const complianceQuery = useQuery({
    queryKey: ["teachers", "ranking", month, subject],
    queryFn: () => getTeacherCompliance(month, subject === "all" ? undefined : subject),
    staleTime: 60_000,
    retry: false,
    // Changement de mois ou de matière : on garde le classement précédent (atténué).
    placeholderData: keepPreviousData,
  })
  const rankingTeachers = rankingTeachersQuery.data?.data ?? teachers
  const teachersById = useMemo(() => new Map(rankingTeachers.map((teacher) => [teacher.id, teacher])), [rankingTeachers])
  const subjectOptions = useMemo(() => {
    const values = new Set<string>()
    for (const teacher of rankingTeachers) {
      for (const item of teacher.subjects) {
        const clean = item.trim()
        if (clean) values.add(clean)
      }
    }
    return Array.from(values).sort((a, b) => a.localeCompare(b, "fr"))
  }, [rankingTeachers])
  const rows = useMemo<RankingTeacherRow[]>(() => {
    const withSubjects = (complianceQuery.data ?? []).map((row) => ({ ...row, subjects: teachersById.get(row.teacherId)?.subjects ?? [] }))
    // Les professeurs non classés (ni matière, ni classe, ni cours) restent visibles, en fin de liste.
    return [...withSubjects.filter((row) => row.isRankable !== false), ...withSubjects.filter((row) => row.isRankable === false)]
      .map((row, index) => ({ ...row, rank: index + 1 }))
  }, [complianceQuery.data, teachersById])
  const rankedRows = rows.filter((row) => row.isRankable !== false)

  const top = rankedRows[0]
  const averageRate =
    rankedRows.length === 0
      ? 0
      : rankedRows.reduce((sum, row) => sum + row.complianceRate, 0) / rankedRows.length
  const pageRows = rows.slice((page - 1) * RANKING_PAGE_SIZE, page * RANKING_PAGE_SIZE)
  const changeMonth = (next: string) => { setMonth(next); setPage(1) }

  const schoolYear = useSchoolYearMonths()
  const toMonth = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
  const today = toMonth(new Date())
  const canGoPrev = !schoolYear.bounds || month > schoolYear.bounds.minMonth
  const [y, mo] = month.split("-").map(Number)
  const canGoNext = toMonth(new Date(Date.UTC((new Date(Date.UTC(y, (mo ?? 1) - 1, 1))).getUTCFullYear(), (new Date(Date.UTC(y, (mo ?? 1) - 1, 1))).getUTCMonth() + 1, 1))) <= today

  return (
    <div className="space-y-3">
      <div className={cn(CARD, "flex flex-col gap-4 p-3 lg:flex-row lg:items-end lg:justify-between")} data-tour="teachers-ranking-header">
        <div className="max-w-xl space-y-1">
          <h2 className="text-xl font-bold tracking-tight">Classement de conformité</h2>
          <p className="text-sm text-muted-foreground">
            {`Classement mensuel basé sur les taux de présence, salle correcte, pointage des ${studentLabels.pluralLower} et les scans de fin de cours.`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
          <div className="space-y-1.5 sm:w-60">
            <Label id="ranking-month-label" className="text-sm font-semibold">Mois</Label>
            <div className="flex min-h-10 items-center justify-between gap-1 rounded-md border bg-background px-1" role="group" aria-labelledby="ranking-month-label">
              <Button type="button" variant="ghost" size="icon" className="h-10 w-10" aria-label="Mois précédent" disabled={!canGoPrev} onClick={() => changeMonth(getPreviousMonth(month))}>
                <ChevronLeftIcon className="h-4 w-4" />
              </Button>
              <span className="min-w-[6rem] whitespace-nowrap px-2 text-sm first-letter:uppercase" aria-live="polite">{formatMonthLabel(month)}</span>
              <Button type="button" variant="ghost" size="icon" className="h-10 w-10" aria-label="Mois suivant" disabled={!canGoNext} onClick={() => changeMonth(getNextMonth(month))}>
                <ChevronRightIcon className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ranking-subject" className="text-sm font-semibold">Matière</Label>
            <Select value={subject} onValueChange={(value) => { setSubject(value); setPage(1) }}>
              <SelectTrigger id="ranking-subject" className="min-h-10 sm:w-56">
                <SelectValue placeholder="Matière" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les matières</SelectItem>
                {subjectOptions.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className={cn("space-y-3", busyZoneClass(complianceQuery.isPlaceholderData))} aria-busy={complianceQuery.isPlaceholderData}>
      <div className="grid gap-4 sm:grid-cols-3">
        <KeyFigure variant="boxed" size="xl" label="Professeurs classés" value={complianceQuery.isPending ? "…" : rankedRows.length} />
        <KeyFigure variant="boxed" size="xl" label="Meilleur taux" tone={top ? "success" : "default"}
          value={complianceQuery.isPending ? "…" : top ? `${Math.round(top.complianceRate)} %` : "-"}
          hint={top ? top.teacherName : undefined} />
        <KeyFigure variant="boxed" size="xl" label="Moyenne" value={complianceQuery.isPending ? "…" : top ? `${Math.round(averageRate)} %` : "-"} />
      </div>

      {complianceQuery.isError && complianceQuery.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {apiErrorStatus(complianceQuery.error) === 404
              ? "Aucune donnée de classement disponible pour ce mois. Les professeurs doivent d'abord pointer pour apparaître ici."
              : "Impossible de charger le classement des professeurs. Vérifiez votre connexion."}
          </AlertDescription>
        </Alert>
      ) : null}

      {complianceQuery.isLoading ? (
        <div className={cn(CARD, "space-y-2 p-5")}>
          {Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
        </div>
      ) : complianceQuery.isError ? null : rows.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            icon={<AppIcon icon={TeachersIcon} size="md" className="text-muted-foreground" />}
            title="Aucun classement"
            message="Aucun scan de fin ne correspond aux filtres sélectionnés."
          />
        </div>
      ) : (
        <div className={cn(CARD, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Rang</TableHead>
                  <TableHead>Professeur</TableHead>
                  <TableHead title="20 % du taux">Présence</TableHead>
                  <TableHead title="30 % du taux">Scan fin de cours</TableHead>
                  <TableHead title="25 % du taux">Salle correcte</TableHead>
                  <TableHead title="25 % du taux">{`Pointage ${studentLabels.pluralLower}`}</TableHead>
                  <TableHead className="pr-5">Taux de conformité</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((teacher) => {
                  const ranked = teacher.isRankable !== false
                  const profilePath = `/teachers/${teacher.teacherId}`
                  const name = withMatricule(teacher.teacherName, teacher.teacherMatricule)
                  return (
                    <TableRow key={teacher.teacherId} data-testid={`ranking-row-${teacher.teacherId}`}
                      className={canOpenProfile ? "cursor-pointer" : undefined}
                      onClick={canOpenProfile ? () => navigate(profilePath) : undefined}>
                      <TableCell className="pl-5">
                        {ranked
                          ? <span className={cn("flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold tabular-nums", teacher.rank === 1 ? "bg-warning-soft text-warning-strong" : "bg-muted")}>{teacher.rank}</span>
                          : <span className="flex h-10 w-10 items-center justify-center"><NotRanked label="Rang" /></span>}
                      </TableCell>
                      <TableCell className="min-w-[12rem]">
                        {canOpenProfile
                          ? <Link to={profilePath} onClick={(event) => event.stopPropagation()} className="inline-flex min-h-10 items-center font-semibold text-primary underline-offset-4 hover:underline">{name}</Link>
                          : <p className="font-semibold">{name}</p>}
                        <p className="text-sm text-muted-foreground">{!ranked ? "-" : teacher.subjects.length > 0 ? teacher.subjects.join(", ") : "Matière non renseignée"}</p>
                        {!ranked ? <p className="text-xs text-muted-foreground">Non classé : aucune matière ni classe assignée</p>
                          : !teacher.hasScheduledLessons ? <p className="text-xs text-muted-foreground">Aucun cours programmé ce mois</p> : null}
                      </TableCell>
                      <TableCell><RateCell label="Présence" rate={teacher.attendanceRate} scheduled={teacher.hasScheduledLessons} ranked={ranked} /></TableCell>
                      <TableCell><RateCell label="Scan fin de cours" rate={teacher.scanEndRate} scheduled={teacher.hasScheduledLessons} ranked={ranked} /></TableCell>
                      <TableCell><RateCell label="Salle correcte" rate={teacher.roomCorrectRate} scheduled={teacher.hasScheduledLessons} ranked={ranked} /></TableCell>
                      <TableCell><RateCell label={`Pointage ${studentLabels.pluralLower}`} rate={teacher.rollcallRate} scheduled={teacher.hasScheduledLessons} ranked={ranked} /></TableCell>
                      <TableCell className="pr-5">
                        {ranked ? (
                          <div className="flex min-w-[10rem] items-center gap-3">
                            <span className="w-14 shrink-0 whitespace-nowrap text-lg font-bold tabular-nums">{Math.round(teacher.complianceRate)} %</span>
                            <Progress value={Math.max(0, Math.min(100, teacher.complianceRate))} className="h-2" aria-label={`Taux de conformité de ${teacher.teacherName}`} />
                          </div>
                        ) : <NotRanked label="Taux de conformité" />}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-col gap-3 border-t p-5 lg:flex-row lg:items-center lg:justify-between">
            <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground" aria-label="Légende des taux">
              <li className="flex items-center gap-2"><span aria-hidden="true" className={cn("h-2 w-2 rounded-full", RATE_DOT.success)} />100 %</li>
              <li className="flex items-center gap-2"><span aria-hidden="true" className={cn("h-2 w-2 rounded-full", RATE_DOT.warning)} />50 à 99 %</li>
              <li className="flex items-center gap-2"><span aria-hidden="true" className={cn("h-2 w-2 rounded-full", RATE_DOT.danger)} />Moins de 50 %</li>
            </ul>
            {rows.length > RANKING_PAGE_SIZE
              ? <ListPagination page={page} pageSize={RANKING_PAGE_SIZE} total={rows.length} noun="professeurs" onPageChange={setPage} />
              : <p className="text-sm text-muted-foreground tabular-nums">{`1 - ${rows.length} sur ${rows.length} professeur${rows.length > 1 ? "s" : ""}`}</p>}
          </div>
        </div>
      )}
      </div>
    </div>
  )
}

export default function TeachersPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const { hasPermission } = usePermissions()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const schoolPlan = useSchoolPlan()
  const canToggleBlocked = hasPermission("teachers.block")
  const canCreateTeacher = hasPermission("teachers.create")
  const canViewTeacherAnalysis =
    hasPermission("teachers.attendance.view") || hasPermission("attendance.view")
  const canViewTeacherRanking =
    hasPermission("teachers.ranking.view") || hasPermission("attendance.view")
  const canResetTeacherPassword = hasPermission("teachers.password.reset")

  const [typeFilter, setTypeFilter] = useState<"all" | "vacataire" | "permanent">("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
  const [subjectFilter, setSubjectFilter] = useState("")
  const [search, setSearch] = useState("")

  const [teacherForStatusChange, setTeacherForStatusChange] = useState<TeacherListItem | null>(null)
  const [blockReasonInput, setBlockReasonInput] = useState("")
  const [teacherForExport, setTeacherForExport] = useState<TeacherListItem | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [sendCredentialsConfirmOpen, setSendCredentialsConfirmOpen] = useState(false)
  const [exportPeriod, setExportPeriod] = useState(getDefaultExportPeriod)
  const [exportDateMessage, setExportDateMessage] = useState<string | null>(null)
  const exportRangeError = dateRangeIssue(exportPeriod.dateFrom, exportPeriod.dateTo)
  const changeExportDate = (side: "from" | "to", value: string) => {
    const next = updateDateRange(exportPeriod.dateFrom, exportPeriod.dateTo, side, value)
    setExportPeriod({ dateFrom: next.from, dateTo: next.to })
    setExportDateMessage(next.message)
  }
  const rawTab = searchParams.get("tab")
  const activeTab =
    rawTab === "analyse" && canViewTeacherAnalysis
      ? rawTab
      : rawTab === "classement" && canViewTeacherRanking
        ? rawTab
        : "liste"
  const isExportPeriodValid =
    exportPeriod.dateFrom.length > 0 &&
    exportPeriod.dateTo.length > 0 &&
    !exportRangeError

  const last30Days = useMemo(() => getLast30DaysPeriod(), [])

  // La requête des professeurs est construite avec les filtres de type, statut et matière, ce qui permet d'affiner 
  // la liste des professeurs affichés dans le tableau en fonction des critères sélectionnés par l'utilisateur.
  const teachersQuery = useQuery({
    queryKey: ["teachers", typeFilter, statusFilter, subjectFilter],
    queryFn: () =>
      getTeachers({
        page: 1,
        limit: 100,
        type: typeFilter,
        is_active: statusFilter === "all" ? "all" : statusFilter === "active",
        subject: subjectFilter.trim() || undefined,
        sortByName: true,
      }),
    // Changement de filtre : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData,
  })

  const teachers = teachersQuery.data?.data ?? []

  // Liste complète (sans filtre) : indicateurs d'en-tête et options de matière, stables quels que soient les filtres.
  const allTeachersQuery = useQuery({
    queryKey: ["teachers", "ranking", "subject-options"],
    queryFn: () => getTeachers({ page: 1, limit: 200 }),
    staleTime: 60_000,
  })
  const allTeachers = allTeachersQuery.data?.data ?? []
  const subjectOptions = useMemo(() => {
    const set = new Set<string>()
    for (const teacher of allTeachers) {
      for (const subject of teacher.subjects) {
        const clean = subject.trim()
        if (clean.length > 0) set.add(clean)
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"))
  }, [allTeachers])

  // On récupère les statistiques de présence pour tous les professeurs dans la période sélectionnée 
  // pour pouvoir afficher les taux de présence et autres indicateurs dans le tableau, en évitant les problèmes de données 
  // manquantes ou de cache incohérent qui pourraient survenir si on faisait une requête par professeur.
  const bulkStatsQuery = useQuery({
    queryKey: ["teacher-stats-bulk", last30Days.dateFrom, last30Days.dateTo],
    queryFn: () => fetchTeacherAttendanceStats({ from: last30Days.dateFrom, to: last30Days.dateTo }),
    staleTime: 1000 * 60 * 2,
  })

  // On construit une map des statistiques de présence par ID de professeur à partir des données de la requête en vrac, ce qui permet d'enrichir les données des 
  // professeurs dans le tableau avec les taux de présence et autres indicateurs, tout en gérant les cas où certaines données pourraient être manquantes (en utilisant des valeurs par défaut) et en évitant les problèmes de cache incohérent.
  const statsMap = useMemo<TeacherStatsMap>(() => { 
    const acc: TeacherStatsMap = {}
    for (const row of bulkStatsQuery.data ?? []) {
      acc[row.teacher_id] = {
        attendanceRate: row.attendance_rate ?? 0,
        hoursWorked: row.hours_done ?? 0,
        amountDue: 0,
      }
    }
    return acc
  }, [bulkStatsQuery.data])

  const sendCredentialsMutation = useMutation({
    mutationFn: () => sendCredentialsToTeachers(),
    onSuccess: async (data) => {
      setSendCredentialsConfirmOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      const lines = [
        `${data.sentCount} email(s) envoyé(s).`,
        data.skippedNoEmailCount > 0
          ? `${data.skippedNoEmailCount} prof(s) sans email ignoré(s) : ${data.skippedNoEmail.slice(0, 5).map((entry) => entry.name).join(", ")}${data.skippedNoEmail.length > 5 ? "…" : ""}. Ouvrez leur fiche, onglet Infos, « Réinitialiser le mot de passe » : il s'affichera à l'écran.`
          : "",
        data.failedCount > 0 ? `${data.failedCount} échec(s) d'envoi.` : "",
      ].filter(Boolean)
      toast({
        title: "Envoi des identifiants",
        description: lines.join(" "),
        variant: data.failedCount > 0 ? "destructive" : "default",
      })
    },
    onError: () => {
      setSendCredentialsConfirmOpen(false)
      toast({
        title: "Erreur",
        description: "Impossible d'envoyer les identifiants.",
        variant: "destructive",
      })
    },
  })

  const createMutation = useMutation({
    mutationFn: createTeacher,
    onSuccess: async () => {
      setCreateOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      // Compteur du quota du plan (GET /school/info).
      await queryClient.invalidateQueries({ queryKey: ["school", "info"] })
      toast({ title: "Professeur ajouté", duration: 3000 })
    },
    onError: (error) => {
      toast({
        title: "Erreur",
        description: getApiErrorMessage(error, "Impossible d'ajouter le professeur."),
        variant: "destructive",
      })
    },
  })

  const closeStatusDialog = () => {
    setTeacherForStatusChange(null)
    setBlockReasonInput("")
  }

  // Mutation de blocage - cible teachers.is_blocked via blockTeacher/unblockTeacher
  // toggleBlockMutation gère à la fois le blocage et le déblocage des professeurs en fonction de leur statut actuel, ce qui simplifie la logique de gestion du statut 
  // et évite la nécessité de créer deux mutations distinctes pour ces actions.
  const toggleBlockMutation = useMutation({
    mutationFn: ({ teacher, reason }: { teacher: TeacherListItem; reason: string }) =>
      teacher.isBlocked ? unblockTeacher(teacher.id) : blockTeacher(teacher.id, reason),
    onSuccess: async (_, variables) => {
      closeStatusDialog()
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      toast({
        title: variables.teacher.isBlocked ? "Professeur débloqué" : "Professeur bloqué",
      })
    },
    onError: (error) => {
      toast({
        title: "Erreur",
        description: getApiErrorMessage(error, "Impossible de modifier le statut."),
        variant: "destructive",
      })
    },
  })

  const hoursExport = usePdfExportJob({
    fallbackFileName: "bilan-heures.pdf",
    startedMessage: "Le bilan des heures (PDF) est en cours de génération.",
    successMessage: "Bilan des heures téléchargé",
    errorMessage: "Impossible d'exporter les heures du professeur.",
  })

  const tableData = useMemo<TeacherTableRow[]>(
    () =>
      teachers.map((teacher) => ({
        ...teacher,
        name: teacher.fullName,
        attendanceRate: statsMap[teacher.id]?.attendanceRate ?? 0,
      })),
    [statsMap, teachers]
  )

  const normalizedSearch = search.trim().toLocaleLowerCase("fr")
  const visibleRows = normalizedSearch
    ? tableData.filter((teacher) => [teacher.name, teacher.username, teacher.matricule ?? ""].some((value) => value.toLocaleLowerCase("fr").includes(normalizedSearch)))
    : tableData
  const unblockedCount = allTeachers.filter((teacher) => !teacher.isBlocked).length
  const activeCount = schoolPlan.currentTeachers ?? unblockedCount
  const blockedCount = allTeachers.filter((teacher) => teacher.isBlocked).length
  const vacataireCount = allTeachers.filter((teacher) => teacher.type === "vacataire").length
  const permanentCount = allTeachers.filter((teacher) => teacher.type === "permanent").length
  const kpiValue = (value: number) => allTeachersQuery.isPending ? "…" : allTeachersQuery.isError ? "-" : value
  const filtersActive = typeFilter !== "all" || statusFilter !== "all" || subjectFilter !== "" || normalizedSearch !== ""

  const columns = useMemo<ColumnDef<TeacherTableRow>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => <SortableHeader column={column} label="Nom" />,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="h-10 w-10 flex-shrink-0">
              <AvatarImage src={row.original.profilePhotoUrl ?? undefined} alt="" />
              <AvatarFallback className="bg-brand-tint text-sm font-semibold text-brand-strong">{getInitials(row.original.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-semibold">{row.original.name}</p>
              <p className="truncate text-sm text-muted-foreground">
                @{row.original.username}{row.original.matricule ? ` · ${row.original.matricule}` : ""}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "subjects",
        header: "Matière",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1.5">
            {row.original.subjects.slice(0, 2).map((subject) => (
              <span key={subject} className="inline-flex items-center whitespace-nowrap rounded-full border bg-muted px-3 py-1 text-sm font-medium">
                {subject}
              </span>
            ))}
            {row.original.subjects.length > 2 ? (
              <span className="inline-flex items-center rounded-full border px-2.5 py-1 text-sm text-muted-foreground">+{row.original.subjects.length - 2}</span>
            ) : null}
            {row.original.subjects.length === 0 ? <span className="text-sm text-muted-foreground">Non renseignée</span> : null}
          </div>
        ),
        enableSorting: false,
      },
      {
        accessorKey: "type",
        header: ({ column }) => <SortableHeader column={column} label="Type" />,
        cell: ({ row }) => <StatusPill tone={row.original.type === "vacataire" ? "info" : "neutral"}>{row.original.type}</StatusPill>,
      },
      {
        accessorKey: "isBlocked",
        header: ({ column }) => <SortableHeader column={column} label="Statut" />,
        cell: ({ row }) => <StatusPill tone={row.original.isBlocked ? "danger" : "success"}>{row.original.isBlocked ? "Bloqué" : "Actif"}</StatusPill>,
      },
      {
        id: "actions",
        cell: ({ row }) => (
          <TeacherRowActions
            teacher={row.original}
            onViewProfile={() => navigate(`/teachers/${row.original.id}`)}
            onToggleBlocked={() => {
              setTeacherForStatusChange(row.original)
              setBlockReasonInput("")
            }}
            onExportPdf={() => {
              setTeacherForExport(row.original)
              setExportPeriod(getDefaultExportPeriod())
            }}
            canToggleBlocked={canToggleBlocked}
          />
        ),
      },
    ],
    [canToggleBlocked, navigate]
  )

  const tour = useTourGuide("teachers", Boolean(user && (user.role === "director" || isStaffRole(user.role))))

  if (!user) return null

  if (user.role !== "director" && !isStaffRole(user.role)) {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive">
          <AlertDescription>
            Cette page est réservée à la direction et au staff.
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <>
    <TourGuide
      steps={teachersTourSteps}
      run={tour.run}
      stepIndex={tour.stepIndex}
      onStepChange={tour.setStepIndex}
      onFinish={tour.markDone}
    />
    <PageLayout
      title="Professeurs"
      subtitle="Gestion des professeurs, blocage et export"
      actions={
        <div className="flex flex-wrap items-center gap-2" data-tour="teachers-actions">
          {canCreateTeacher ? (
            <OfflineGuard>
              <Button type="button" className="min-h-10" onClick={() => setCreateOpen(true)}>
                <AddIcon className="mr-2 h-4 w-4" />
                Ajouter un prof
              </Button>
            </OfflineGuard>
          ) : null}
          {canResetTeacherPassword ? (
            <OfflineGuard>
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                disabled={sendCredentialsMutation.isPending}
                onClick={() => setSendCredentialsConfirmOpen(true)}
                title="Envoie un email avec un mot de passe temporaire aux profs qui n'ont jamais reçu leurs identifiants."
              >
                {sendCredentialsMutation.isPending ? "Envoi..." : "Envoyer les identifiants"}
              </Button>
            </OfflineGuard>
          ) : null}
          <ExportListDialog
            iconOnly
            noun="professeurs"
            filtersActive={typeFilter !== "all" || statusFilter !== "all" || subjectFilter.trim() !== ""}
            yearHint="Tous les professeurs sont exportés ; seules les classes affichées dépendent de l’année choisie."
            onExport={({ schoolYearId, schoolYearLabel, filtered }) => exportTeachersExcel({
              schoolYearId,
              schoolYearLabel,
              filters: filtered ? {
                type: typeFilter === "all" ? undefined : typeFilter,
                isActive: statusFilter === "all" ? undefined : statusFilter === "active",
                subject: subjectFilter.trim() || undefined,
              } : undefined,
            })}
          />
        </div>
      }
    >
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const next = new URLSearchParams(searchParams)
          next.set("tab", value)
          setSearchParams(next, { replace: true })
        }}
        className="space-y-3"
      >
        <HomeroomTeacherReminder />
        <TabsList data-tour="teachers-tablist"
          className={cn(
            "grid h-auto w-full rounded-xl border border-border bg-muted/50 p-1 sm:w-full",
            canViewTeacherAnalysis && canViewTeacherRanking
              ? "grid-cols-3 md:w-[620px]"
              : canViewTeacherAnalysis || canViewTeacherRanking
                ? "grid-cols-2 md:w-[420px]"
                : "grid-cols-1 md:w-[220px]"
          )}
        >
          <TabsTrigger value="liste" className="min-h-12 rounded-lg text-sm font-medium">Liste</TabsTrigger>
          {canViewTeacherAnalysis ? (
            <TabsTrigger value="analyse" className="min-h-12 rounded-lg text-sm font-medium">Analyse présence</TabsTrigger>
          ) : null}
          {canViewTeacherRanking ? (
            <TabsTrigger value="classement" className="min-h-12 rounded-lg text-sm font-medium">Classement</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="liste" className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]" data-tour="teachers-overview">
            <KeyFigure
              variant="boxed"
              size="xl"
              label="Professeurs actifs"
              value={allTeachersQuery.isPending ? "…" : <>{activeCount}{schoolPlan.maxTeachers !== null ? <span className="text-lg font-medium text-muted-foreground">/{schoolPlan.maxTeachers}</span> : null}</>}
              aside={schoolPlan.maxTeachers !== null ? (
                <div className="space-y-1.5">
                  <Progress value={Math.min(100, (activeCount / Math.max(1, schoolPlan.maxTeachers)) * 100)} className="h-2" aria-label="Places de professeurs utilisées" />
                  <p className="text-right text-sm text-muted-foreground">{`${Math.max(0, schoolPlan.maxTeachers - activeCount)} places disponibles`}</p>
                </div>
              ) : null}
            />
            <KeyFigure variant="boxed" size="xl" label="Permanents" value={kpiValue(permanentCount)} />
            <KeyFigure variant="boxed" size="xl" label="Vacataires" value={kpiValue(vacataireCount)} />
            <KeyFigure variant="boxed" size="xl" label="Bloqués" tone={blockedCount > 0 ? "danger" : "default"} value={kpiValue(blockedCount)} />
          </div>

          <div
            className={cn(CARD, "p-4")}
            data-testid="teachers-filters"
            data-tour="teachers-filters"
          >
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]">
              <div className="relative md:col-span-2 xl:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Rechercher un professeur"
                  aria-label="Rechercher un professeur"
                  className="min-h-10 pl-9"
                  data-testid="datatable-search-input"
                />
              </div>
              <Select
                value={typeFilter}
                onValueChange={(value: "all" | "vacataire" | "permanent") => setTypeFilter(value)}
              >
                <SelectTrigger className="min-h-10" aria-label="Type de professeur">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les types</SelectItem>
                  <SelectItem value="vacataire">Vacataires</SelectItem>
                  <SelectItem value="permanent">Permanents</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={subjectFilter || "all"}
                onValueChange={(value) => setSubjectFilter(value === "all" ? "" : value)}
              >
                <SelectTrigger className="min-h-10" aria-label="Matière" data-testid="teachers-subject-filter-input">
                  <SelectValue placeholder="Filtrer par matière" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les matières</SelectItem>
                  {subjectOptions.map((subject) => (
                    <SelectItem key={subject} value={subject}>
                      {subject}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(value: "all" | "active" | "inactive") => setStatusFilter(value)}
              >
                <SelectTrigger className="min-h-10" aria-label="Statut">
                  <SelectValue placeholder="Statut" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  <SelectItem value="active">Actifs</SelectItem>
                  <SelectItem value="inactive">Bloqués</SelectItem>
                </SelectContent>
              </Select>
              <ResetFiltersButton active={filtersActive} onReset={() => { setTypeFilter("all"); setStatusFilter("all"); setSubjectFilter(""); setSearch("") }} />
            </div>
          </div>

          {teachersQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>Impossible de charger la liste des professeurs.</AlertDescription>
            </Alert>
          ) : null}

          {!teachersQuery.isError ? (
            <div data-testid="teachers-list-table" data-tour="teachers-table" >
              <DataTable
                paginationNoun="professeurs"
                columns={columns}
                data={visibleRows}
                isLoading={teachersQuery.isLoading}
                busy={teachersQuery.isPlaceholderData}
                pageSize={20}
                onRowClick={(teacher) => navigate(`/teachers/${teacher.id}`)}
                emptyState={
                  <EmptyState
                    icon={<AppIcon icon={TeachersIcon} size="md" className="text-muted-foreground" />}
                    title="Aucun professeur"
                    message="Ajoutez un professeur ou ajustez les filtres. Une fois ajouté, affectez-le à ses classes puis envoyez ses identifiants."
                    action={canCreateTeacher ? { label: "Ajouter un professeur", onClick: () => setCreateOpen(true), icon: AddIcon } : undefined}
                  />
                }
                mobileCard={(teacher) => (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start gap-3 whitespace-normal rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/30 hover:bg-card hover:shadow-md"
                    onClick={() => navigate(`/teachers/${teacher.id}`)}
                    data-testid="teacher-mobile-card"
                  >
                    <Avatar className="h-10 w-10 flex-shrink-0">
                      <AvatarImage src={teacher.profilePhotoUrl ?? undefined} alt="" />
                      <AvatarFallback className="bg-brand-tint text-sm font-semibold text-brand-strong">{getInitials(teacher.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{teacher.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {teacher.subjects.join(", ")}
                      </p>
                      {teacher.matricule ? (
                        <p className="truncate text-xs text-muted-foreground">Matricule : {teacher.matricule}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusPill tone={teacher.isBlocked ? "danger" : "success"}>{teacher.isBlocked ? "Bloqué" : "Actif"}</StatusPill>
                      <span className="text-xs text-muted-foreground">{teacher.attendanceRate}%</span>
                    </div>
                    <ChevronRightIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                  </Button>
                )}
              />
            </div>
          ) : null}
        </TabsContent>

        {canViewTeacherAnalysis ? (
          <TabsContent value="analyse">
            <TeacherAnalysisPanel />
          </TabsContent>
        ) : null}

        {canViewTeacherRanking ? (
          <TabsContent value="classement">
            <TeacherRankingPanel teachers={teachers} />
          </TabsContent>
        ) : null}
      </Tabs>

      {/* ── Modal : créer un professeur ── */}
      {canCreateTeacher ? (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Ajouter un professeur</DialogTitle>
              <DialogDescription>
                Renseignez les informations du nouveau professeur.
              </DialogDescription>
            </DialogHeader>
            <TeacherForm
              isPending={createMutation.isPending}
              submitLabel="Créer le professeur"
              onSubmit={async (payload) => {
                await createMutation.mutateAsync(payload)
              }}
            />
          </DialogContent>
        </Dialog>
      ) : null}

      {/* ── Modal : bloquer / débloquer ── */}
      {canToggleBlocked ? (
        <Dialog
          open={Boolean(teacherForStatusChange)}
          onOpenChange={(open) => { if (!open) closeStatusDialog() }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {teacherForStatusChange?.isBlocked
                  ? "Débloquer le professeur"
                  : "Bloquer le professeur"}
              </DialogTitle>
              <DialogDescription>
                {teacherForStatusChange?.isBlocked
                  ? "Le professeur retrouvera l'accès à ses actions habituelles."
                  : "Saisissez le motif du blocage pour continuer."}
              </DialogDescription>
            </DialogHeader>

            {/* Motif uniquement pour le blocage */}
            {!teacherForStatusChange?.isBlocked ? (
              <div className="space-y-2">
                <Label htmlFor="teacher-block-reason">Raison du blocage</Label>
                <Input
                  id="teacher-block-reason"
                  value={blockReasonInput}
                  onChange={(event) => setBlockReasonInput(event.target.value)}
                  placeholder="Ex: Dossier RH incomplet"
                  data-testid="teachers-list-block-reason-input"
                />
              </div>
            ) : null}

            <DialogFooter>
              <Button variant="outline" onClick={closeStatusDialog}>
                Annuler
              </Button>
              <Button
                variant={teacherForStatusChange?.isBlocked ? "secondary" : "destructive"}
                disabled={
                  toggleBlockMutation.isPending ||
                  (!teacherForStatusChange?.isBlocked && blockReasonInput.trim().length === 0)
                }
                onClick={() => {
                  if (!teacherForStatusChange) return
                  void toggleBlockMutation.mutateAsync({
                    teacher: teacherForStatusChange,
                    reason: blockReasonInput.trim(),
                  })
                }}
              >
                {toggleBlockMutation.isPending
                  ? "Traitement..."
                  : teacherForStatusChange?.isBlocked
                    ? "Débloquer"
                    : "Bloquer"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* ── Modal : export heures ── */}
      <Dialog
        open={Boolean(teacherForExport)}
        onOpenChange={(open) => !open && setTeacherForExport(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exporter PDF</DialogTitle>
            <DialogDescription>
              Sélectionnez la période d'export pour {teacherForExport?.fullName}.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="teacher-export-from">Date de début</Label>
              <Input
                id="teacher-export-from"
                type="date"
                value={exportPeriod.dateFrom}
                max={exportPeriod.dateTo}
                aria-invalid={Boolean(exportRangeError)}
                onChange={(event) => changeExportDate("from", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="teacher-export-to">Date de fin</Label>
              <Input
                id="teacher-export-to"
                type="date"
                value={exportPeriod.dateTo}
                min={exportPeriod.dateFrom}
                aria-invalid={Boolean(exportRangeError)}
                onChange={(event) => changeExportDate("to", event.target.value)}
              />
            </div>
          </div>

          {exportDateMessage ? <p role="alert" className="text-sm text-destructive">{exportDateMessage}</p> : null}
          {!isExportPeriodValid ? (
            <Alert variant="destructive">
              <AlertDescription>La date de début doit être antérieure ou égale à la date de fin.</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setTeacherForExport(null)}>
              Annuler
            </Button>
            <Button
              disabled={hoursExport.isRunning || !isExportPeriodValid}
              onClick={() => {
                if (!teacherForExport) return
                const teacherId = teacherForExport.id
                setTeacherForExport(null)
                void hoursExport.launch(() =>
                  exportTeacherHours({
                    teacherId,
                    dateFrom: exportPeriod.dateFrom,
                    dateTo: exportPeriod.dateTo,
                  })
                )
              }}
            >
              {hoursExport.isRunning ? "Génération du PDF..." : "Exporter"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canResetTeacherPassword ? (
        <ConfirmActionDialog
          open={sendCredentialsConfirmOpen}
          onOpenChange={(open) => {
            if (!sendCredentialsMutation.isPending) setSendCredentialsConfirmOpen(open)
          }}
          title="Envoyer les identifiants aux professeurs"
          description="Cette action concerne tous les professeurs qui n'ont pas encore reçu leurs identifiants."
          consequences={[
            "Un nouveau mot de passe temporaire est généré pour chaque professeur ciblé.",
            "Un email leur est envoyé avec leurs identifiants.",
            "Les professeurs sans email renseigné sont ignorés (un récapitulatif est affiché après l'envoi).",
            "L'éventuel mot de passe précédent de ces comptes est invalidé.",
            "Le professeur devra changer son mot de passe à sa prochaine connexion.",
            "Pour réinitialiser le mot de passe d'un professeur spécifique, rendez-vous sur sa fiche et utilisez l'action correspondante dans l'onglet \"Infos\".",
          ]}
          confirmLabel="Confirmer l'envoi"
          pendingLabel="Envoi..."
          isPending={sendCredentialsMutation.isPending}
          onConfirm={() => sendCredentialsMutation.mutate()}
        />
      ) : null}
    </PageLayout>
    </>
  )
}
