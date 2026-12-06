import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Paperclip, Search, Send, Settings2, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { fetchReviewOptions } from "@/modules/academic/evaluation-review.api"
import { currentReviewPeriodId } from "@/shared/lib/academic-context"
import { AcademicContextFilters } from "@/shared/components/AcademicContextFilters"
import { EmptyState } from "@/shared/components/EmptyState"
import { MonthSelect, formatMonthLabel } from "@/shared/components/MonthSelect"
import { PageLayout } from "@/shared/components/PageLayout"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { Spinner } from "@/shared/components/Spinner"
import { TourGuide } from "@/shared/components/TourGuide"
import { useDebounce } from "@/shared/hooks/useDebounce"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { lessonLogDirectionTourSteps } from "@/shared/lib/tour-steps"
import { errorMessageOf } from "./lesson-log-errors"
import {
  fetchLessonLogSessions,
  fetchLessonLogSummary,
  publishLessonLogEntries,
  type LessonLogSession,
  type LessonLogSessionStatus,
} from "./lesson-log.api"
import { directionBadge, formatShortDate, parseSessionKey, sessionKeyOf } from "./lesson-log.logic"
import { LessonLogStatusPill } from "./components/LessonLogStatusPill"
import { ReminderDialog } from "./components/ReminderDialog"
import { SessionDetail } from "./components/SessionDetail"

const TABS: Array<{ id: LessonLogSessionStatus; label: string }> = [
  { id: "late", label: "En retard" },
  { id: "to_write", label: "À rédiger" },
  { id: "to_validate", label: "À valider" },
  { id: "published", label: "Publiées" },
]
const TAB_HINT: Record<LessonLogSessionStatus, (hours: number) => string> = {
  late: (hours) => `En retard : séance non rédigée ${hours} h après sa tenue.`,
  to_write: (hours) => `À rédiger : séance tenue il y a moins de ${hours} h.`,
  to_validate: () => "À valider : envoyée par le professeur, pas encore visible des parents.",
  published: () => "Publiées : visibles par les parents de la classe.",
}
const isTab = (value: string | null): value is LessonLogSessionStatus => TABS.some((tab) => tab.id === value)

/**
 * Recherche temporisée : la frappe ne rerend que ce champ ; la page ne reçoit la valeur qu'après 300 ms.
 */
function SearchField({ initial, onSearch }: { initial: string; onSearch: (value: string) => void }) {
  const [value, setValue] = useState(initial)
  const debounced = useDebounce(value.trim(), 300)
  const latest = useRef(onSearch)
  useEffect(() => { latest.current = onSearch }, [onSearch])
  useEffect(() => { latest.current(debounced) }, [debounced])
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input id="lesson-log-search" type="search" value={value} onChange={(event) => setValue(event.target.value)} placeholder="Professeur ou matière" className="min-h-10 pl-9" />
    </div>
  )
}

function Kpi({ label, value, hint, tone, children }: { label: string; value: string; hint: string; tone?: "warning" | "danger"; children?: React.ReactNode }) {
  return (
    <div className={cn(
      "min-w-0 rounded-card border bg-card p-5",
      tone === "warning" && "border-warning-border bg-warning-tint text-warning-strong",
      tone === "danger" && "border-danger-border bg-danger-tint text-danger-strong",
    )}>
      <p className={cn("text-sm font-semibold", !tone && "text-muted-foreground")}>{label}</p>
      <p className="mt-1 text-4xl font-semibold tabular-nums">{value}</p>
      {children}
      <p className={cn("mt-1 text-sm", !tone && "text-muted-foreground")}>{hint}</p>
    </div>
  )
}

export default function LessonLogPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissions()
  const can = {
    validate: hasPermission("cahier_textes.valider"),
    remind: hasPermission("cahier_textes.relancer"),
    configure: hasPermission("cahier_textes.parametrer"),
  }
  const tour = useTourGuide("lesson-log-direction", true)
  const [params, setParams] = useSearchParams()
  const tab: LessonLogSessionStatus = isTab(params.get("tab")) ? params.get("tab") as LessonLogSessionStatus : "late"
  const yearParam = params.get("year") ?? ""
  const periodParam = params.get("period") ?? ""
  const classId = params.get("class") ?? ""
  const monthParam = params.get("month") ?? ""
  const selectedKey = params.get("session") ?? ""
  const picked = useMemo(() => (params.get("pick") ?? "").split(",").filter(Boolean), [params])
  const search = params.get("q") ?? ""
  const [reminderSessions, setReminderSessions] = useState<LessonLogSession[] | null>(null)

  const update = (changes: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    return next
  }, { replace: true })

  const applySearch = (value: string) => {
    if (value !== search) update({ q: value || null, pick: null, session: null })
  }

  const yearsQuery = useQuery({ queryKey: ["evaluation-review", "years"], queryFn: () => fetchReviewOptions({}) })
  const activeYear = yearsQuery.data?.schoolYears.find((item) => item.active)
  const schoolYearId = yearParam || activeYear?.id || ""
  const calendarQuery = useQuery({
    queryKey: ["evaluation-review", "calendar", schoolYearId],
    queryFn: () => fetchReviewOptions({ schoolYearId }),
    enabled: Boolean(schoolYearId),
  })
  const periods = calendarQuery.data?.gradingPeriods ?? []
  const gradingPeriodId = periods.some((item) => item.id === periodParam) ? periodParam : currentReviewPeriodId(periods)
  const classes = (calendarQuery.data?.classes ?? []).slice().sort((a, b) => a.label.localeCompare(b.label, "fr"))
  const filters = { schoolYearId: schoolYearId || undefined, gradingPeriodId: gradingPeriodId || undefined, classId: classId || undefined, month: monthParam || undefined, search: search || undefined }
  const ready = Boolean(schoolYearId && gradingPeriodId)

  // Données précédentes gardées pendant un changement de filtre ou de recherche : pas de squelette à chaque frappe.
  const summaryQuery = useQuery({ queryKey: ["lesson-log", "summary", filters], queryFn: () => fetchLessonLogSummary(filters), enabled: ready, placeholderData: keepPreviousData })
  const listQuery = useQuery({ queryKey: ["lesson-log", "list", tab, filters], queryFn: () => fetchLessonLogSessions({ ...filters, status: tab, limit: 100 }), enabled: ready, placeholderData: keepPreviousData })
  // Vrai tant que les chiffres ou la liste affichés sont ceux des anciens filtres ou de l'ancien onglet : aucune relance ni publication ne les vise.
  const isSummarySwitching = summaryQuery.isPlaceholderData
  const isListSwitching = listQuery.isPlaceholderData
  const summary = summaryQuery.data
  const months = summary?.months ?? []
  const items = listQuery.data?.items ?? []
  const pickedSessions = items.filter((item) => picked.includes(sessionKeyOf(item)))
  const selectable = (tab === "late" || tab === "to_write") ? can.remind : tab === "to_validate" ? can.validate : false
  const detailKey = parseSessionKey(selectedKey) ?? (items[0] ? { scheduleId: items[0].scheduleId, sessionDate: items[0].sessionDate } : null)

  // Relancer tous les professeurs : séances en retard puis à rédiger de la période filtrée.
  const allToRemindQuery = useQuery({
    queryKey: ["lesson-log", "to-remind", filters],
    queryFn: async () => {
      // Toutes les pages (l'API pagine par 100), plafonnées à 1 000 séances par statut.
      const fetchAll = async (status: "late" | "to_write") => {
        const items: LessonLogSession[] = []
        for (let page = 1; page <= 10; page += 1) {
          const result = await fetchLessonLogSessions({ ...filters, status, page, limit: 100 })
          items.push(...result.items)
          if (!result.hasMore) break
        }
        return items
      }
      const [late, toWrite] = await Promise.all([fetchAll("late"), fetchAll("to_write")])
      return [...late, ...toWrite]
    },
    enabled: false,
  })

  const publishMutation = useMutation({
    mutationFn: publishLessonLogEntries,
    onSuccess: (result) => {
      toast({ title: `${result.published} séance${result.published > 1 ? "s" : ""} validée${result.published > 1 ? "s" : ""} et publiée${result.published > 1 ? "s" : ""}`, description: result.skipped.length ? `${result.skipped.length} ignorée(s) : déjà traitée(s).` : undefined })
      update({ pick: null })
      void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
    },
    onError: (error) => toast({ title: "Publication impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })

  const togglePick = (session: LessonLogSession, checked: boolean) => {
    const key = sessionKeyOf(session)
    const next = checked ? [...new Set([...picked, key])] : picked.filter((item) => item !== key)
    update({ pick: next.join(",") || null })
  }
  const allPicked = selectable && items.length > 0 && items.every((item) => picked.includes(sessionKeyOf(item)))

  const openRemindAll = async () => {
    if (isSummarySwitching) return
    const result = await allToRemindQuery.refetch()
    if (result.data && result.data.length > 0) setReminderSessions(result.data)
    else toast({ title: "Aucune séance à relancer", description: "Toutes les séances tenues sont rédigées." })
  }

  const headerActions = (
    <>
      {can.configure ? (
        <Button asChild variant="outline" className="h-10 min-h-10 gap-2">
          <Link to="/academic/cahier-de-textes/parametres"><Settings2 className="h-4 w-4" aria-hidden="true" />Paramètres</Link>
        </Button>
      ) : null}
      {can.remind ? (
        <Button type="button" className="h-10 min-h-10 gap-2" data-tour="lesson-log-remind-all" disabled={!summary || summary.teachersToRemind === 0 || allToRemindQuery.isFetching || isSummarySwitching} onClick={() => void openRemindAll()}>
          {allToRemindQuery.isFetching ? <Spinner size="sm" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          Relancer les professeurs
          {summary ? <Badge className="ml-1 rounded-full bg-white/20 px-2 text-primary-foreground hover:bg-white/20">{summary.teachersToRemind}</Badge> : null}
        </Button>
      ) : null}
    </>
  )

  return (
    <>
      <TourGuide steps={lessonLogDirectionTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <PageLayout title="Cahier de textes" subtitle="Suivez la rédaction des séances par classe et par professeur, et relancez en un clic celles qui ne sont pas renseignées." actions={headerActions} tourId="lesson-log-header">
        <section aria-label="Indicateurs" data-tour="lesson-log-kpis" aria-busy={isSummarySwitching} className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", busyZoneClass(isSummarySwitching))}>
          {summaryQuery.isLoading || !ready ? Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-36 rounded-card" />) : summaryQuery.isError ? (
            <div className="sm:col-span-2 xl:col-span-4"><QueryErrorState title="Indicateurs indisponibles" message="Impossible de charger les indicateurs." onRetry={() => void summaryQuery.refetch()} /></div>
          ) : summary ? (
            <>
              <Kpi label="Séances tenues" value={String(summary.held)} hint={monthParam ? formatMonthLabel(monthParam) : periods.find((item) => item.id === gradingPeriodId)?.label ?? "Période"} />
              <Kpi label="Rédigées" value={String(summary.written)} hint={summary.writtenRate === null ? "Aucune séance tenue" : `${summary.writtenRate} % des séances`}>
                <Progress value={summary.writtenRate ?? 0} className="mt-3 h-2" aria-label="Part des séances rédigées" />
              </Kpi>
              <Kpi label="À rédiger" value={String(summary.toWrite)} hint={`Moins de ${summary.lateThresholdHours} h`} tone="warning" />
              <Kpi label="En retard" value={String(summary.late)} hint={`Plus de ${summary.lateThresholdHours} h sans rédaction`} tone="danger" />
            </>
          ) : null}
        </section>

        <section aria-label="Filtres" data-tour="lesson-log-filters" className="space-y-4 rounded-card border bg-card p-4 sm:p-5">
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr_1fr_1fr]">
            <AcademicContextFilters compact yearIdPrefix="lesson-log" showPeriod allowAllYears={false}
              years={(yearsQuery.data?.schoolYears ?? []).map((item) => ({ ...item, status: item.active ? "active" as const : "closed" as const }))}
              yearId={schoolYearId} activeYear={activeYear ? { ...activeYear, status: "active" } : undefined}
              onYearChange={(value) => update({ year: value, period: null, class: null, month: null, pick: null, session: null })}
              yearDisabled={yearsQuery.isLoading}
              periods={periods.map((item) => ({ id: item.id, label: item.label }))} periodId={gradingPeriodId}
              onPeriodChange={(value) => update({ period: value, pick: null, session: null })} periodDisabled={!periods.length || Boolean(monthParam)} />
            <div className="space-y-2">
              <Label htmlFor="lesson-log-class">Classe</Label>
              <Select value={classId || "all"} onValueChange={(value) => update({ class: value === "all" ? null : value, pick: null, session: null })}>
                <SelectTrigger id="lesson-log-class" className="min-h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les classes</SelectItem>
                  {classes.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lesson-log-month">Mois</Label>
              <MonthSelect id="lesson-log-month" months={months} value={monthParam} triggerClassName="min-h-10"
                onChange={(value) => update({ month: value || null, pick: null, session: null })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lesson-log-search">Rechercher</Label>
              <SearchField initial={search} onSearch={applySearch} />
            </div>
          </div>
        </section>

        {!yearsQuery.isLoading && !schoolYearId ? <EmptyState title="Aucune année scolaire" message="Créez une année scolaire pour suivre le cahier de textes." /> : null}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <section aria-label="Séances" data-tour="lesson-log-list" className="min-w-0 space-y-3 rounded-card border bg-card p-3 sm:p-4">
            <Tabs value={tab} onValueChange={(value) => update({ tab: value, pick: null, session: null })}>
              <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                {TABS.map((item) => {
                  const count = summary ? { late: summary.late, to_write: summary.toWrite, to_validate: summary.toValidate, published: summary.published }[item.id] : null
                  return <TabsTrigger key={item.id} value={item.id} className="min-h-11 gap-1 whitespace-nowrap font-semibold">{item.label}{count !== null ? <span className="font-normal text-muted-foreground">{count}</span> : null}</TabsTrigger>
                })}
              </TabsList>
            </Tabs>
            <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              {TAB_HINT[tab](summary?.lateThresholdHours ?? 48)}
              {listQuery.isFetching && !listQuery.isLoading ? <Spinner size="sm" className="ml-auto" /> : null}
              <span className="sr-only" role="status">{listQuery.isFetching ? "Mise à jour de la liste…" : ""}</span>
            </p>

            {selectable && items.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-muted/50 px-3 py-2">
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <Checkbox checked={allPicked} onCheckedChange={(checked) => update({ pick: checked === true ? items.map(sessionKeyOf).join(",") : null })} aria-label="Tout sélectionner" />
                  {picked.length > 0 ? `${pickedSessions.length} séance${pickedSessions.length > 1 ? "s" : ""} sélectionnée${pickedSessions.length > 1 ? "s" : ""}` : "Tout sélectionner"}
                </label>
                {tab === "to_validate" ? (
                  <Button type="button" className="min-h-11 gap-2" disabled={pickedSessions.length === 0 || publishMutation.isPending || isListSwitching}
                    onClick={() => !isListSwitching && publishMutation.mutate(pickedSessions.map((item) => item.entry?.id).filter((id): id is string => Boolean(id)))}>
                    {publishMutation.isPending ? <Spinner size="sm" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}Valider et publier
                  </Button>
                ) : (
                  <Button type="button" className="min-h-11 gap-2" disabled={pickedSessions.length === 0 || isListSwitching} onClick={() => { if (!isListSwitching) setReminderSessions(pickedSessions) }}>
                    <Send className="h-4 w-4" aria-hidden="true" />Relancer
                  </Button>
                )}
              </div>
            ) : null}

            {listQuery.isLoading || !ready ? (
              <div role="status" aria-label="Chargement des séances" className="space-y-2">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-16 w-full" />)}</div>
            ) : listQuery.isError ? (
              <QueryErrorState title="Séances indisponibles" message={errorMessageOf(listQuery.error, "Impossible de charger les séances.")} onRetry={() => void listQuery.refetch()} isRetrying={listQuery.isFetching} />
            ) : items.length === 0 ? (
              <EmptyState headingLevel={2} title={tab === "late" ? "Aucune séance en retard" : tab === "to_write" ? "Aucune séance à rédiger" : tab === "to_validate" ? "Rien à valider" : "Aucune séance publiée"}
                message={tab === "published" ? "Les séances validées apparaîtront ici." : "Tout est à jour pour ces filtres."} />
            ) : (
              <ul className={cn("divide-y", busyZoneClass(isListSwitching))} aria-busy={isListSwitching} aria-label={`Séances : ${TABS.find((item) => item.id === tab)?.label}`}>
                {items.map((session) => {
                  const key = sessionKeyOf(session)
                  const active = detailKey && sessionKeyOf(detailKey) === key
                  const badge = directionBadge(session)
                  return (
                    <li key={key} className={cn("flex items-center gap-3 px-1 py-1", active && "bg-info-tint")}>
                      {selectable ? (
                        <Checkbox checked={picked.includes(key)} onCheckedChange={(checked) => togglePick(session, checked === true)}
                          aria-label={`Sélectionner ${session.subjectName} · ${session.className} du ${formatShortDate(session.sessionDate)}`} className="ml-2" />
                      ) : null}
                      <Button type="button" variant="ghost" aria-pressed={Boolean(active)}
                        className="h-auto min-h-14 min-w-0 flex-1 justify-between gap-3 whitespace-normal px-2 py-2 text-left font-normal hover:translate-y-0"
                        onClick={() => update({ session: key })}>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{session.subjectName} · {session.className}</span>
                          <span className="block truncate text-sm text-muted-foreground">{session.teacherName} · {formatShortDate(session.sessionDate)}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {session.entry && session.entry.attachmentCount > 0 ? <Paperclip className="h-4 w-4 text-muted-foreground" aria-label={`${session.entry.attachmentCount} pièce(s) jointe(s)`} /> : null}
                          <LessonLogStatusPill tone={badge.tone}>{badge.label}</LessonLogStatusPill>
                        </span>
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
            {listQuery.data?.hasMore ? <p className="px-1 text-xs text-muted-foreground">Seules les 100 premières séances sont affichées : affinez les filtres.</p> : null}
          </section>

          <section aria-label="Détail de la séance" data-tour="lesson-log-detail" className="min-w-0 rounded-card border bg-card p-4 sm:p-6 xl:sticky xl:top-4">
            {detailKey ? (
              <SessionDetail key={sessionKeyOf(detailKey)} sessionKey={detailKey} can={{ validate: can.validate, remind: can.remind }}
                onChanged={() => update({ pick: null })}
                onRemind={() => {
                  const session = items.find((item) => sessionKeyOf(item) === sessionKeyOf(detailKey))
                  if (session) setReminderSessions([session])
                }} />
            ) : <EmptyState title="Sélectionnez une séance" message="Le détail apparaît ici." />}
          </section>
        </div>
      </PageLayout>

      <ReminderDialog
        open={reminderSessions !== null}
        onOpenChange={(open) => { if (!open) setReminderSessions(null) }}
        sessions={reminderSessions ?? []}
        autoReminder={{ enabled: summary?.autoReminderEnabled ?? false, time: summary?.autoReminderTime ?? "18:00" }}
        canConfigure={can.configure}
        onSent={() => { update({ pick: null }); void queryClient.invalidateQueries({ queryKey: ["lesson-log"] }) }}
      />
    </>
  )
}
