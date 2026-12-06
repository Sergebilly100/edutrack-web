import { useMemo, useState } from "react"
import { CalendarX, CircleCheck, FileText, Receipt, ScrollText, UserRoundCheck, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import {
  activityMonths, limitActivityItems, type ActivityCategory, type ActivityItem, type ActivityKind, type TodoItem,
} from "@/modules/students/profile/activity-feed"
import { SectionCard, TabSkeleton, ToneBadge } from "@/modules/students/profile/components/profile-shared"
import { formatDay, formatMonthTitle, groupByMonth } from "@/modules/students/profile/profile.helpers"
import { EmptyState } from "@/shared/components/EmptyState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const FILTERS: Array<{ value: "all" | ActivityCategory; label: string }> = [
  { value: "all", label: "Tout" },
  { value: "schooling", label: "Scolarité" },
  { value: "absences", label: "Absences" },
  { value: "payments", label: "Paiements" },
  { value: "documents", label: "Dossier" },
]

const KIND_PRESENTATION: Record<ActivityKind, { icon: LucideIcon; className: string }> = {
  enrollment: { icon: UserRoundCheck, className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  absence: { icon: CalendarX, className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
  report_card: { icon: ScrollText, className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  payment: { icon: Receipt, className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200" },
  document: { icon: FileText, className: "bg-muted text-foreground" },
}

type ActivityTabProps = {
  items: ActivityItem[]
  todos: TodoItem[]
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  /** Onglets que l'utilisateur peut ouvrir : les liens vers les autres sont masqués. */
  availableTabs: ReadonlySet<string>
  onOpenTab: (tab: string) => void
  onReceipt: (paymentId: string) => void
  isReceiptRunning: boolean
}

function ActivityRow({ item, availableTabs, onOpenTab, onReceipt, isReceiptRunning }: { item: ActivityItem } & Pick<ActivityTabProps, "availableTabs" | "onOpenTab" | "onReceipt" | "isReceiptRunning">) {
  const { icon: Icon, className } = KIND_PRESENTATION[item.kind]
  const action = item.action
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={cn("mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full", className)} aria-hidden="true"><Icon className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{item.title}</p>
        {item.subtitle ? <p className="text-sm text-muted-foreground">{item.subtitle}</p> : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
        <time dateTime={item.date} className="text-sm text-muted-foreground">{formatDay(item.date)}</time>
        {item.badge ? <ToneBadge tone={item.badge.tone}>{item.badge.label}</ToneBadge> : null}
        {action?.type === "receipt" ? (
          <Button type="button" variant="link" className="min-h-11 px-1" disabled={isReceiptRunning} onClick={() => onReceipt(action.paymentId)}>Reçu</Button>
        ) : null}
        {action?.type === "tab" && availableTabs.has(action.tab) ? (
          <Button type="button" variant="link" className="min-h-11 px-1" onClick={() => onOpenTab(action.tab)}>Consulter</Button>
        ) : null}
      </div>
    </li>
  )
}

export function ActivityTab({ items, todos, isLoading, isError, onRetry, availableTabs, onOpenTab, onReceipt, isReceiptRunning }: ActivityTabProps) {
  const studentLabels = useStudentLabels()
  const [filter, setFilter] = useState<"all" | ActivityCategory>("all")
  const [showAll, setShowAll] = useState(false)
  const [month, setMonth] = useState("all")
  const months = useMemo(() => activityMonths(items), [items])
  // Un mois qui ne figure plus dans le fil (changement d'année) équivaut à « Tous les mois ».
  const activeMonth = months.includes(month) ? month : "all"
  const filtered = useMemo(
    () => items.filter((item) => (filter === "all" || item.category === filter) && (activeMonth === "all" || item.date.startsWith(activeMonth))),
    [items, filter, activeMonth],
  )
  const { visible, hiddenCount } = useMemo(() => limitActivityItems(filtered, showAll), [filtered, showAll])
  const groups = useMemo(() => groupByMonth(visible, (item) => item.date), [visible])
  const reachableTodos = todos.filter((todo) => availableTabs.has(todo.tab))

  if (isLoading) return <TabSkeleton rows={5} />
  if (isError) return <QueryErrorState title="Fil d’activité indisponible" message={`Impossible de charger l’historique de cet ${studentLabels.singularLower}.`} onRetry={onRetry} />

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_30rem] xl:items-start">
      <SectionCard
        title="Fil d’activité"
        actions={
          <div role="group" aria-label="Filtrer le fil d’activité" className="flex flex-wrap items-center gap-2">
            {months.length > 1 ? (
              <Select value={activeMonth} onValueChange={(value) => { setMonth(value); setShowAll(false) }}>
                <SelectTrigger className="min-h-11 w-48 rounded-2xl" aria-label="Filtrer par mois"><SelectValue placeholder="Tous les mois" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les mois</SelectItem>
                  {months.map((value) => <SelectItem key={value} value={value}>{formatMonthTitle(value)}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : null}
            {FILTERS.map((option) => (
              <Button key={option.value} type="button" size="sm" className="min-h-10 rounded-2xl" variant={filter === option.value ? "default" : "outline"} aria-pressed={filter === option.value} onClick={() => { setFilter(option.value); setShowAll(false) }}>
                {option.label}
              </Button>
            ))}
          </div>
        }
      >
        {items.length === 0 ? (
          <EmptyState title="Aucune activité pour le moment" description="Les inscriptions, absences, paiements et bulletins apparaîtront ici au fil de l’année." classNameRendu="py-8" />
        ) : filtered.length === 0 ? (
          <EmptyState title="Aucune activité pour ces filtres" classNameRendu="py-8" />
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <section key={group.month} aria-label={formatMonthTitle(group.month)}>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{formatMonthTitle(group.month)}</h4>
                <ul className="divide-y">
                  {group.items.map((item) => <ActivityRow key={item.id} item={item} availableTabs={availableTabs} onOpenTab={onOpenTab} onReceipt={onReceipt} isReceiptRunning={isReceiptRunning} />)}
                </ul>
              </section>
            ))}
            <ShowAllButton showAll={showAll} hiddenCount={hiddenCount} onToggle={() => setShowAll((current) => !current)} />
          </div>
        )}
      </SectionCard>

      <SectionCard
        className="self-start"
        title={`À traiter pour cet ${studentLabels.singularLower}`}
        subtitle={reachableTodos.length > 0 ? `${reachableTodos.length} point${reachableTodos.length > 1 ? "s" : ""} demandant une action` : undefined}
      >
        {reachableTodos.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleCheck className="h-4 w-4 text-green-700" aria-hidden="true" />Rien à traiter pour cet {studentLabels.singularLower}.</p>
        ) : (
          <ul className="space-y-2">
            {reachableTodos.map((todo) => (
              <li key={todo.id} className={cn("rounded-lg border p-3", todo.tone === "warning" ? "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100" : "bg-card")}>
                <p className="font-semibold">{todo.title}</p>
                {todo.detail ? <p className="text-sm text-muted-foreground">{todo.detail}</p> : null}
                <Button type="button" variant="link" className="min-h-11 px-2" onClick={() => onOpenTab(todo.tab)}>{todo.actionLabel}</Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}
