import { useMemo, useState } from "react"
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import {
  SectionCard, StatTile, TabSkeleton, ToneBadge,
} from "@/modules/students/profile/components/profile-shared"
import { formatMonthTitle, formatShortDate, formatSlotRange, monthKey } from "@/modules/students/profile/profile.helpers"
import type { StudentAbsenceRecord } from "@/modules/students/students.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { withMatricule } from "@/shared/utils/person-name"

const ALL = "all"
const PAGE_SIZE = 8

export function AbsenceStatusBadge({ status }: { status: StudentAbsenceRecord["status"] }) {
  return status === "excused" ? <ToneBadge tone="success">Justifié</ToneBadge> : <ToneBadge tone="danger">Absent</ToneBadge>
}

type DayState = "absent" | "excused"

/** Un jour est « absent » dès qu'un de ses créneaux l'est (c'est ce qui reste à traiter). */
export function buildDayStates(rows: readonly StudentAbsenceRecord[]): Map<string, { state: DayState; subjects: string[] }> {
  const days = new Map<string, { state: DayState; subjects: string[] }>()
  for (const row of rows) {
    const current = days.get(row.date)
    const state: DayState = current?.state === "absent" || row.status === "absent" ? "absent" : "excused"
    days.set(row.date, { state, subjects: [...(current?.subjects ?? []), row.subject] })
  }
  return days
}

function MonthCalendar({ month, days }: { month: string; days: Map<string, { state: DayState; subjects: string[] }> }) {
  const [year, monthIndex] = month.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate()
  const firstWeekday = (new Date(Date.UTC(year, monthIndex - 1, 1)).getUTCDay() + 6) % 7
  const cells: Array<number | null> = [...Array.from({ length: firstWeekday }, () => null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)]
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden="true">
        {["L", "M", "M", "J", "V", "S", "D"].map((label, index) => <span key={index}>{label}</span>)}
      </div>
      <ol className="mt-1 grid grid-cols-7 gap-1" aria-label={`Calendrier ${formatMonthTitle(month)}`}>
        {cells.map((day, index) => {
          if (day === null) return <li key={`empty-${index}`} aria-hidden="true" />
          const iso = `${month}-${String(day).padStart(2, "0")}`
          const entry = days.get(iso)
          const weekend = (index % 7) >= 5
          const label = entry
            ? `${day} ${formatMonthTitle(month).split(" ")[0].toLowerCase()} : ${entry.state === "absent" ? "absent" : "absence justifiée"}, ${entry.subjects.join(", ")}`
            : `${day} ${formatMonthTitle(month).split(" ")[0].toLowerCase()}${weekend ? " : week-end" : ""}`
          return (
            <li
              key={iso}
              aria-label={label}
              className={cn(
                "flex h-9 items-center justify-center rounded text-xs font-medium tabular-nums",
                entry?.state === "absent" && "bg-red-100 font-bold text-red-800 dark:bg-red-950 dark:text-red-200",
                entry?.state === "excused" && "bg-blue-100 font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-200",
                !entry && "bg-muted text-muted-foreground",
              )}
            >
              {day}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

type AbsencesTabProps = {
  rows: StudentAbsenceRecord[]
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  canExcuse: boolean
  onExcuse: (attendanceId: string) => void
  /** Bornes de l'année affichée : limitent la navigation du calendrier. */
  range: { from: string; to: string }
  yearLabel?: string | null
}

export function AbsencesTab({ rows, isLoading, isError, onRetry, canExcuse, onExcuse, range, yearLabel }: AbsencesTabProps) {
  const [monthFilter, setMonthFilter] = useState(ALL)
  const [statusFilter, setStatusFilter] = useState(ALL)
  const [page, setPage] = useState(1)
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null)

  const sorted = useMemo(() => [...rows].sort((left, right) => right.date.localeCompare(left.date) || right.startTime.localeCompare(left.startTime)), [rows])
  const unexcused = rows.filter((row) => row.status === "absent").length
  const excused = rows.filter((row) => row.status === "excused").length
  const months = useMemo(() => [...new Set(sorted.map((row) => monthKey(row.date)))], [sorted])

  if (isLoading) return <TabSkeleton rows={4} />
  if (isError) return <QueryErrorState title="Absences indisponibles" message="Impossible de charger l’historique des absences." onRetry={onRetry} />
  if (rows.length === 0) {
    return <EmptyState icon={CalendarCheck} title={`Aucune absence enregistrée${yearLabel ? " cette année" : ""}`} description="Les absences signalées par les professeurs apparaîtront ici." />
  }

  const visible = sorted.filter((row) =>
    (monthFilter === ALL || monthKey(row.date) === monthFilter) && (statusFilter === ALL || row.status === statusFilter))
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const pageRows = visible.slice((Math.min(page, totalPages) - 1) * PAGE_SIZE, Math.min(page, totalPages) * PAGE_SIZE)
  const shownMonth = calendarMonth ?? (monthFilter !== ALL ? monthFilter : months[0])
  const canGoPrevious = shownMonth.localeCompare(monthKey(range.from)) > 0
  const canGoNext = shownMonth.localeCompare(monthKey(range.to)) < 0
  const shiftMonth = (delta: number) => {
    const [year, month] = shownMonth.split("-").map(Number)
    const next = new Date(Date.UTC(year, month - 1 + delta, 1))
    setCalendarMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatTile label="Absences non justifiées" value={unexcused} hint={unexcused > 0 ? "à justifier" : "rien à justifier"} />
        <StatTile label="Absences justifiées" value={excused} hint={yearLabel ? `sur ${yearLabel}` : undefined} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <SectionCard
          title={formatMonthTitle(shownMonth)}
          actions={
            <>
              <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Mois précédent" disabled={!canGoPrevious} onClick={() => shiftMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
              <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Mois suivant" disabled={!canGoNext} onClick={() => shiftMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
            </>
          }
        >
          <MonthCalendar month={shownMonth} days={buildDayStates(sorted)} />
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Légende">
            <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-200" aria-hidden="true" />Absent</li>
            <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-blue-200" aria-hidden="true" />Justifié</li>
            <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-muted" aria-hidden="true" />Aucune absence</li>
          </ul>
        </SectionCard>

        <SectionCard
          title="Historique"
          actions={
            <>
              <div>
                <Label htmlFor="student-absence-month" className="sr-only">Mois</Label>
                <Select value={monthFilter} onValueChange={(value) => { setMonthFilter(value); setCalendarMonth(null); setPage(1) }}>
                  <SelectTrigger id="student-absence-month" className="min-h-11 w-44"><SelectValue placeholder="Tous les mois" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Tous les mois</SelectItem>
                    {months.map((key) => <SelectItem key={key} value={key}>{formatMonthTitle(key)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="student-absence-status" className="sr-only">Statut</Label>
                <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setPage(1) }}>
                  <SelectTrigger id="student-absence-status" className="min-h-11 w-40"><SelectValue placeholder="Tous statuts" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Tous statuts</SelectItem>
                    <SelectItem value="absent">Absent</SelectItem>
                    <SelectItem value="excused">Justifié</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          }
        >
          {visible.length === 0 ? (
            <EmptyState title="Aucune absence pour ces filtres" classNameRendu="py-8" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead><TableHead>Créneau</TableHead><TableHead>Professeur</TableHead><TableHead>Statut</TableHead><TableHead>Motif</TableHead>
                      {canExcuse ? <TableHead><span className="sr-only">Action</span></TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap font-medium">{formatShortDate(row.date)}</TableCell>
                        <TableCell>{row.subject}{formatSlotRange(row.startTime, row.endTime) ? ` · ${formatSlotRange(row.startTime, row.endTime)}` : ""}</TableCell>
                        <TableCell className="text-muted-foreground">{withMatricule(row.teacherName, row.teacherMatricule)}</TableCell>
                        <TableCell><AbsenceStatusBadge status={row.status} /></TableCell>
                        <TableCell>{row.excuseReason || "—"}</TableCell>
                        {canExcuse ? (
                          <TableCell>
                            {row.status === "absent" ? <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => onExcuse(row.id)}>Justifier</Button> : null}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{visible.length} absence{visible.length > 1 ? "s" : ""} · page {Math.min(page, totalPages)} / {totalPages}</p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Précédent</Button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>Suivant</Button>
                </div>
              </div>
            </>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
