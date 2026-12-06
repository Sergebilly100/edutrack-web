import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { FileDown, Loader2 } from "lucide-react"
import { useSearchParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { BusyZone, busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import {
  getPdfExportJobStatus,
  triggerPdfExportDownload,
} from "@/shared/api/pdfExport.api"
import {
  listParentReportCards,
  listParentStudents,
  requestParentReportCardPdf,
} from "./parent.api"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { formatStudentRank, formatStudentRankWithHeadcount } from "@/shared/lib/format-student-rank"
import { ParentStudentSelector } from "./ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  PARENT_OUTLINE_BUTTON,
  PARENT_SELECT_TRIGGER,
  ParentCard,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentPageHeader,
  ParentPill,
  type ParentTone,
} from "./ParentUi"
import { formatAverageFr, PARENT_POLL_INTERVAL_MS } from "./parent.utils"
import { userMessageOf } from "@/shared/api/api-error"

const YEAR_END_DECISION_LABELS = { promoted: "Admis(e)", repeat: "Redouble", expelled: "Exclu(e)" } as const
const YEAR_END_DECISION_TONES: Record<keyof typeof YEAR_END_DECISION_LABELS, ParentTone> = { promoted: "success", repeat: "warning", expelled: "danger" }

export default function ParentReportCardsPage() {
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedStudentId = searchParams.get("student")
  const [studentId, setStudentId] = useState(requestedStudentId ?? "")
  const [selectedSchoolYearId, setSelectedSchoolYearId] = useState<string | null>(null)

  const studentsQuery = useQuery({
    queryKey: ["parent", "students"],
    queryFn: listParentStudents,
  })

  const yearsQuery = useQuery({
    queryKey: ["parent", "report-cards", studentId, "years"],
    queryFn: () => listParentReportCards(studentId),
    staleTime: 0,
    refetchInterval: PARENT_POLL_INTERVAL_MS,
    refetchOnWindowFocus: "always",
    enabled: Boolean(studentId),
  })
  const availableSchoolYears = yearsQuery.data?.availableSchoolYears ?? []
  const schoolYearId = availableSchoolYears.some((year) => year.id === selectedSchoolYearId)
    ? selectedSchoolYearId ?? ""
    : availableSchoolYears[0]?.id ?? ""

  const cardsQuery = useQuery({
    queryKey: ["parent", "report-cards", studentId, schoolYearId],
    queryFn: () => listParentReportCards(studentId, schoolYearId),
    // A publication can occur in another session while this empty list is cached.
    staleTime: 0,
    refetchInterval: PARENT_POLL_INTERVAL_MS,
    refetchOnWindowFocus: "always",
    enabled: Boolean(studentId && schoolYearId),
    // Changement d'année : on garde les bulletins précédents (atténués). Changement d'enfant : on recharge.
    placeholderData: keepPreviousWithin((key) => key[2] === studentId),
  })

  const downloadMutation = useMutation({
    mutationFn: async (cardId: string) => {
      const jobId = await requestParentReportCardPdf(studentId, cardId)
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const status = await getPdfExportJobStatus(jobId)
        if (status.downloadUrl) {
          triggerPdfExportDownload(status.downloadUrl, `bulletin_${cardId}.pdf`)
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
      throw new Error("Le PDF n'est pas encore prêt.")
    },
    onError: (error) =>
      toast({
        title: "Téléchargement impossible",
        description: userMessageOf(error),
        variant: "destructive",
      }),
  })

  const students = studentsQuery.data ?? []
  useEffect(() => {
    if (studentsQuery.isPending) return

    if (requestedStudentId && students.some((student) => student.id === requestedStudentId)) {
      if (studentId !== requestedStudentId) setStudentId(requestedStudentId)
      return
    }

    if (studentId && !students.some((student) => student.id === studentId)) {
      setStudentId("")
      setSelectedSchoolYearId(null)
      return
    }

    if (!studentId && students.length === 1) {
      setStudentId(students[0]!.id)
    }
  }, [requestedStudentId, studentId, students, studentsQuery.isPending])

  return (
    <div className="space-y-4 text-base">
      <ParentPageHeader title="Bulletins scolaires" subtitle="Consultez les bulletins en quelques clics." />

      {studentsQuery.isLoading ? (
        <ParentCardsSkeleton label="Chargement des enfants" count={1} cardClassName="h-20" />
      ) : studentsQuery.isError ? (
        <QueryErrorState
          className={PARENT_ERROR_CLASS}
          title="Bulletins indisponibles"
          message="Impossible de charger les enfants. Réessayez plus tard."
          onRetry={() => void studentsQuery.refetch()}
          isRetrying={studentsQuery.isFetching}
        />
      ) : students.length === 0 ? (
        <ParentEmpty title="Aucun enfant rattaché" message="Contactez l'école pour accéder aux bulletins." />
      ) : null}

      <div className="space-y-4" data-tour="parent-reports-filters">
        <ParentStudentSelector
          students={studentsQuery.data ?? []}
          selectedStudentId={studentId}
          onSelect={(value) => {
            setStudentId(value)
            setSelectedSchoolYearId(null)
            setSearchParams((current) => {
              const next = new URLSearchParams(current)
              next.set("student", value)
              return next
            })
          }}
        />

        {studentId && availableSchoolYears.length > 0 ? (
          <div className="space-y-2">
            <Label htmlFor="parent-report-year" className="text-base font-bold">Année scolaire</Label>
            <Select value={schoolYearId} onValueChange={setSelectedSchoolYearId}>
              <SelectTrigger id="parent-report-year" className={PARENT_SELECT_TRIGGER}><SelectValue placeholder="Choisir une année" /></SelectTrigger>
              <SelectContent>
                {availableSchoolYears.map((year) => (
                  <SelectItem key={year.id} value={year.id}>{year.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {!studentId && students.length > 1 ? (
        <ParentEmpty
          headingLevel={2}
          title="Choisissez un enfant"
          message="Sélectionnez l'enfant dont vous voulez consulter les bulletins."
        />
      ) : null}

      {studentId ? (
        yearsQuery.isLoading || (schoolYearId && cardsQuery.isLoading) ? (
          <ParentCardsSkeleton label="Chargement des bulletins" count={2} cardClassName="h-52" />
        ) : yearsQuery.isError || cardsQuery.isError ? (
          <QueryErrorState
            className={PARENT_ERROR_CLASS}
            title="Bulletins indisponibles"
            message="Impossible de charger les bulletins. Réessayez plus tard."
            onRetry={() => { void yearsQuery.refetch(); void cardsQuery.refetch() }}
            isRetrying={yearsQuery.isFetching || cardsQuery.isFetching}
          />
        ) : (cardsQuery.data?.reportCards?.length ?? 0) === 0 ? (
          // Même zone atténuée que la liste : sans cela, un état vide ne laisse rien voir du chargement de l'autre année.
          <BusyZone busy={cardsQuery.isPlaceholderData}>
            <ParentEmpty
              title={(cardsQuery.data?.inRevision ?? yearsQuery.data?.inRevision) ? "Bulletin en révision" : "Aucun bulletin publié"}
              message={(cardsQuery.data?.inRevision ?? yearsQuery.data?.inRevision) ? "L’école prépare une version corrigée. Elle apparaîtra ici après sa publication." : schoolYearId ? "Aucun bulletin publié pour cette année." : "Les bulletins apparaîtront ici dès que l'école les aura publiés."}
            />
          </BusyZone>
        ) : (
          <div className={`space-y-3 ${busyZoneClass(cardsQuery.isPlaceholderData)}`} aria-busy={cardsQuery.isPlaceholderData}>
            {cardsQuery.data?.inRevision ? <p role="status" className="rounded-card border bg-muted p-3 text-sm">Un bulletin est en révision. Il sera visible après publication.</p> : null}
            <div className="grid gap-3 sm:grid-cols-2" data-tour="parent-reports-list">
              {(cardsQuery.data?.reportCards ?? []).map((card) => (
                <ParentCard key={card.id} className="min-w-0 space-y-3">
                  <p className="text-sm text-muted-foreground">{card.periodLabel} · {card.schoolYearLabel}</p>
                  <p className="text-figure-md font-extrabold tabular-nums">
                    {formatAverageFr(card.generalAverage)}
                    <span className="text-figure-unit font-bold text-muted-foreground">/20</span>
                  </p>
                  {typeof card.annualAverage === "number" ? <p className="text-base font-bold">Moyenne annuelle : {formatAverageFr(card.annualAverage)}/20</p> : null}
                  {card.yearEndDecision ? (
                    <p className="flex flex-wrap items-center gap-2 text-base font-bold">
                      Décision de fin d’année
                      <ParentPill tone={YEAR_END_DECISION_TONES[card.yearEndDecision]} className="text-sm">{YEAR_END_DECISION_LABELS[card.yearEndDecision]}</ParentPill>
                    </p>
                  ) : null}
                  <ParentPill tone="neutral" className="px-3 text-sm" >
                    <span aria-label={`Rang : ${formatStudentRank(card.rank, card.rankTied) ?? "non renseigné"} sur ${card.classHeadcount}`}>
                      Rang {formatStudentRankWithHeadcount(card.rank, card.classHeadcount, card.rankTied) ?? "-"}
                    </span>
                  </ParentPill>
                  <Button
                    type="button"
                    variant="outline"
                    className={PARENT_OUTLINE_BUTTON}
                    disabled={downloadMutation.isPending}
                    onClick={() => { if (!cardsQuery.isPlaceholderData) downloadMutation.mutate(card.id) }}
                  >
                    {downloadMutation.isPending && downloadMutation.variables === card.id ? (
                      <Loader2 className="animate-spin" aria-hidden="true" />
                    ) : (
                      <FileDown aria-hidden="true" />
                    )}
                    Télécharger le PDF
                  </Button>
                </ParentCard>
              ))}
            </div>
          </div>
        )
      ) : null}
    </div>
  )
}
