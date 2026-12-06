import { useMemo, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getTeacherMonthlyAttendance } from "@/modules/teachers/teachers.api"
import { EmptyState, QueryErrorState, StatusPill } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { businessToday } from "@/shared/lib/academic-calendar"
import { cn } from "@/lib/utils"
import { formatMonthLabel, getCurrentMonth } from "@/shared/utils/month"
import { formatDecimalHours } from "@/shared/utils/time"

import {
  ATTENDANCE_STATUS_META,
  computeHoursBreakdown,
  formatClock,
  formatShortDate,
  formatTimeRange,
  PAGE_SIZE,
  sortAttendanceRows,
} from "./teacher-detail.helpers"
import { apiErrorStatus } from "@/shared/api/api-error"

const getMonthOptions = (count = 18): Array<{ value: string; label: string }> => {
  const now = new Date()
  return Array.from({ length: count }).map((_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1)
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
    return { value, label: formatMonthLabel(value) }
  })
}

const FILTER_ORDER = ["absent", "not_marked", "present", "late", "excused"] as const
/** Toujours proposés ; « Retard » et « Excusé » seulement s'ils existent dans le mois. */
const ALWAYS_SHOWN = new Set<string>(["absent", "not_marked", "present"])

const NONE = "—"
const ALL_DATES = "all"

export function TeacherAttendanceTab({ teacherId, teacherType, canViewAttendance }: { teacherId: string; teacherType: "vacataire" | "permanent"; canViewAttendance: boolean }) {
  const [month, setMonth] = useState(getCurrentMonth())
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [dateFilter, setDateFilter] = useState<string>(ALL_DATES)
  const [page, setPage] = useState(1)
  const monthOptions = useMemo(() => getMonthOptions(), [])
  const studentLabels = useStudentLabels()

  const query = useQuery({
    queryKey: ["teacher", teacherId, "monthly-attendance", month],
    queryFn: () => getTeacherMonthlyAttendance(teacherId, month),
    enabled: canViewAttendance,
    // Changement de mois : on garde le mois précédent (atténué) au lieu de repasser par un squelette.
    placeholderData: keepPreviousData,
  })

  if (!canViewAttendance) {
    return (
      <Alert>
        <AlertDescription>Vous n'avez pas la permission de consulter les présences de ce professeur.</AlertDescription>
      </Alert>
    )
  }

  const monthSelector = (
    <div className="flex flex-wrap items-center gap-3" data-tour="teacher-detail-month">
      <span id="teacher-month-label" className="text-sm font-semibold">Mois analysé</span>
      <Select
        value={month}
        onValueChange={(value) => {
          setMonth(value || getCurrentMonth())
          setPage(1)
          setStatusFilter("all")
          setDateFilter(ALL_DATES)
        }}
      >
        <SelectTrigger className="min-h-10 w-56" aria-labelledby="teacher-month-label">
          <SelectValue placeholder="Choisir un mois" />
        </SelectTrigger>
        <SelectContent>
          {monthOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  if (query.isLoading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        {monthSelector}
        <p className="text-sm text-muted-foreground">Chargement…</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-24 w-full" />)}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (query.isError || !query.data) {
    const notFound = apiErrorStatus(query.error) === 404
    return (
      <div className="space-y-4">
        {monthSelector}
        <QueryErrorState
          message={notFound ? "Aucune donnée de présence disponible pour ce mois." : "Impossible de charger les présences du mois."}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      </div>
    )
  }

  const data = query.data
  const breakdown = computeHoursBreakdown(data.rows, data.summary, new Date())
  const sortedRows = sortAttendanceRows([...data.rows], businessToday())
  // Dates proposées : celles du mois qui ont au moins un créneau (déjà triées du plus récent au plus ancien).
  const dateOptions = Array.from(new Set(sortedRows.map((row) => row.date)))
  const activeDate = dateOptions.includes(dateFilter) ? dateFilter : ALL_DATES
  const dateRows = activeDate === ALL_DATES ? sortedRows : sortedRows.filter((row) => row.date === activeDate)
  const counts = dateRows.reduce<Record<string, number>>((acc, row) => {
    acc[row.attendanceStatus] = (acc[row.attendanceStatus] ?? 0) + 1
    return acc
  }, {})
  const filters = FILTER_ORDER.filter((status) => ALWAYS_SHOWN.has(status) || (counts[status] ?? 0) > 0)
  const filteredRows = statusFilter === "all" ? dateRows : dateRows.filter((row) => row.attendanceStatus === statusFilter)
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const firstIndex = (currentPage - 1) * PAGE_SIZE
  const pagedRows = filteredRows.slice(firstIndex, firstIndex + PAGE_SIZE)

  const summaryCards = [
    { label: "Heures prévues", value: breakdown.planned, className: "" },
    { label: "Heures faites (heures à valider non incluses)", value: breakdown.done, className: "" },
    { label: "Heures d'absence", value: breakdown.absence, className: "text-danger-strong" },
    { label: "Heures restantes", value: breakdown.remaining, className: "text-amber-900" },
  ]

  return (
    <div className="space-y-4">
      {monthSelector}

      <div className={cn("space-y-4", busyZoneClass(query.isPlaceholderData))} aria-busy={query.isPlaceholderData}>
      <Alert data-testid="teacher-hours-contract-note">
        <AlertDescription>
          {teacherType === "permanent"
            ? "Professeur permanent : son salaire est fixe. Ces heures présentent son heure réelle et son assiduité, elles ne modifient pas le montant payé."
            : "Professeur vacataire : il est payé à l'heure. Seules les heures faites et validées entrent dans son salaire."}
        </AlertDescription>
      </Alert>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-tour="teacher-detail-month-summary">
        {summaryCards.map((card) => (
          <Card key={card.label}>
            <CardContent className="space-y-1 p-4">
              <p className="text-sm text-muted-foreground">{card.label}</p>
              <p className={cn("text-3xl font-bold tabular-nums", card.className)}>{formatDecimalHours(card.value)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card data-tour="teacher-detail-presence-table" className="">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 p-4">
          <CardTitle className="text-lg">Détail des présences</CardTitle>

          {sortedRows.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par statut">
              <Select
                value={activeDate}
                onValueChange={(value) => {
                  setDateFilter(value || ALL_DATES)
                  setStatusFilter("all")
                  setPage(1)
                }}
              >
                <SelectTrigger className="min-h-10 w-44" aria-label="Filtrer par date">
                  <SelectValue placeholder="Toutes les dates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_DATES}>Toutes les dates</SelectItem>
                  {dateOptions.map((date) => (
                    <SelectItem key={date} value={date}>{formatShortDate(date)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant={statusFilter === "all" ? "default" : "outline"}
                aria-pressed={statusFilter === "all"}
                className="min-h-10 rounded-2xl"
                onClick={() => { setStatusFilter("all"); setPage(1) }}
              >
                Tous ({dateRows.length})
              </Button>
              {filters.map((status) => (
                <Button
                  key={status}
                  type="button"
                  size="sm"
                  variant={statusFilter === status ? "default" : "outline"}
                  aria-pressed={statusFilter === status}
                  className="min-h-10 rounded-2xl"
                  onClick={() => { setStatusFilter(status); setPage(1) }}
                >
                  {ATTENDANCE_STATUS_META[status].label} ({counts[status] ?? 0})
                </Button>
              ))}
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3 p-4">
          {sortedRows.length === 0 ? (
            <EmptyState title="Aucun créneau sur ce mois" message="Aucun cours n'est prévu ou passé pour ce professeur sur ce mois." />
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <Table className="min-w-[1000px]">
                  <TableHeader>
                    <TableRow>
                      {["Date", "Créneau", "Matière", "Classe", "Statut", "Retard", "Entrée en salle", "Sortie de salle", "Salle", `Pointage ${studentLabels.pluralLower}`].map((title) => (
                        <TableHead key={title} scope="col" className="whitespace-nowrap">{title}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedRows.map((row, index) => {
                      const meta = ATTENDANCE_STATUS_META[row.attendanceStatus] ?? ATTENDANCE_STATUS_META.not_marked
                      const isPresent = row.attendanceStatus === "present" || row.attendanceStatus === "late"
                      return (
                        <TableRow key={`${row.date}-${row.startTime}-${row.className}-${index}`}>
                          <TableCell className="whitespace-nowrap">{formatShortDate(row.date)}</TableCell>
                          <TableCell className="whitespace-nowrap tabular-nums">{formatTimeRange(row.startTime, row.endTime)}</TableCell>
                          <TableCell className="whitespace-nowrap">{row.subject}</TableCell>
                          <TableCell className="whitespace-nowrap">{row.className}</TableCell>
                          <TableCell><StatusPill tone={meta.tone}>{meta.label}</StatusPill></TableCell>
                          <TableCell className="whitespace-nowrap">{row.lateMinutes ? `${row.lateMinutes} min` : NONE}</TableCell>
                          <TableCell className="tabular-nums">{formatClock(row.checkedInAt) ?? NONE}</TableCell>
                          <TableCell className="tabular-nums">{formatClock(row.checkedOutAt) ?? NONE}</TableCell>
                          <TableCell>
                            {isPresent ? (
                              <StatusPill tone={row.roomMismatch ? "danger" : "success"}>{row.roomMismatch ? "Incorrecte" : "Correcte"}</StatusPill>
                            ) : (
                              NONE
                            )}
                          </TableCell>
                          <TableCell>
                            {isPresent && row.rollcallMissing ? (
                              <StatusPill tone="warning">Manquant</StatusPill>
                            ) : isPresent && row.rollcallDone ? (
                              <StatusPill tone="success">Effectué</StatusPill>
                            ) : (
                              <StatusPill tone="neutral">N/A</StatusPill>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  {filteredRows.length === 0 ? "0 créneau" : `${firstIndex + 1} – ${firstIndex + pagedRows.length} sur ${filteredRows.length} créneaux`}
                  {` · « ${NONE} » : aucune donnée de pointage pour ce créneau`}
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="min-h-10" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                    ‹ Précédent
                  </Button>
                  <Button type="button" variant="outline" className="min-h-10" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
                    Suivant ›
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  )
}
