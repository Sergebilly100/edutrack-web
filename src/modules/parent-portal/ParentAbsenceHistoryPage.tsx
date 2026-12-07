import { useEffect, useMemo, useState } from "react"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { useSettledValue } from "@/shared/hooks/useSettledValue"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2, X } from "lucide-react"

import { MonthPicker, QueryErrorState } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { cn } from "@/lib/utils"
import { getParentAbsences, listParentStudents } from "@/modules/parent-portal/parent.api"
import { isExcusedAbsence } from "@/modules/parent-portal/parent-slot-status"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  PARENT_SELECT_TRIGGER,
  ParentCard,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentHeroFigure,
  ParentPageHeader,
  ParentPill,
} from "@/modules/parent-portal/ParentUi"
import { currentIsoMonth, formatDateFr, monthLabelFr } from "@/modules/parent-portal/parent.utils"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useParentSchoolYearMonths } from "@/modules/parent-portal/useParentSchoolYearMonths"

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
  const [chosenMonth, setMonth] = useState(currentIsoMonth())
  // Hors année scolaire (vacances), le mois courant n'est pas proposé : on affiche le dernier mois de l'année.
  const month = schoolMonths.length > 0 && !schoolMonths.includes(chosenMonth) ? schoolMonths[0]! : chosenMonth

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
    // Changement de mois : on garde le mois précédent (atténué). Changement d'enfant : on recharge, ses absences ne sont pas celles d'un autre.
    placeholderData: keepPreviousWithin((key) => key[2] === selectedStudentId),
  })
  const isMonthSwitching = absencesQuery.isPlaceholderData
  // Le libellé du mois suit les données affichées, pas le mois en cours de chargement.
  const displayedMonth = useSettledValue(month, isMonthSwitching)

  const excusedCount = (absencesQuery.data ?? []).filter(isExcusedAbsence).length

  const selectedStudent = useMemo(
    () => (studentsQuery.data ?? []).find((item) => item.id === selectedStudentId) ?? null,
    [studentsQuery.data, selectedStudentId]
  )

  if (studentsQuery.isLoading) {
    return (
      <div className="space-y-3 text-base">
        <ParentPageHeader title="Historique des absences" />
        <ParentCardsSkeleton label="Chargement des absences" count={3} cardClassName="h-24" />
      </div>
    )
  }

  // Audit F-T11-01 : une erreur de chargement ne doit jamais s'afficher comme « aucune absence ».
  if (studentsQuery.isError && !studentsQuery.data) {
    return (
      <QueryErrorState
        className={PARENT_ERROR_CLASS}
        title="Absences indisponibles"
        message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez."
        onRetry={() => void studentsQuery.refetch()}
        isRetrying={studentsQuery.isFetching}
      />
    )
  }

  return (
    <div className="space-y-4 text-base">
      <ParentPageHeader title={`Historique des absences`} />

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
          className={PARENT_SELECT_TRIGGER}
        />
      </div>

      <div className={busyZoneClass(isMonthSwitching)} aria-busy={isMonthSwitching}>
      {(studentsQuery.data ?? []).length === 0 ? (
        <ParentEmpty title={`Aucun ${studentLabels.singularLower} rattaché`} message="Contactez l'école pour rattacher votre compte à votre enfant." />
      ) : absencesQuery.isError && !absencesQuery.data ? (
        <QueryErrorState
          className={PARENT_ERROR_CLASS}
          title="Absences indisponibles"
          message="Les absences de ce mois n'ont pas pu être chargées. Elles ne sont pas forcément nulles : réessayez."
          onRetry={() => void absencesQuery.refetch()}
          isRetrying={absencesQuery.isFetching}
        />
      ) : absencesQuery.isPending ? (
        <ParentCardsSkeleton label="Chargement des absences" count={3} cardClassName="h-24" />
      ) : absencesQuery.data?.length ? (
        <div className="space-y-4">
          <div data-tour="parent-absences-list">
            <ParentHeroFigure
              label={null}
              value={absencesQuery.data.length}
              tone="danger"
              footer={
                <p className="text-base text-muted-foreground">
                  absence{absencesQuery.data.length > 1 && "s"} en {monthLabelFr(displayedMonth)}
                  {excusedCount > 0 ? ` dont ${excusedCount} justifiée(s)` : ""}
                </p>
              }
            />
          </div>

          <ul className="space-y-2">
            {absencesQuery.data.map((row, index) => {
              const excused = isExcusedAbsence(row)
              return (
                <li key={`${row.date}-${index}`} className={cn("flex items-start gap-3 rounded-card border p-3", excused ? "border-info-border bg-info-tint" : "border-danger-border bg-danger-tint")}>
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-field", excused ? "bg-brand-soft text-brand-strong" : "bg-danger-soft text-danger-strong")} aria-hidden="true">
                    {excused ? <CheckCircle2 className="h-5 w-5" /> : <X className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words text-base font-extrabold">{row.subject}</p>
                      <ParentPill tone={excused ? "info" : "danger"}>{excused ? "Justifiée" : "Non justifiée"}</ParentPill>
                    </div>
                    <p className="text-sm text-muted-foreground">{formatDateFr(row.date)}</p>
                    <p className="break-words text-sm text-muted-foreground">{row.time_label} · M/Mme {row.teacher_name}</p>
                    {excused && row.excuse_reason ? (
                      <p className="mt-1 text-sm text-muted-foreground">Motif : {row.excuse_reason}</p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <ParentCard className="flex flex-col items-center gap-2 border-success-border bg-success-tint py-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground" aria-hidden="true">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <h2 className="text-section font-extrabold">Aucune absence ce mois. Bravo !</h2>
          <p className="max-w-xs text-sm text-muted-foreground">Votre enfant n'a pas d'absence enregistrée sur cette période.</p>
        </ParentCard>
      )}
      </div>
    </div>
  )
}
