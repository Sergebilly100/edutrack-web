import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { useMutation, useQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { ChevronRight, Download, FileText, Paperclip, PenLine, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { listParentStudents } from "@/modules/parent-portal/parent.api"
import { ParentUpcomingEvaluations } from "@/modules/parent-portal/ParentUpcomingEvaluations"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  PARENT_OUTLINE_BUTTON,
  PARENT_SELECT_TRIGGER,
  ParentCard,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentHeroFigure,
  ParentPageHeader,
  ParentPill,
} from "@/modules/parent-portal/ParentUi"
import { MonthSelect } from "@/shared/components/MonthSelect"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { parentLessonLogTourSteps } from "@/shared/lib/tour-steps"
import { errorMessageOf } from "./lesson-log-errors"
import {
  downloadAsParent,
  fetchParentLessonLog,
  fetchParentLessonLogEntry,
  markParentNotificationsReadForTarget,
} from "./lesson-log.api"
import { fileKindLabel, formatDayHeading, openSignedDownload, formatFileSize, formatLongDate, formatShortDate, groupByDay, relativeDueLabel } from "./lesson-log.logic"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"
type Filter = "all" | "homework" | "attachments"

const readStoredStudent = (): string => {
  try { return sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY) ?? "" } catch { return "" }
}

/** Pop-up de détail d'une séance (Échap, clic sur le fond ou « Fermer »). */
function EntryDetailSheet({ studentId, entryId, onClose }: { studentId: string; entryId: string | null; onClose: () => void }) {
  const { toast } = useToast()
  const detailQuery = useQuery({
    queryKey: ["lesson-log", "parent", "entry", studentId, entryId],
    queryFn: () => fetchParentLessonLogEntry(studentId, entryId!),
    enabled: Boolean(entryId),
  })
  const downloadMutation = useMutation({
    mutationFn: (attachmentId: string) => downloadAsParent(studentId, attachmentId),
    onSuccess: (result) => {
      openSignedDownload(result.url)
      toast({ title: "Téléchargement lancé" })
    },
    onError: (error) => toast({ title: "Téléchargement impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const entry = detailQuery.data

  return (
    <Sheet open={Boolean(entryId)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-card px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] [&>button]:hidden">
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted" />
        {detailQuery.isLoading ? (
          <div role="status" aria-label="Chargement de la séance" className="space-y-3"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-24 w-full" /></div>
        ) : detailQuery.isError || !entry ? (
          <QueryErrorState className={PARENT_ERROR_CLASS} title="Séance indisponible" message={errorMessageOf(detailQuery.error, "Cette séance n’est plus disponible.")} onRetry={() => void detailQuery.refetch()} />
        ) : (
          <div className="space-y-5 text-base">
            <SheetHeader className="flex-row items-start gap-3 space-y-0 text-left">
              <span aria-hidden="true" className="flex h-10 w-14 shrink-0 items-center justify-center rounded-field bg-brand-soft text-sm font-semibold uppercase text-brand-strong">{entry.subjectName.slice(0, 4)}</span>
              <span className="min-w-0 flex-1">
                <SheetTitle className="break-words text-2xl font-semibold">{entry.subjectName}</SheetTitle>
                <SheetDescription className="text-sm text-muted-foreground">{entry.teacherName} · {formatShortDate(entry.sessionDate)} · {entry.startTime} - {entry.endTime}</SheetDescription>
              </span>
              <Button type="button" variant="secondary" size="icon" className="h-10 w-12 shrink-0 rounded-field" aria-label="Fermer" onClick={onClose}><X className="h-5 w-5" aria-hidden="true" /></Button>
            </SheetHeader>
            <section className="space-y-1">
              <h3 className="font-bold">Ce qui a été vu</h3>
              <p className="whitespace-pre-line break-words">{entry.content}</p>
            </section>
            {entry.homework ? (
              <section className="rounded-card border border-warning-border bg-warning-tint p-4" aria-label="Travail à faire">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ParentPill tone="warning" icon={PenLine}>À faire</ParentPill>
                  {entry.homework.dueDate ? <span className="text-sm font-semibold text-warning-strong">Pour {formatLongDate(entry.homework.dueDate)} · {relativeDueLabel(entry.homework.dueDate)}</span> : null}
                </div>
                {entry.homework.description ? <p className="mt-2 break-words text-lg font-semibold">{entry.homework.description}</p> : null}
              </section>
            ) : null}
            {entry.attachments.length > 0 ? (
              <section className="space-y-2">
                <h3 className="font-bold">Pièces jointes · {entry.attachments.length}</h3>
                <ul className="space-y-2">
                  {entry.attachments.map((attachment) => (
                    <li key={attachment.id} className="flex items-center gap-3 rounded-card border bg-card p-3">
                      <span aria-hidden="true" className="flex h-10 w-12 shrink-0 items-center justify-center rounded-field bg-danger-soft text-danger-strong"><FileText className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold" title={attachment.fileName}>{attachment.fileName}</span><span className="block text-sm text-muted-foreground">{fileKindLabel(attachment.mimeType)} · {formatFileSize(attachment.sizeBytes)}</span></span>
                      <Button type="button" size="icon" className="h-10 w-12 shrink-0 rounded-field" aria-label={`Télécharger ${attachment.fileName}`}
                        disabled={downloadMutation.isPending} onClick={() => downloadMutation.mutate(attachment.id)}>
                        <Download className="h-5 w-5" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <Button type="button" variant="outline" className={PARENT_OUTLINE_BUTTON} onClick={onClose}>Fermer</Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

/**
 * Cahier de textes côté parent : évaluations à préparer, séances publiées de l'enfant, détail en pop-up.
 * Le travail donné s'y appelle « travail à la maison » : « devoir » désigne aussi une évaluation.
 */
export default function ParentLessonLogPage() {
  const studentLabels = useStudentLabels()
  const tour = useTourGuide("parent-lesson-log", true)
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<Filter>("all")
  const studentsQuery = useQuery({ queryKey: ["parent", "students", "lesson-log"], queryFn: listParentStudents })
  const students = studentsQuery.data ?? []
  const requested = params.get("student") ?? ""
  const [selectedStudentId, setSelectedStudentId] = useState(() => requested || readStoredStudent())
  const studentId = students.some((student) => student.id === selectedStudentId) ? selectedStudentId : students[0]?.id ?? ""
  const entryId = params.get("entry")
  // Période et mois vivent dans l'adresse (« ?period= », « ?month= ») : un lien ou un retour arrière retrouve le même écran.
  const period = params.get("period") ?? ""
  const month = params.get("month") ?? ""
  const setRangeParam = (key: "period" | "month", value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value && value !== "all") next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  const listQuery = useQuery({
    queryKey: ["lesson-log", "parent", "list", studentId, filter, period, month],
    queryFn: () => fetchParentLessonLog(studentId, filter, { gradingPeriodId: period || undefined, month: month || undefined }),
    enabled: Boolean(studentId),
    // Changement de filtre, de période ou de mois : on garde la liste précédente (atténuée). Changement d'enfant : on recharge.
    placeholderData: keepPreviousWithin((key) => key[3] === studentId),
  })
  const readMutation = useMutation({ mutationFn: markParentNotificationsReadForTarget })

  // Lecture automatique : ouvrir l'écran marque lues les notifications « cahier de textes » de l'enfant.
  useEffect(() => {
    if (studentId) readMutation.mutate({ studentId, target: "lesson_log" })
  }, [studentId]) // eslint-disable-line react-hooks/exhaustive-deps -- une fois par enfant affiché

  const selectStudent = (value: string) => {
    setSelectedStudentId(value)
    try { sessionStorage.setItem(SELECTED_STUDENT_STORAGE_KEY, value) } catch { /* stockage indisponible */ }
    setParams((current) => { const next = new URLSearchParams(current); next.set("student", value); next.delete("entry"); return next }, { replace: true })
  }
  const openEntry = (id: string | null) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (id) next.set("entry", id)
    else next.delete("entry")
    return next
  })

  if (studentsQuery.isLoading) {
    return (
      <div className="space-y-3 text-base">
        <ParentPageHeader title="Cahier de textes" subtitle="Ce qui a été vu en classe et le travail à faire." back={{ to: "/parent/dashboard", label: "Accueil" }} />
        <ParentCardsSkeleton label="Chargement du cahier de textes" count={3} cardClassName="h-28" />
      </div>
    )
  }
  if (studentsQuery.isError && !studentsQuery.data) {
    return <QueryErrorState className={PARENT_ERROR_CLASS} title="Cahier de textes indisponible" message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez." onRetry={() => void studentsQuery.refetch()} isRetrying={studentsQuery.isFetching} />
  }

  const data = listQuery.data
  const filters: Array<{ id: Filter; label: string }> = [
    { id: "all", label: "Tout" },
    { id: "homework", label: `Travail à la maison${data ? ` · ${data.counts.homework}` : ""}` },
    { id: "attachments", label: `Pièces jointes${data ? ` · ${data.counts.attachments}` : ""}` },
  ]

  return (
    <div className="space-y-4 text-base">
      <TourGuide steps={parentLessonLogTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <ParentPageHeader title="Cahier de textes" subtitle="Ce qui a été vu en classe et le travail à faire." back={{ to: "/parent/dashboard", label: "Accueil" }} />
      {students.length === 0 ? (
        <ParentEmpty title={`Aucun ${studentLabels.singularLower} rattaché`} message="Contactez l'école pour rattacher votre compte à votre enfant." />
      ) : (
        <>
          <ParentStudentSelector students={students} selectedStudentId={studentId} onSelect={selectStudent} />
          {studentId ? <ParentUpcomingEvaluations studentId={studentId} /> : null}
          {/* Toujours affichés (désactivés le temps de connaître les options) : la page ne se décale pas à l'arrivée des données. */}
          <div className="grid grid-cols-2 gap-3" data-tour="parent-lesson-log-range">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="parent-ll-period" className="text-base font-bold">Période</Label>
              <Select value={period || "all"} onValueChange={(value) => setRangeParam("period", value)} disabled={!data?.periods.length || Boolean(month)}>
                <SelectTrigger id="parent-ll-period" className={PARENT_SELECT_TRIGGER}><SelectValue placeholder="Toutes les périodes" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les périodes</SelectItem>
                  {(data?.periods ?? []).map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="parent-ll-month" className="text-base font-bold">Mois</Label>
              <MonthSelect id="parent-ll-month" months={data?.months ?? []} value={month} triggerClassName={PARENT_SELECT_TRIGGER} onChange={(value) => setRangeParam("month", value)} />
            </div>
          </div>
          {listQuery.isError && !data ? (
            <QueryErrorState className={PARENT_ERROR_CLASS} title="Cahier de textes indisponible" message={errorMessageOf(listQuery.error, "Réessayez dans un instant.")} onRetry={() => void listQuery.refetch()} isRetrying={listQuery.isFetching} />
          ) : !data ? (
            <ParentCardsSkeleton label="Chargement des séances" count={3} cardClassName="h-28" />
          ) : (
            <>
              <div data-tour="parent-lesson-log-homework">
                <ParentHeroFigure label="Travail à la maison cette semaine" value={data.weekHomeworkCount}
                  footer={data.nextDueDate ? <ParentPill tone="warning">Prochain : {formatLongDate(data.nextDueDate)}</ParentPill> : <p className="text-sm text-muted-foreground">Rien à rendre dans les 7 prochains jours.</p>} />
              </div>
              <div className="-mb-0.5 -mt-1.5 flex flex-wrap gap-2 py-1.5" role="group" aria-label="Filtrer les séances" data-tour="parent-lesson-log-filters">
                {filters.map((item) => (
                  <Button key={item.id} type="button" variant="outline" aria-pressed={filter === item.id}
                    className={cn("min-h-10 shrink-0 rounded-full px-5 text-base font-bold shadow-none", filter === item.id && "border-ink bg-ink text-ink-foreground hover:bg-ink hover:text-ink-foreground")}
                    onClick={() => setFilter(item.id)}>{item.label}</Button>
                ))}
              </div>
              {listQuery.isFetching && !listQuery.isLoading ? <span className="sr-only" role="status">Mise à jour…</span> : null}
              <div className={`space-y-4 ${busyZoneClass(listQuery.isPlaceholderData)}`} aria-busy={listQuery.isPlaceholderData}>
              {data.entries.length === 0 ? (
                <ParentEmpty headingLevel={2} title={filter === "homework" ? "Aucun travail à la maison" : filter === "attachments" ? "Aucune pièce jointe" : "Aucune séance publiée"} message={period || month ? "Aucune séance publiée sur cette période. Essayez une autre période ou un autre mois." : "Les séances apparaissent ici dès que l’école les publie."} />
              ) : groupByDay(data.entries).map((group) => (
                <section key={group.date} className="space-y-3" aria-labelledby={`parent-ll-${group.date}`} data-tour="parent-lesson-log-list">
                  <h2 id={`parent-ll-${group.date}`} className="text-section font-semibold">{formatDayHeading(group.date)}</h2>
                  <ul className="space-y-3">
                    {group.items.map((entry) => (
                      <li key={entry.id}>
                        <ParentCard className="p-0">
                          <Button type="button" variant="ghost" className="h-auto w-full flex-col items-stretch gap-2 whitespace-normal rounded-card p-4 text-left font-normal hover:translate-y-0 hover:bg-accent"
                            onClick={() => openEntry(entry.id)} aria-label={`${entry.subjectName}, ${formatShortDate(entry.sessionDate)} : voir le détail`}>
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="min-w-0 truncate text-lg font-semibold">{entry.subjectName}</span>
                              <span className="shrink-0 text-sm font-bold tabular-nums text-muted-foreground">{entry.startTime}</span>
                            </span>
                            <span className="truncate text-sm text-muted-foreground">{entry.teacherName}</span>
                            <span className="line-clamp-2 break-words">{entry.content}</span>
                            <span className="flex items-center gap-2">
                              <span className="flex min-w-0 flex-1 flex-wrap gap-2">
                                {entry.homework?.dueDate ? <ParentPill tone="warning" icon={PenLine}>Pour {formatShortDate(entry.homework.dueDate)}</ParentPill> : entry.homework ? <ParentPill tone="warning" icon={PenLine}>À la maison</ParentPill> : null}
                                {entry.attachmentCount > 0 ? <ParentPill tone="neutral" icon={Paperclip}>{entry.attachmentCount} PJ</ParentPill> : null}
                              </span>
                              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            </span>
                          </Button>
                        </ParentCard>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              </div>
            </>
          )}
        </>
      )}
      {studentId ? <EntryDetailSheet studentId={studentId} entryId={entryId} onClose={() => openEntry(null)} /> : null}
    </div>
  )
}
