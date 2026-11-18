import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router-dom"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState, MonthPicker, OfflineIndicator, QueryErrorState } from "@/shared/components"
import { cn } from "@/lib/utils"
import { getParentAbsences, listParentStudents } from "@/modules/parent-portal/parent.api"
import { isExcusedAbsence, parentSlotStatusMeta } from "@/modules/parent-portal/parent-slot-status"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import { currentIsoMonth, formatDateFr, monthLabelFr } from "@/modules/parent-portal/parent.utils"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useParentSchoolYearMonths } from "@/modules/parent-portal/useParentSchoolYearMonths"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"

export default function ParentAbsenceHistoryPage() {
  const studentLabels = useStudentLabels()
  const { months: schoolMonths } = useParentSchoolYearMonths()
  const studentsQuery = useQuery({
    queryKey: ["parent", "students", "history"],
    queryFn: listParentStudents,
  })

  const [selectedStudentId, setSelectedStudentId] = useState(
    () => sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY) ?? ""
  )
  const [month, setMonth] = useState(currentIsoMonth())

  useEffect(() => {
    const students = studentsQuery.data ?? []
    if (students.length === 0) return
    if (students.some((s) => s.id === selectedStudentId)) return
    setSelectedStudentId(students[0].id)
  }, [studentsQuery.data, selectedStudentId])

  const absencesQuery = useQuery({
    queryKey: ["parent", "absences", selectedStudentId, month],
    queryFn: () => getParentAbsences(selectedStudentId, month),
    enabled: selectedStudentId.length > 0,
  })

  const excusedCount = (absencesQuery.data ?? []).filter(isExcusedAbsence).length

  const selectedStudent = useMemo(
    () => (studentsQuery.data ?? []).find((item) => item.id === selectedStudentId) ?? null,
    [studentsQuery.data, selectedStudentId]
  )

  if (studentsQuery.isLoading) {
    return <Skeleton className="h-24 w-full rounded-lg" />
  }

  // Audit F-T11-01 : une erreur de chargement ne doit jamais s'afficher comme « aucune absence ».
  if (studentsQuery.isError && !studentsQuery.data) {
    return (
      <QueryErrorState
        title="Absences indisponibles"
        message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez."
        onRetry={() => void studentsQuery.refetch()}
        isRetrying={studentsQuery.isFetching}
      />
    )
  }

  return (
    <div className="space-y-4 text-base">
      <OfflineIndicator />
      <InstallPwaCard
        audience="parent"
        headline="Installez IvoirEdu pour suivre votre enfant"
      />
      <div className="space-y-2">
        <h1 className="text-xl font-semibold mb-3">
          Historique des absences - {selectedStudent?.first_name ?? studentLabels.singular}
        </h1>

        <ParentStudentSelector
          students={studentsQuery.data ?? []}
          selectedStudentId={selectedStudentId}
          onSelect={(value) => {
            setSelectedStudentId(value)
            sessionStorage.setItem(SELECTED_STUDENT_STORAGE_KEY, value)
          }}
        />

        <div data-tour="parent-absences-filters">
          <MonthPicker
            value={month}
            onChange={setMonth}
            months={schoolMonths}
            className="h-10 text-base"
          />
        </div>
      </div>

      {(studentsQuery.data ?? []).length === 0 ? (
        <EmptyState title={`Aucun ${studentLabels.singularLower} rattaché`} message="Contactez l'école pour rattacher votre compte à votre enfant." />
      ) : absencesQuery.isError && !absencesQuery.data ? (
        <QueryErrorState
          title="Absences indisponibles"
          message="Les absences de ce mois n'ont pas pu être chargées. Elles ne sont pas forcément nulles : réessayez."
          onRetry={() => void absencesQuery.refetch()}
          isRetrying={absencesQuery.isFetching}
        />
      ) : absencesQuery.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : absencesQuery.data?.length ? (
        <div className="space-y-3">
          <p className="pt-1 text-sm font-medium text-muted-foreground" data-tour="parent-absences-list">
            {absencesQuery.data.length} absence(s) en {monthLabelFr(month)}
            {excusedCount > 0 ? ` dont ${excusedCount} justifiée(s)` : ""}
          </p>

          {absencesQuery.data.map((row, index) => {
            const meta = parentSlotStatusMeta[isExcusedAbsence(row) ? "excused" : "absent"]
            const Icon = meta.icon
            return (
              <div key={`${row.date}-${index}`} className={cn("flex items-start gap-3 rounded-xl border p-3", meta.cardClassName)}>
                <div className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", meta.pillClassName)}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{row.subject}</p>
                    <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", meta.pillClassName)}>
                      {isExcusedAbsence(row) ? "Justifiée" : "Non justifiée"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{formatDateFr(row.date)}</p>
                  <p className="text-xs text-muted-foreground">{row.time_label} · M/Mme {row.teacher_name}</p>
                  {isExcusedAbsence(row) && row.excuse_reason ? (
                    <p className="mt-1 text-xs text-muted-foreground">Motif : {row.excuse_reason}</p>
                  ) : null}
                </div>
              </div>
            )
          })}

        </div>
      ) : (
        <EmptyState title="Aucune absence ce mois. Bravo !" message="Votre enfant n'a pas d'absence enregistrée sur cette période." />
      )}
    </div>
  )
}
