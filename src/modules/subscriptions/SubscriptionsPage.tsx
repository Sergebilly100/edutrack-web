import { useEffect, useMemo, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Info, MoreHorizontal, Search } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import {
  CreateSubscriptionModal,
  RenewSubscriptionModal,
  SubscriptionStatusBadge,
} from "@/modules/subscriptions/components"
import {
  cancelSubscription,
  createSubscriptionParent,
  formatPaymentMethod,
  getParentSubscriptionDetails,
  getSmsFeatureSettings,
  listSubscriptionCreators,
  listSubscriptionParents,
  renewSubscriptionParent,
  updateParentSubscriptionContact,
  type RenewSubscriptionPayload,
  type SubscriptionListItem,
  type SubscriptionStatus,
} from "@/modules/subscriptions/subscriptions.api"
import { ALL_MONTHS, ContextualHelp, EmptyState, MonthPicker, OfflineGuard, PageLayout } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { cn } from "@/lib/utils"
import { ParentAccessResetDialog } from "@/modules/subscriptions/components/ParentAccessResetDialog"
import { useSchoolYearMonths } from "@/shared/hooks/useSchoolYearMonths"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useSubscriptionAvailability } from "./useSubscriptionAvailability"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { subscriptionsTourSteps } from "@/shared/lib/tour-steps"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"
import { userMessageOf } from "@/shared/api/api-error"
import { DaysRemaining, Kpi, Panel, ParentAvatar, RecapRow } from "@/modules/subscriptions/components/subscription-ui"
import { formatIvorianPhone, normalizeIvorianPhone, PHONE_CI_REGEX, toPhoneSearchTerm } from "@/shared/utils/phone"
import { PhoneInput } from "@/shared/components/PhoneInput"

const formatFcfa = (value: number) => `${new Intl.NumberFormat("fr-FR").format(value)} FCFA`
const EXPIRING_SOON_DAYS = 7
const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${value}T00:00:00.000Z`))

// Un abonnement n'est annulable que dans les 7 jours suivant la souscription
// (cf. règle backend CANCELLATION_WINDOW_CLOSED). Au-delà, l'annulation est refusée.
const CANCELLATION_WINDOW_DAYS = 7
const isWithinCancellationWindow = (createdAt: string | null | undefined): boolean => {
  if (!createdAt) return false
  const created = new Date(createdAt).getTime()
  if (Number.isNaN(created)) return false
  const ageDays = (Date.now() - created) / (24 * 60 * 60 * 1000)
  return ageDays < CANCELLATION_WINDOW_DAYS
}

type FilterStatus = "all" | SubscriptionStatus
const SUBSCRIPTIONS_PAGE_SIZE = 20
const toMonth = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
const monthLabel = (month: string) => {
  const [year, m] = month.split("-").map(Number)
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, (m ?? 1) - 1, 1))
  )
}

/** Abonnement encore actif (échéance du jour comprise) : se prolonge au lendemain de son échéance. */
const isExtendable = (latest: SubscriptionListItem["latest_subscription"]): boolean =>
  latest?.status === "active" && latest.ends_at >= todayInBusinessTimezone()

type SubscriptionActionsProps = {
  item: SubscriptionListItem
  canEdit: boolean
  canRenew: boolean
  canCreate: boolean
  canCancel: boolean
  canResetPassword: boolean
  onDetails: (item: SubscriptionListItem) => void
  onRenew: (item: SubscriptionListItem) => void
  onNewSubscription: (item: SubscriptionListItem) => void
  onEditContact: (item: SubscriptionListItem) => void
  onResetPassword: (item: SubscriptionListItem) => void
  onCancel: (item: SubscriptionListItem) => void
  compact?: boolean
}

function SubscriptionActions({
  item,
  canEdit,
  canRenew,
  canCreate,
  canCancel,
  canResetPassword,
  onDetails,
  onRenew,
  onNewSubscription,
  onEditContact,
  onResetPassword,
  onCancel,
  compact = false,
}: SubscriptionActionsProps) {
  const latest = item.latest_subscription
  // Même règle que le serveur (isParentAlertsRenewalEligible) : seul un abonnement échu et non annulé se renouvelle.
  // Un abonnement annulé ne se renouvelle pas : on en crée un nouveau (comme dans le dossier du parent).
  const canShowRenew = canRenew && Boolean(latest) && latest!.status !== "cancelled" && latest!.ends_at < todayInBusinessTimezone()
  // Décision du 06/12 : un abonnement encore actif se prolonge à tout moment (isParentAlertsExtensionEligible).
  const canShowExtend = canRenew && isExtendable(latest)
  const canShowNew = canCreate && latest?.status === "cancelled"
  const canShowCancel = canCancel && latest?.status === "active"
  const canEditContact = canEdit && latest?.status === "active"
  const hasMenuActions = canResetPassword || canEditContact || canShowCancel
  // Le nom accessible cite le parent : « Nouvel abonnement » seul se confondrait avec le bouton de l'en-tête.
  const primaryAction = canShowRenew
    ? { label: "Renouveler", ariaLabel: `Renouveler l'abonnement de ${item.full_name}`, run: () => onRenew(item) }
    : canShowExtend
      ? { label: "Prolonger", ariaLabel: `Prolonger l'abonnement de ${item.full_name}`, run: () => onRenew(item) }
      : canShowNew
      ? { label: "Nouvel abonnement", ariaLabel: `Nouvel abonnement pour ${item.full_name}`, run: () => onNewSubscription(item) }
      : null

  return (
    <div className={compact ? "grid grid-cols-[1fr_auto] gap-2" : "inline-flex items-center gap-2"}>

      <Button size="sm" variant="outline" className="min-h-10" onClick={() => onDetails(item)}>
        Voir dossier
      </Button>

      {primaryAction ? (
        <OfflineGuard>
          <Button size="sm" variant="outline" className={compact ? "order-last col-span-2 min-h-10" : "min-h-10"} aria-label={primaryAction.ariaLabel} onClick={primaryAction.run}>
            {primaryAction.label}
          </Button>
        </OfflineGuard>
      ) : null}

      {hasMenuActions && latest?.status !== "cancelled" && latest?.status !== "expired" ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={compact ? "w-10 min-h-10 px-0" : "px-2  min-h-10"}
              aria-label={`Actions pour ${item.full_name}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {canResetPassword ? (
              <OfflineGuard>
                <DropdownMenuItem
                  onClick={() => onResetPassword(item)}
                >
                  Réinitialiser l’accès
                </DropdownMenuItem>
              </OfflineGuard>
            ) : null}
            {canEditContact ? (
              <OfflineGuard>
                <DropdownMenuItem onClick={() => onEditContact(item)}>
                  Modifier téléphone/email
                </DropdownMenuItem>
              </OfflineGuard>
            ) : null}
            {canShowCancel ? (
              <>
                {(compact && canShowRenew) || canResetPassword || canEditContact ? <DropdownMenuSeparator /> : null}
                <OfflineGuard>
                  <DropdownMenuItem
                    onClick={() => onCancel(item)}
                    className="text-destructive focus:text-destructive"
                  >
                    Annuler l'abonnement
                  </DropdownMenuItem>
                </OfflineGuard>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}

export default function SubscriptionsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissions()
  const studentLabels = useStudentLabels()

  const schoolYear = useSchoolYearMonths()

  const [status, setStatus] = useState<FilterStatus>("all")
  const [search, setSearch] = useState("")
  const [month, setMonth] = useState(ALL_MONTHS)
  const [page, setPage] = useState(1)

  // Recale le mois sélectionné dans les bornes de l'année scolaire une fois la config chargée
  useEffect(() => {
    if (!schoolYear.bounds) return
    const today = toMonth(new Date())
    const clamp = (m: string) => {
      if (m === ALL_MONTHS) return m
      if (m < schoolYear.bounds!.minMonth) return schoolYear.bounds!.minMonth
      if (m > schoolYear.bounds!.maxMonth || m > today) return today < schoolYear.bounds!.maxMonth ? today : schoolYear.bounds!.maxMonth
      return m
    }
    setMonth((current) => clamp(current))
  }, [schoolYear.bounds])
  const [createdBy, setCreatedBy] = useState<string>("all")
  const [createOpen, setCreateOpen] = useState(false)
  const [createSearch, setCreateSearch] = useState("")
  const [renewTarget, setRenewTarget] = useState<SubscriptionListItem | null>(null)
  const availabilityQuery = useSubscriptionAvailability()
  const availability = availabilityQuery.data
  const canSubscribeNow = availability?.canSubscribe !== false
  const subscribeBlockedReason = availability && !availability.canSubscribe ? availability.message : null
  const [contactTarget, setContactTarget] = useState<SubscriptionListItem | null>(null)
  const [contactPhone, setContactPhone] = useState("")
  const [contactEmail, setContactEmail] = useState("")
  const [cancelTarget, setCancelTarget] = useState<SubscriptionListItem | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [detailsTarget, setDetailsTarget] = useState<SubscriptionListItem | null>(null)
  const [passwordResetTarget, setPasswordResetTarget] = useState<SubscriptionListItem | null>(null)

  const canCreate = hasPermission("subscriptions.create")
  const canEdit = hasPermission("subscriptions.edit")
  const canRenew = hasPermission("subscriptions.renew")
  const canCancel = hasPermission("subscriptions.cancel")
  const canResetPassword = hasPermission("subscriptions.password.reset")
  const tour = useTourGuide("subscriptions", true)

  const featureQuery = useQuery({
    queryKey: ["subscriptions", "feature-settings"],
    queryFn: getSmsFeatureSettings,
  })
  // La page Abonnements n'est pertinente que si l'école monétise les alertes parents
  // (même règle que le menu qui y mène et la section Paramètres "Service SMS Parents").
  const subscriptionsMonetized =
    featureQuery.data?.is_enabled === true &&
    featureQuery.data?.monetize_parent_alerts === true

  const creatorsQuery = useQuery({
    queryKey: ["subscriptions", "creators"],
    queryFn: listSubscriptionCreators,
    enabled: subscriptionsMonetized,
  })

  const parentsQuery = useQuery({
    queryKey: ["subscriptions", "parents", status, search, month, createdBy, page],
    queryFn: () =>
      listSubscriptionParents({
        page,
        limit: SUBSCRIPTIONS_PAGE_SIZE,
        status: status === "all" ? undefined : status,
        search: toPhoneSearchTerm(search.trim()) || undefined,
        month: month === ALL_MONTHS ? undefined : month,
        created_by: createdBy === "all" ? undefined : createdBy,
      }),
    refetchInterval: 0,
    enabled: subscriptionsMonetized,
    // Changement de filtre, de mois, de recherche ou de page : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData,
  })
  // Vrai tant que la liste affichée correspond aux anciens filtres : aucune action ne doit viser ces lignes.
  const isListSwitching = parentsQuery.isPlaceholderData
  const whenListReady = <T,>(action: (value: T) => void) => (value: T) => {
    if (isListSwitching) return
    action(value)
  }
  const detailsQuery = useQuery({
    queryKey: ["subscriptions", "details", detailsTarget?.parent_id],
    queryFn: () => getParentSubscriptionDetails(detailsTarget!.parent_id),
    enabled: Boolean(detailsTarget?.parent_id),
  })

  const createMutation = useMutation({
    mutationFn: createSubscriptionParent,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "parents"] })
      toast({
        title: "Abonnement créé",
        description: "Le parent peut maintenant se connecter au portail avec ses identifiants.",
      })
    },
  })

  const renewMutation = useMutation({
    mutationFn: ({ parentId, payload }: { parentId: string; payload: RenewSubscriptionPayload }) =>
      renewSubscriptionParent(parentId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "parents"] })
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "renewal-preview"] })
      toast({
        title: "Abonnement prolongé",
        description: "L'accès parent reste actif pour la nouvelle période.",
      })
    },
  })

  const cancelMutation = useMutation({
    mutationFn: ({ parentId, subscriptionId, reason }: { parentId: string; subscriptionId: string; reason: string }) =>
      cancelSubscription(parentId, subscriptionId, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "parents"] })
      toast({
        title: "Abonnement annulé",
        description: "L'accès parent est maintenant désactivé pour cette souscription.",
      })
      setCancelTarget(null)
      setCancelReason("")
    },
    onError: (error) => {
      toast({
        title: "Annulation impossible",
        description: userMessageOf(error, "Une erreur est survenue."),
        variant: "destructive",
      })
    },
  })

  const updateContactMutation = useMutation({
    mutationFn: ({ parentId, phone, email }: { parentId: string; phone: string; email: string | null }) =>
      updateParentSubscriptionContact(parentId, { phone, email }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "parents"] })
      await queryClient.invalidateQueries({ queryKey: ["subscriptions", "details"] })
      toast({
        title: "Contact parent modifié",
        description: "Le nouveau téléphone et l'email sont utilisés pour l'abonnement actif.",
      })
      setContactTarget(null)
    },
  })

  // Abonnement annulé : un nouvel abonnement est créé pour ce parent, comme depuis son dossier.
  const openNewSubscriptionFor = (item: SubscriptionListItem) => {
    setCreateSearch(formatIvorianPhone(item.phone))
    setCreateOpen(true)
  }

  const openContactEditor = (item: SubscriptionListItem) => {
    setContactTarget(item)
    setContactPhone(normalizeIvorianPhone(item.phone))
    setContactEmail(item.email ?? "")
  }

  const items = parentsQuery.data?.data ?? []
  const pagination = parentsQuery.data?.pagination
  const totalItems = pagination?.total ?? items.length
  const totalPages = Math.max(1, pagination?.totalPages ?? 1)
  const pageStart = totalItems === 0 ? 0 : ((pagination?.page ?? page) - 1) * (pagination?.limit ?? SUBSCRIPTIONS_PAGE_SIZE) + 1
  const pageEnd = Math.min((pagination?.page ?? page) * (pagination?.limit ?? SUBSCRIPTIONS_PAGE_SIZE), totalItems)

  const watchCount = items.filter((item) => {
    const latest = item.latest_subscription
    if (!latest || latest.status === "cancelled") return false
    return latest.status === "expired" || (latest.days_remaining !== null && latest.days_remaining <= EXPIRING_SOON_DAYS)
  }).length
  const activeCount = parentsQuery.data?.data.filter((item) => item.latest_subscription?.status === "active").length ?? 0
  const monthSubscriptionsCount = useMemo(
    () => (month === ALL_MONTHS ? items.length : items.filter((item) => item.latest_subscription?.created_at?.startsWith(month)).length),
    [items, month]
  )

  useEffect(() => {
    setPage(1)
  }, [createdBy, month, search, status])

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages))
  }, [totalPages])

  if (featureQuery.isLoading) {
    return <PageLayout title="Abonnements parents">Chargement…</PageLayout>
  }

  if (!subscriptionsMonetized) {
    return (
      <PageLayout title="Abonnements parents">
        <EmptyState
          title="Fonctionnalité non activée"
          message="Le suivi des abonnements parents dépend de la monétisation des alertes SMS Parents. Demandez l'activation à IvoirEdu, puis définissez le tarif dans Paramètres école."
        />
      </PageLayout>
    )
  }

  return (
    <>
      <TourGuide
        steps={subscriptionsTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
    <PageLayout
      title="Abonnements parents"
      subtitle={`(${activeCount} actifs affichés)`}
      actions={
        <div className="flex flex-wrap gap-2">
          
          {canCreate ? (
            <OfflineGuard>
              <Button type="button" className="h-10 w-full sm:w-auto" onClick={() => setCreateOpen(true)} data-tour="subscriptions-add-btn"
                disabled={!canSubscribeNow} aria-describedby={subscribeBlockedReason ? "subscribe-blocked-reason" : undefined}>
                Nouvel abonnement
              </Button>
            </OfflineGuard>
          ) : null}
        </div>
      }
    >
      {subscribeBlockedReason ? (
        <Alert id="subscribe-blocked-reason">
          <AlertDescription>
            {subscribeBlockedReason} Les abonnements existants ne sont pas modifiés.
          </AlertDescription>
        </Alert>
      ) : null}
      <section aria-label="Filtres" className="rounded-lg border bg-card p-4 sm:p-5" data-tour="subscriptions-filters">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <div className="space-y-2">
            <Label className="text-sm">État de l'accès</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as FilterStatus)}>
              <SelectTrigger className="min-h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                <SelectItem value="active">Actif</SelectItem>
                <SelectItem value="expired">Expiré</SelectItem>
                <SelectItem value="cancelled">Annulé</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Mois de souscription</Label>
            <MonthPicker
              value={month}
              onChange={setMonth}
              months={schoolYear.monthsInYear}
              allLabel="Tous les mois"
              className="min-h-10"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Créé par</Label>
            <Select value={createdBy} onValueChange={setCreatedBy}>
              <SelectTrigger className="min-h-10">
                <SelectValue placeholder="Tous" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                {(creatorsQuery.data ?? []).map((creator) => (
                  <SelectItem key={creator.id} value={creator.id}>
                    {creator.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 md:col-span-3">
            <Label htmlFor="subscriptions-search" className="text-sm">Retrouver un parent</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="subscriptions-search"
                className="min-h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nom du parent ou téléphone"
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Indicateurs" className={cn("grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4", busyZoneClass(isListSwitching))} aria-busy={isListSwitching} data-tour="subscriptions-stats">
        <Kpi label="Actifs affichés" value={activeCount} hint="Accès parent ouvert" tone={activeCount > 0 ? "success" : undefined} />
        <Kpi label="Parents inscrits" value={totalItems} hint="Selon les filtres" />
        <Kpi label="À surveiller" value={watchCount} hint={`Échus ou expirant sous ${EXPIRING_SOON_DAYS} jours`} tone={watchCount > 0 ? "warning" : undefined} />
        <Kpi label="Souscriptions affichées" value={monthSubscriptionsCount} hint={month === ALL_MONTHS ? "Tous les mois" : monthLabel(month)} />
      </section>

      <section className={cn("space-y-3 md:hidden", busyZoneClass(isListSwitching))} aria-busy={isListSwitching}>
        {items.map((item) => {
          const latest = item.latest_subscription
          return (
            <article key={item.parent_id} className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex items-start gap-3">
                <ParentAvatar name={item.full_name} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm">{item.full_name}</p>
                  <p className="text-xs text-muted-foreground">{formatIvorianPhone(item.phone)}</p>
                </div>
                {latest ? <SubscriptionStatusBadge status={latest.status} ends_at={latest.ends_at} /> : <Badge variant="outline">Sans abonnement</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{`${item.students.length} ${studentLabels.pluralLower}`}</span>
                {latest?.ends_at ? <span>{`Expire le ${formatDate(latest.ends_at)}`}</span> : null}
                {latest && latest.status === "active" ? <DaysRemaining days={latest.days_remaining} /> : null}
              </div>
              <SubscriptionActions
                item={item}
                canEdit={canEdit}
                canRenew={canRenew && canSubscribeNow}
                canCreate={canCreate && canSubscribeNow}
                canCancel={canCancel}
                canResetPassword={canResetPassword}
                onDetails={whenListReady(setDetailsTarget)}
                onRenew={whenListReady(setRenewTarget)}
                onNewSubscription={whenListReady(openNewSubscriptionFor)}
                onEditContact={whenListReady(openContactEditor)}
                onResetPassword={whenListReady(setPasswordResetTarget)}
                onCancel={whenListReady(setCancelTarget)}
                compact
              />
            </article>
          )
        })}
      </section>

      {parentsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Recherche des abonnements parents…</p>
      ) : null}
      {parentsQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Impossible de charger les abonnements parents. Vérifiez la connexion, puis réessayez.</AlertDescription>
        </Alert>
      ) : null}

      <section className={cn("hidden overflow-x-auto rounded-lg border bg-card md:block", busyZoneClass(isListSwitching))} aria-busy={isListSwitching} data-tour="subscriptions-table">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Parent</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Date abonnement</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">{studentLabels.plural}</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Durée</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Montant</th>
              <th data-tour="subscriptions-status-col" className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Statut</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Expire le</th>
              <th className="px-4 py-3 text-left text-xs uppercase tracking-wide text-muted-foreground">Jours restants</th>
              <th data-tour="subscriptions-actions-col" className="px-4 py-3 text-right text-xs uppercase tracking-wide text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const latest = item.latest_subscription
              return (
                <tr key={item.parent_id} className="border-t transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ParentAvatar name={item.full_name} />
                      <div className="min-w-0">
                        <p className="font-bold">{item.full_name}</p>
                        <p className="text-xs text-muted-foreground">{formatIvorianPhone(item.phone)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{latest?.created_at ? formatDate(latest.created_at.slice(0, 10)) : "-"}</td>
                  <td className="px-4 py-3">{item.students.length}</td>
                  <td className="px-4 py-3">{latest?.duration_months ? `${latest.duration_months} mois` : "-"}</td>
                  <td className="px-4 py-3 tabular-nums">{latest?.total_amount_fcfa ? formatFcfa(latest.total_amount_fcfa) : "-"}</td>
                  <td className="px-4 py-3">{latest ? <SubscriptionStatusBadge status={latest.status} ends_at={latest.ends_at} /> : "-"}</td>
                  <td className="px-4 py-3">{latest?.ends_at ? formatDate(latest.ends_at) : "-"}</td>
                  <td className="px-4 py-3">
                    {latest && latest.status !== "cancelled" && latest.status !== "expired"
                      ? <DaysRemaining days={latest.days_remaining} />
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <SubscriptionActions
                      item={item}
                      canEdit={canEdit}
                      canRenew={canRenew && canSubscribeNow}
                      canCreate={canCreate && canSubscribeNow}
                      canCancel={canCancel}
                      canResetPassword={canResetPassword}
                      onDetails={whenListReady(setDetailsTarget)}
                      onRenew={whenListReady(setRenewTarget)}
                      onNewSubscription={whenListReady(openNewSubscriptionFor)}
                      onEditContact={whenListReady(openContactEditor)}
                      onResetPassword={whenListReady(setPasswordResetTarget)}
                      onCancel={whenListReady(setCancelTarget)}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      {totalItems > SUBSCRIPTIONS_PAGE_SIZE ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Affichant {pageStart}-{pageEnd} sur {totalItems} parents
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || parentsQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Précédent
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages || parentsQuery.isFetching}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Suivant
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 && !parentsQuery.isLoading ? (
        <div className="space-y-3">
          <EmptyState
            title="Aucun parent trouvé"
            message="Aucune souscription ne correspond à cette recherche. Essayez un autre mois, un autre statut, ou créez un abonnement parent."
            action={canCreate && canSubscribeNow ? { label: "Créer un abonnement", onClick: () => setCreateOpen(true) } : undefined}
          />
          <ContextualHelp title="À vérifier">
            Changez le mois ou l'état de l'accès, puis relancez la recherche. Si la liste reste vide, créez un abonnement parent depuis le bouton en haut de page.
          </ContextualHelp>
        </div>
      ) : null}

      <CreateSubscriptionModal
        maxDurationMonths={availability?.canSubscribe ? availability.remainingMonths : undefined}
        schoolYearLabel={availability?.canSubscribe ? availability.schoolYearLabel : undefined}
        schoolYearEndDate={availability?.canSubscribe ? availability.schoolYearEndDate : undefined}
        initialParentSearch={createSearch}
        onRenew={canRenew && canSubscribeNow ? (parent) => {
          const sub = parent.subscription
          setRenewTarget({
            parent_id: sub?.parent_id ?? "", full_name: parent.full_name, phone: parent.phone, email: parent.email,
            access_sent_at: null, created_by: null, created_by_name: null,
            latest_subscription: sub ? {
              id: sub.id, status: "expired", starts_at: sub.ends_at ?? "", ends_at: sub.ends_at ?? todayInBusinessTimezone(), created_at: null,
              duration_months: null, total_amount_fcfa: null, monthly_amount_fcfa: null,
              expires_soon: false, days_remaining: 0, created_by: null, created_by_name: null,
            } : null,
            students: parent.students.map((student) => ({ id: student.id, full_name: student.full_name })),
          })
        } : undefined}
        onViewExisting={(parent) => {
          setCreateOpen(false)
          const parentId = parent.subscription?.parent_id
          if (parentId) {
            // Le dossier se charge par parent : il s'ouvre même si le mois ou le créateur filtrés dans la liste l'excluent.
            setDetailsTarget({
              parent_id: parentId, full_name: parent.full_name, phone: parent.phone, email: parent.email,
              access_sent_at: null, created_by: null, created_by_name: null, latest_subscription: null, students: [],
            })
            return
          }
          setStatus("all"); setCreatedBy("all"); setSearch(formatIvorianPhone(parent.phone))
        }}
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) setCreateSearch("")
        }}
        smsUnitPriceFcfa={featureQuery.data?.sms_unit_price_fcfa ?? 0}
        onSubmit={async (payload) => createMutation.mutateAsync(payload)}
      />

      <RenewSubscriptionModal
        parentId={renewTarget?.parent_id}
        mode={isExtendable(renewTarget?.latest_subscription ?? null) ? "extend" : "renew"}
        maxDurationMonths={availability?.canSubscribe ? availability.remainingMonths : undefined}
        schoolYearEndDate={availability?.canSubscribe ? availability.schoolYearEndDate : undefined}
        schoolYearLabel={availability?.canSubscribe ? availability.schoolYearLabel : undefined}
        open={Boolean(renewTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRenewTarget(null)
          }
        }}
        parentFullName={renewTarget?.full_name ?? ""}
        studentsCount={renewTarget?.students.length ?? 0}
        currentEndsAt={renewTarget?.latest_subscription?.ends_at ?? todayInBusinessTimezone()}
        unitPriceFcfa={featureQuery.data?.sms_unit_price_fcfa ?? 0}
        isSubmitting={renewMutation.isPending}
        onSubmit={async (payload) => {
          if (!renewTarget) {
            return
          }
          await renewMutation.mutateAsync({ parentId: renewTarget.parent_id, payload })
          setRenewTarget(null)
        }}
      />

      <AlertDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null)
            setCancelReason("")
          }
        }}
      >
        <AlertDialogContent>
          {(() => {
            const cancellable = isWithinCancellationWindow(cancelTarget?.latest_subscription?.created_at)
            return (
              <>
                <AlertDialogHeader>
                  <AlertDialogTitle>Annuler l'abonnement de {cancelTarget?.full_name ?? "ce parent"} ?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {cancellable
                      ? "Le parent sera remboursé intégralement et perdra l'accès au suivi de ses enfants pour cette souscription. Vous pourrez créer un nouvel abonnement ensuite."
                      : `L'annulation n'est possible que dans les ${CANCELLATION_WINDOW_DAYS} jours suivant la souscription. Ce délai est dépassé : l'abonnement ne peut plus être annulé.`}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                {cancellable ? (
                  <div className="space-y-2">
                    <Label htmlFor="cancel-reason">Motif de l'annulation (obligatoire)</Label>
                    <Textarea
                      id="cancel-reason"
                      value={cancelReason}
                      onChange={(event) => setCancelReason(event.target.value)}
                      placeholder="Ex : erreur de saisie, doublon de souscription…"
                      maxLength={500}
                      rows={3}
                    />
                  </div>
                ) : null}
                <AlertDialogFooter>
                  <AlertDialogCancel>{cancellable ? "Garder l'abonnement actif" : "Fermer"}</AlertDialogCancel>
                  {cancellable ? (
                    <AlertDialogAction
                      disabled={cancelReason.trim().length === 0 || cancelMutation.isPending}
                      onClick={(event) => {
                        const item = cancelTarget
                        const subscription = item?.latest_subscription
                        if (!item || !subscription || cancelReason.trim().length === 0) {
                          event.preventDefault()
                          return
                        }
                        cancelMutation.mutate({
                          parentId: item.parent_id,
                          subscriptionId: subscription.id,
                          reason: cancelReason.trim(),
                        })
                      }}
                    >
                      {cancelMutation.isPending ? "Annulation…" : "Annuler l'abonnement"}
                    </AlertDialogAction>
                  ) : null}
                </AlertDialogFooter>
              </>
            )
          })()}
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(contactTarget)} onOpenChange={(open) => !open && setContactTarget(null)}>
        <DialogContent className="rounded-lg sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Modifier le contact parent</DialogTitle>
            <DialogDescription>
              Action disponible uniquement sur un abonnement actif.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="parent-contact-phone" className="block text-sm">Téléphone</Label>
              <PhoneInput
                id="parent-contact-phone"
                className="h-10"
                value={contactPhone}
                onValueChange={setContactPhone}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="parent-contact-email" className="block text-sm">Email</Label>
              <Input
                id="parent-contact-email"
                className="h-10"
                type="email"
                value={contactEmail}
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="parent@example.com"
              />
            </div>
            {updateContactMutation.isError ? (
              <Alert variant="destructive">
                <AlertDescription>
                  {updateContactMutation.error instanceof Error
                    ? updateContactMutation.error.message
                    : "Impossible de modifier le contact parent."}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-10" onClick={() => setContactTarget(null)}>
                Annuler
              </Button>
              <Button
                type="button"
                className="min-h-10"
                disabled={
                  updateContactMutation.isPending ||
                  !PHONE_CI_REGEX.test(contactPhone.trim()) ||
                  (contactEmail.trim().length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()))
                }
                onClick={() => {
                  if (!contactTarget) return
                  updateContactMutation.mutate({
                    parentId: contactTarget.parent_id,
                    phone: contactPhone.trim(),
                    email: contactEmail.trim() || null,
                  })
                }}
              >
                Enregistrer
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {passwordResetTarget ? (
        <ParentAccessResetDialog parent={passwordResetTarget} onClose={() => setPasswordResetTarget(null)} />
      ) : null}

      <Dialog open={Boolean(detailsTarget)} onOpenChange={(open) => !open && setDetailsTarget(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-lg sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Dossier abonnement parent</DialogTitle>
            <DialogDescription>
              {detailsTarget?.full_name} · {formatIvorianPhone(detailsTarget?.phone)}
            </DialogDescription>
          </DialogHeader>
          {detailsQuery.isLoading ? <p className="text-sm text-muted-foreground">Chargement du dossier parent…</p> : null}
          {detailsQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>Impossible de charger ce dossier parent. Fermez la fenêtre, puis réessayez.</AlertDescription>
            </Alert>
          ) : null}
          {detailsQuery.data ? (
            <div className="space-y-4">
              <section aria-labelledby="dossier-resume" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <h3 id="dossier-resume" className="sr-only">Résumé</h3>
                <Kpi
                  label="Abonnements actifs"
                  value={detailsQuery.data.subscriptions.filter((subscription) => subscription.status === "active").length}
                  tone="success"
                />
                <Kpi label="Total souscriptions" value={detailsQuery.data.subscriptions.length} />
                <Kpi
                  label="Montant cumulé"
                  value={formatFcfa(detailsQuery.data.subscriptions.reduce((acc, subscription) => acc + subscription.total_amount_fcfa, 0))}
                />
              </section>
              {(() => {
                // Dernier abonnement du parent (le plus tardif) : proposé au renouvellement quand il a expiré
                // (le serveur refuse de renouveler un abonnement annulé : un nouvel abonnement est alors créé).
                const today = todayInBusinessTimezone()
                const hasCoverage = detailsQuery.data.subscriptions.some((subscription) => subscription.status === "active" && subscription.ends_at >= today)
                const last = [...detailsQuery.data.subscriptions].sort((x, y) => (x.ends_at < y.ends_at ? 1 : -1))[0]
                if (!last || hasCoverage) return null
                const isCancelled = last.status === "cancelled"
                if (isCancelled ? !(canCreate && canSubscribeNow) : !(canRenew && canSubscribeNow)) return null
                const { parent } = detailsQuery.data
                return (
                  <Alert>
                    <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <span>
                        {isCancelled
                          ? "Cet abonnement a été annulé. Créez un nouvel abonnement pour rouvrir l'accès du parent."
                          : `Cet abonnement a expiré le ${formatDate(last.ends_at)}. Renouvelez-le pour rouvrir l'accès du parent.`}
                      </span>
                      <OfflineGuard>
                        <Button
                          type="button"
                          className="min-h-10 sm:w-auto"
                          onClick={() => {
                            setDetailsTarget(null)
                            if (isCancelled) {
                              setCreateSearch(formatIvorianPhone(parent.phone))
                              setCreateOpen(true)
                              return
                            }
                            setRenewTarget({
                              parent_id: parent.id, full_name: parent.full_name, phone: parent.phone, email: parent.email,
                              access_sent_at: null, created_by: null, created_by_name: null,
                              latest_subscription: {
                                id: last.id, status: "expired", starts_at: last.starts_at, ends_at: last.ends_at, created_at: last.created_at,
                                duration_months: last.duration_months, total_amount_fcfa: last.total_amount_fcfa, monthly_amount_fcfa: null,
                                expires_soon: false, days_remaining: 0, created_by: null, created_by_name: last.created_by_name,
                              },
                              students: last.students.map((student) => ({ id: student.id, full_name: student.full_name })),
                            })
                          }}
                        >
                          {isCancelled ? "Nouvel abonnement" : "Renouveler l'abonnement"}
                        </Button>
                      </OfflineGuard>
                    </AlertDescription>
                  </Alert>
                )
              })()}
              {detailsQuery.data.subscriptions.map((subscription) => (
                <Panel key={subscription.id} className="space-y-4">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SubscriptionStatusBadge status={subscription.status} ends_at={subscription.ends_at} />
                      <p className="text-xs text-muted-foreground">
                        Du {formatDate(subscription.starts_at)} au {formatDate(subscription.ends_at)}
                      </p>
                    </div>
                    <dl className="grid gap-x-6 md:grid-cols-2">
                      <RecapRow label="Durée">{subscription.duration_months} mois</RecapRow>
                      <RecapRow label="Montant total">{formatFcfa(subscription.total_amount_fcfa)}</RecapRow>
                      <RecapRow label="Date de souscription">{formatDate(subscription.created_at.slice(0, 10))}</RecapRow>
                      <RecapRow label="Créé par">{subscription.created_by_name ?? "-"}</RecapRow>
                      <RecapRow label="Paiements enregistrés">{subscription.payments.length}</RecapRow>
                    </dl>
                    {subscription.status === "cancelled" ? (
                      <Alert>
                        <AlertDescription>
                          Annulé le {subscription.cancelled_at ? new Date(subscription.cancelled_at).toLocaleString("fr-FR") : "-"} par {subscription.cancelled_by_name ?? "Inconnu"}.
                        </AlertDescription>
                      </Alert>
                    ) : null}
                    <div>
                      <p className="mb-2 text-sm">{`${studentLabels.plural} rattachés`}</p>
                      <div className="space-y-2">
                        {subscription.students.map((student) => (
                          <div key={student.id} className="rounded-md bg-muted/40 p-3 text-xs">
                            <p className="font-medium">{student.full_name}</p>
                            <p className="text-muted-foreground">
                              Classe: {student.class_name ?? "-"} · Matricule: {student.registration_number ?? "-"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                    {subscription.payments.length > 0 ? (
                      <div>
                        <p className="mb-2 text-sm">Historique paiements</p>
                        <div className="space-y-2">
                          {subscription.payments.map((payment) => (
                            <div key={payment.id} className="rounded-md border border-border p-3 text-xs">
                              <p className="font-medium">{formatFcfa(payment.amount_fcfa)}</p>
                              <p className="text-muted-foreground">
                                {formatPaymentMethod(payment.payment_method)} · {new Date(payment.paid_at).toLocaleString("fr-FR")}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </Panel>
              ))}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageLayout>
    </>
  )
}
