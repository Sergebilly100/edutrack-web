import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download, FileText } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { Sparkline, TabSkeleton, ToneBadge } from "@/modules/students/profile/components/profile-shared"
import { formatAverage, formatFullDate } from "@/modules/students/profile/profile.helpers"
import { usePublishedReportCards } from "@/modules/students/profile/profile.queries"
import { summarizePeriods } from "@/modules/students/profile/results.model"
import {
  getStudentReportCard, getStudentYearResults, requestStudentReportCardPdf,
  type StudentReportCardSummary,
} from "@/modules/students/students.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { formatStudentRank, formatStudentRankWithHeadcount } from "@/shared/lib/format-student-rank"

type CardEntry =
  | { kind: "published"; key: string; periodLabel: string; card: StudentReportCardSummary }
  | { kind: "open"; key: string; periodLabel: string; provisionalAverage: number | null }

type ReportCardsTabProps = {
  studentId: string
  schoolYearId: string | null
  className: string | null
  /** Les moyennes provisoires viennent des résultats : seulement si l'utilisateur peut les consulter. */
  canViewResults: boolean
}

export function ReportCardsTab({ studentId, schoolYearId, className, canViewResults }: ReportCardsTabProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  const cardsQuery = usePublishedReportCards(studentId, true)
  const resultsQuery = useQuery({
    queryKey: ["students", studentId, "year-results", schoolYearId],
    queryFn: () => getStudentYearResults(studentId, schoolYearId ?? ""),
    enabled: canViewResults && Boolean(schoolYearId),
  })
  const detailQuery = useQuery({
    queryKey: ["students", studentId, "published-report-card", selectedCardId],
    queryFn: () => getStudentReportCard(studentId, selectedCardId ?? ""),
    enabled: Boolean(selectedCardId),
  })
  const { launch, isRunning } = usePdfExportJob({
    fallbackFileName: "bulletin.pdf",
    startedMessage: "Le bulletin est en cours de préparation.",
    successMessage: "Bulletin téléchargé",
    errorMessage: "Impossible de préparer le bulletin.",
  })

  const cards = useMemo(() => (cardsQuery.data ?? []).filter((card) => !schoolYearId || card.schoolYearId === schoolYearId), [cardsQuery.data, schoolYearId])

  const entries = useMemo<CardEntry[]>(() => {
    const published = new Map(cards.map((card) => [card.periodLabel, card]))
    const periodSummaries = resultsQuery.data ? summarizePeriods(resultsQuery.data) : []
    const fromPeriods: CardEntry[] = periodSummaries.map((summary) => {
      const card = published.get(summary.period.label)
      return card
        ? { kind: "published", key: card.id, periodLabel: summary.period.label, card }
        : { kind: "open", key: summary.period.id, periodLabel: summary.period.label, provisionalAverage: summary.average }
    })
    const matched = new Set(fromPeriods.filter((entry) => entry.kind === "published").map((entry) => entry.periodLabel))
    const extra: CardEntry[] = cards.filter((card) => !matched.has(card.periodLabel)).map((card) => ({ kind: "published", key: card.id, periodLabel: card.periodLabel, card }))
    return [...fromPeriods, ...extra]
  }, [cards, resultsQuery.data])

  if (cardsQuery.isLoading) return <TabSkeleton rows={3} />
  if (cardsQuery.isError) return <QueryErrorState title="Bulletins indisponibles" message="Impossible de charger les bulletins publiés." onRetry={() => void cardsQuery.refetch()} isRetrying={cardsQuery.isFetching} />
  if (entries.length === 0) {
    return <EmptyState icon={FileText} title="Aucun bulletin publié" description={schoolYearId ? "Aucun bulletin publié pour l’année scolaire sélectionnée." : "Aucun bulletin publié pour cet élève."} />
  }

  const selectedCard = cards.find((card) => card.id === selectedCardId)
  const trend = entries.flatMap((entry) => {
    if (entry.kind === "published") return [{ value: entry.card.generalAverage, provisional: false }]
    return entry.provisionalAverage !== null ? [{ value: entry.provisionalAverage, provisional: true }] : []
  })

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-3">
        {entries.map((entry) => {
          if (entry.kind === "open") {
            return (
              <article key={entry.key} className="rounded-lg border bg-muted/40 p-4 sm:p-5" aria-label={`${entry.periodLabel}, en cours`}>
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{entry.periodLabel}</h3>
                    <p className="text-sm text-muted-foreground">{[className, entry.provisionalAverage !== null ? `moyenne provisoire ${formatAverage(entry.provisionalAverage)}/20` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <ToneBadge tone="info">En cours</ToneBadge>
                </header>
                <dl className="mt-3 flex gap-8">
                  <div><dt className="text-sm text-muted-foreground">Moyenne</dt><dd className="text-2xl font-semibold">—</dd></div>
                  <div><dt className="text-sm text-muted-foreground">Rang</dt><dd className="text-2xl font-semibold">—</dd></div>
                </dl>
                <Button type="button" variant="outline" className="mt-4 min-h-11" disabled>Disponible après la clôture</Button>
              </article>
            )
          }
          const { card } = entry
          const rank = formatStudentRankWithHeadcount(card.rank, card.classHeadcount, card.rankTied)
          return (
            <article key={entry.key} className={cn("rounded-lg border bg-card p-4 sm:p-5")} aria-label={`${card.periodLabel}, publié`}>
              <header className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">{card.periodLabel}</h3>
                  <p className="text-sm text-muted-foreground">{card.className} · publié le {formatFullDate(card.publishedAt)}</p>
                </div>
                <ToneBadge tone="success">Publié</ToneBadge>
              </header>
              <dl className="mt-3 flex gap-8">
                <div><dt className="text-sm text-muted-foreground">Moyenne</dt><dd className="text-2xl font-semibold tabular-nums">{formatAverage(card.generalAverage)}/20</dd></div>
                <div><dt className="text-sm text-muted-foreground">Rang</dt><dd className="text-2xl font-semibold tabular-nums" aria-label={`Rang : ${formatStudentRank(card.rank, card.rankTied) ?? "non renseigné"} sur ${card.classHeadcount}`}>{rank ?? "—"}</dd></div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" className="min-h-11" onClick={() => setSelectedCardId(card.id)}><FileText className="mr-2 h-4 w-4" />Consulter</Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={isRunning} onClick={() => void launch(() => requestStudentReportCardPdf(studentId, card.id))}><Download className="mr-2 h-4 w-4" />Télécharger</Button>
              </div>
            </article>
          )
        })}
      </div>

      {trend.length >= 2 ? (
        <section className="flex flex-wrap items-center gap-4 rounded-lg border bg-card px-4 py-3" aria-label="Évolution des moyennes">
          <h3 className="text-base font-semibold">Évolution</h3>
          <Sparkline points={trend} label={`Évolution des moyennes : ${trend.map((point) => formatAverage(point.value)).join(", puis ")}`} />
          <p className="text-sm text-muted-foreground">{trend.map((point, index) => `${formatAverage(point.value)}${point.provisional && index === trend.length - 1 ? " (provisoire)" : ""}`).join(" → ")}</p>
        </section>
      ) : null}

      <Dialog open={Boolean(selectedCardId)} onOpenChange={(open) => { if (!open) setSelectedCardId(null) }}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Bulletin · {detailQuery.data?.periodLabel ?? "Chargement…"}</DialogTitle>
            <DialogDescription>{selectedCard ? `${selectedCard.className} · ${selectedCard.schoolYearLabel}` : "Détail du bulletin publié"}</DialogDescription>
          </DialogHeader>
          {detailQuery.isLoading ? <Skeleton className="h-40 w-full" aria-label="Chargement du bulletin" /> : null}
          {detailQuery.isError ? <QueryErrorState title="Bulletin indisponible" message="Impossible de lire ce bulletin." onRetry={() => void detailQuery.refetch()} /> : null}
          {detailQuery.data ? (
            <div className="space-y-4">
              <p className="text-sm">Moyenne générale : <strong>{formatAverage(detailQuery.data.generalAverage)}/20</strong> · Rang : <strong aria-label={`Rang : ${formatStudentRank(detailQuery.data.rank, detailQuery.data.rankTied) ?? "non renseigné"} sur ${detailQuery.data.classHeadcount}`}>{formatStudentRankWithHeadcount(detailQuery.data.rank, detailQuery.data.classHeadcount, detailQuery.data.rankTied) ?? "—"}</strong></p>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Matière</TableHead><TableHead>Moyenne</TableHead><TableHead>Coefficient</TableHead><TableHead>Rang</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {detailQuery.data.lines.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell>{line.lineType === "conduct" ? "Conduite" : line.subjectName ?? "Matière"}</TableCell>
                        <TableCell>{formatAverage(line.average)}/20</TableCell>
                        <TableCell>{line.coefficient}</TableCell>
                        <TableCell aria-label={`Rang : ${formatStudentRank(line.rank, line.rankTied) ?? "non renseigné"}`}>{formatStudentRank(line.rank, line.rankTied) ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
