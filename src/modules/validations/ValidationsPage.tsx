import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { useEffect, useMemo, useState, type ReactNode } from "react"

import { useDebounce } from "@/shared/hooks/useDebounce"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CircleX, Clock, History, Info, TriangleAlert } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { useBulkSelection } from "@/shared/hooks/useBulkSelection"
import { BulkActionsBar, type BulkValidateAction as BulkBarAction } from "./components/BulkActionsBar"
import { PageHeader, HEADER_CONTROL_HEIGHT } from "@/shared/components/PageHeader"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { useSchoolPlan } from "@/shared/hooks/useSchoolPlan"
import { validationsTourSteps } from "@/shared/lib/tour-steps"
import { useAuthStore } from "@/shared/store/auth.store"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useToast } from "@/components/ui/use-toast"
import { OfflineIndicator, QueryErrorState } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import {
  OfflineMutationQueuedError,
  useOfflineMutation,
} from "@/shared/hooks/useOfflineMutation"
import { getCurrentMonth, getRecentMonthOptions, formatMonthLabel } from "@/shared/utils/month"
import { withMatricule } from "@/shared/utils/person-name"
import {
  applyEndScanAction,
  approveValidation,
  bulkValidate,
  bulkWarnEndScans,
  cancelEndScanSanction,
  cancelValidationDecision,
  fetchMissingEndScans,
  fetchValidationHistory,
  getPendingValidations,
  rejectValidation,
  type EndScanAction,
  type MissingEndScanSession,
  type MissingEndScanTeacher,
  type PendingValidationItem,
  type TeacherContractType,
  type ValidationHistoryItem,
} from "./validations.api"
import {
  approveHoursImpact,
  approvePresenceImpact,
  formatDate,
  formatFcfa,
  formatMinutes,
  formatTime,
  getEndScanStatus,
  isPermanentTeacher,
  resolveGpsFilter,
  resolveShortHoursFilter,
  sanctionToastDescription,
  teacherMessageHint,
  warnToastDescription,
  type EndScanStatus,
  type GpsHistoryFilter,
  type ShortHoursHistoryFilter,
} from "./validations.helpers"
import {
  ValidationsInfoBox as InfoBox,
  ValidationsLoadingRows as LoadingRows,
} from "./components/ValidationsLoadingRows"
import {
  ValidationsCompactEmpty,
  ValidationsTabCount,
  ValidationsViewSwitch,
  type ValidationsView,
} from "./components/ValidationsViews"
import {
  EndScanStatusBadge,
  HistoryStatusBadge,
  ContractBadge,
  KindBadges,
} from "./components/ValidationsBadges"

type ApproveShortHoursTarget = {
  item: PendingValidationItem
  validatedHours?: number
  label: string
}

type EndScanActionTarget = {
  session: MissingEndScanSession
  teacher: MissingEndScanTeacher
  action: EndScanAction
}

type CancelSanctionTarget = {
  session: MissingEndScanSession
  teacher: MissingEndScanTeacher
}

type BulkWarnTarget =
  | { scope: "all" }
  | { scope: "teacher"; teacherId: string; teacherName: string; teacherMatricule: string | null }

const isEligibleSession = (session: MissingEndScanSession): boolean =>
  session.endScanAction === null || session.endScanActionCancelledAt !== null

// Liste tronquée (vue « tous les mois ») : on s'appuie sur les compteurs complets du serveur.
const countEligibleSessions = (teacher: MissingEndScanTeacher): number =>
  teacher.sessionsTruncated
    ? Math.max(0, teacher.missingEndScanCount - teacher.warningCount - teacher.sanctionCount)
    : teacher.sessions.filter(isEligibleSession).length

const PENDING_LIMIT = 20

// Le panneau d'onglet ne porte pas d'anneau de focus : le focus clavier reste visible sur les onglets et les contrôles.
const PANEL_CLASS = "space-y-4 focus-visible:ring-0 focus-visible:ring-offset-0"

// Garde défensive : un item provenant d'un cache stale (avant le déploiement
// du backend multi-critères) peut ne pas avoir `kinds`. On retombe sur [kind].
const safeKinds = (item: PendingValidationItem): typeof item.kinds =>
  Array.isArray(item.kinds) && item.kinds.length > 0 ? item.kinds : [item.kind]

const normalizeTeacherSearch = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")

export default function ValidationsPage() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { smsEnabled } = useSchoolPlan()
  const [approveTarget, setApproveTarget] = useState<PendingValidationItem | null>(null)
  const [approveShortHoursTarget, setApproveShortHoursTarget] = useState<ApproveShortHoursTarget | null>(null)
  const [rejectTarget, setRejectTarget] = useState<PendingValidationItem | null>(null)
  const [rejectReason, setRejectReason] = useState("")

  // Tour guidé
  const validationsUser = useAuthStore((s) => s.user)
  const isDirectorValidations = validationsUser?.role === "director"
  const tour = useTourGuide("validations", isDirectorValidations)

  // Bulk selection state (Heures courtes tab)
  const bulkSelection = useBulkSelection<string>()
  const [shortHoursPage, setShortHoursPage] = useState(1)
  const [gpsPage, setGpsPage] = useState(1)

  // Escape annule la sélection bulk active
  useEffect(() => {
    if (bulkSelection.selectedCount === 0) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") bulkSelection.clearSelection()
    }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [bulkSelection])

  // End-scan tab state
  const [endScanMonth, setEndScanMonth] = useState<string>("all_months")
  const [expandedTeacher, setExpandedTeacher] = useState<string | null>(null)
  const [endScanActionTarget, setEndScanActionTarget] = useState<EndScanActionTarget | null>(null)
  /**
   * Sur "Tolérer avec avertissement", le directeur peut choisir entre :
   * - "planned" → créditer les heures pleines du créneau (statu quo)
   * - "estimated" → créditer la durée max possible (end_time − checked_in_at)
   * Pré-sélectionné à "estimated" si likelyShortHours, sinon "planned".
   */
  const [warnedHoursChoice, setWarnedHoursChoice] = useState<"planned" | "estimated">("planned")
  const [cancelSanctionTarget, setCancelSanctionTarget] = useState<CancelSanctionTarget | null>(null)
  const [cancelSanctionReason, setCancelSanctionReason] = useState("")
  // Annulation d'une décision déjà prise (historique) : une décision est définitive, sa correction passe par ce geste.
  const [cancelDecisionTarget, setCancelDecisionTarget] = useState<ValidationHistoryItem | null>(null)
  const [cancelDecisionReason, setCancelDecisionReason] = useState("")
  const { hasPermission } = usePermissions()
  const canCancelDecision = hasPermission("validations.reject")
  const [bulkWarnTarget, setBulkWarnTarget] = useState<BulkWarnTarget | null>(null)
  const [endScanStatusFilter, setEndScanStatusFilter] = useState<"all" | EndScanStatus>("all")
  // Vue affichée dans chaque onglet : « À traiter » ou « Historique ».
  const [hoursView, setHoursView] = useState<ValidationsView>("todo")
  const [endScanView, setEndScanView] = useState<ValidationsView>("todo")
  const [gpsView, setGpsView] = useState<ValidationsView>("todo")
  const endScanMonthOptions = useMemo(() => getRecentMonthOptions(getCurrentMonth(), 12), [])

  // Recherche locale sur la liste en attente déjà chargée, afin de conserver les
  // actions de validation et la sélection groupée sur les mêmes identifiants.
  const [shortHoursSearch, setShortHoursSearch] = useState("")

  // History state (filtres communs : mois, recherche, pagination ; statut séparé par onglet)
  const [historyMonth, setHistoryMonth] = useState<string>("all_months")
  const [shortHoursFilter, setShortHoursFilter] = useState<ShortHoursHistoryFilter>("all")
  const [gpsFilter, setGpsFilter] = useState<GpsHistoryFilter>("all")
  const [historySearch, setHistorySearch] = useState("")
  // F2-U8-10 : une requête par pause de frappe (300 ms), pas une par lettre.
  const debouncedHistorySearch = useDebounce(historySearch, 300)
  const [historyPage, setHistoryPage] = useState(1)
  const historyMonthOptions = useMemo(() => getRecentMonthOptions(getCurrentMonth(), 12), [])
  const HISTORY_LIMIT = 20

  const pendingQuery = useQuery({
    queryKey: ["validations", "pending"],
    queryFn: getPendingValidations,
    staleTime: 30_000,
  })

  const groups = pendingQuery.data ?? { gps_suspicious: [], short_hours: [] }
  const total = groups.gps_suspicious.length + groups.short_hours.length
  const normalizedShortHoursSearch = normalizeTeacherSearch(shortHoursSearch.trim())
  const filteredShortHours = useMemo(
    () => groups.short_hours.filter((item) =>
      normalizeTeacherSearch(withMatricule(item.teacherName, item.teacherMatricule)).includes(normalizedShortHoursSearch)
    ),
    [groups.short_hours, normalizedShortHoursSearch]
  )
  const shortHoursTotalPages = Math.max(1, Math.ceil(filteredShortHours.length / PENDING_LIMIT))
  const gpsTotalPages = Math.max(1, Math.ceil(groups.gps_suspicious.length / PENDING_LIMIT))
  const shortHoursPageItems = useMemo(
    () =>
      filteredShortHours.slice(
        (shortHoursPage - 1) * PENDING_LIMIT,
        shortHoursPage * PENDING_LIMIT
      ),
    [filteredShortHours, shortHoursPage]
  )
  const gpsPageItems = useMemo(
    () =>
      groups.gps_suspicious.slice(
        (gpsPage - 1) * PENDING_LIMIT,
        gpsPage * PENDING_LIMIT
      ),
    [groups.gps_suspicious, gpsPage]
  )

  useEffect(() => {
    setShortHoursPage((current) => Math.min(current, shortHoursTotalPages))
  }, [shortHoursTotalPages])

  useEffect(() => {
    setGpsPage((current) => Math.min(current, gpsTotalPages))
  }, [gpsTotalPages])

  const invalidateQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["validations"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["salaries"] }),
    ])
  }

  const approveMutation = useOfflineMutation<void, { attendanceId: string; validatedHours?: number }>(
    approveValidation,
    {
      queueKey: "validation-approve",
      onSync: () => {
        void invalidateQueries()
        toast({ title: "Validation synchronisée", description: "Heures mises à jour côté serveur." })
      },
    }
  )

  const rejectMutation = useOfflineMutation<void, { attendanceId: string; reason: string }>(
    rejectValidation,
    {
      queueKey: "validation-reject",
      onSync: () => {
        void invalidateQueries()
        toast({ title: "Refus synchronisé", description: "Le professeur sera notifié." })
      },
    }
  )

  const bulkMutation = useMutation({
    mutationFn: bulkValidate,
    onSuccess: async (data) => {
      bulkSelection.clearSelection()
      await invalidateQueries()
      if (data.failed === 0) {
        toast({
          title: `${data.success} présence(s) validée(s)`,
          description: "Les heures effectuées sont à jour ; les salaires des vacataires sont recalculés.",
        })
      } else {
        toast({
          title: `${data.success} réussi(es), ${data.failed} échec(s)`,
          description: "Certaines présences n'ont pas pu être traitées.",
          variant: "destructive",
        })
      }
    },
  })

  const runApprove = async (variables: { attendanceId: string; validatedHours?: number }) => {
    try {
      await approveMutation.mutateAsync(variables)
      setApproveTarget(null)
      await invalidateQueries()
      toast({ title: "Validation enregistrée", description: "Les heures ont été mises à jour." })
    } catch (error) {
      if (error instanceof OfflineMutationQueuedError) {
        setApproveTarget(null)
        toast({
          title: "Validation en attente",
          description: "L'action sera envoyée dès le retour du réseau.",
        })
      }
    }
  }

  const runReject = async (variables: { attendanceId: string; reason: string }) => {
    try {
      await rejectMutation.mutateAsync(variables)
      setRejectTarget(null)
      setRejectReason("")
      await invalidateQueries()
      toast({ title: "Présence refusée", description: "Le professeur sera notifié." })
    } catch (error) {
      if (error instanceof OfflineMutationQueuedError) {
        setRejectTarget(null)
        setRejectReason("")
        toast({
          title: "Refus en attente",
          description: "L'action sera envoyée dès le retour du réseau.",
        })
      }
    }
  }

  // End-scan queries/mutations
  const endScanQuery = useQuery({
    queryKey: ["validations", "missing-end-scans", endScanMonth],
    queryFn: () => fetchMissingEndScans(endScanMonth === "all_months" ? undefined : endScanMonth),
    staleTime: 60_000,
    // Changement de mois : on garde la liste précédente (atténuée). Aucune action ne doit la viser (voir isEndScanSwitching).
    placeholderData: keepPreviousData,
  })
  const isEndScanSwitching = endScanQuery.isPlaceholderData

  const warnMutation = useMutation({
    mutationFn: (teacherIds: string[]) => bulkWarnEndScans(
      teacherIds,
      endScanMonth === "all_months" ? undefined : endScanMonth
    ),
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["validations", "missing-end-scans"] }),
        queryClient.invalidateQueries({ queryKey: ["salaries"] }),
      ])
      if (data.warnedCount === 0) {
        toast({
          title: "Aucun cours à tolérer",
          description: "Les sessions sélectionnées sont déjà traitées.",
        })
        return
      }
      toast({
        title: "Cours tolérés",
        description: `${data.warnedCount} cours toléré(s) sur ${data.teacherCount} professeur(s).`,
      })
    },
  })

  const endScanActionMutation = useMutation({
    mutationFn: (input: {
      attendanceId: string
      action: EndScanAction
      reason: string
      validatedHours?: number
      /** Sert seulement au texte de confirmation (non envoyé à l'API). */
      teacherType: TeacherContractType
    }) =>
      applyEndScanAction({
        attendanceId: input.attendanceId,
        action: input.action,
        reason: input.reason,
        validatedHours: input.validatedHours,
      }),
    onSuccess: async (_, variables) => {
      setEndScanActionTarget(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["validations", "missing-end-scans"] }),
        queryClient.invalidateQueries({ queryKey: ["salaries"] }),
      ])
      const label = variables.action === "warned" ? "Avertissement enregistré" : "Sanction enregistrée"
      // Description différenciée selon que les heures ont été réduites ou non.
      const desc =
        variables.action === "warned"
          ? warnToastDescription(variables.teacherType, variables.validatedHours !== undefined)
          : sanctionToastDescription(variables.teacherType)
      toast({ title: label, description: desc })
    },
  })

  const cancelSanctionMutation = useMutation({
    mutationFn: (input: { attendanceId: string; reason: string }) => cancelEndScanSanction(input),
    onSuccess: async () => {
      setCancelSanctionTarget(null)
      setCancelSanctionReason("")
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["validations", "missing-end-scans"] }),
        queryClient.invalidateQueries({ queryKey: ["salaries"] }),
      ])
      toast({ title: "Sanction annulée", description: "Le professeur a été informé de l'annulation." })
    },
  })

  const cancelDecisionMutation = useMutation({
    mutationFn: (input: { attendanceId: string; reason: string }) => cancelValidationDecision(input),
    onSuccess: async () => {
      setCancelDecisionTarget(null)
      setCancelDecisionReason("")
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["validations"] }),
        queryClient.invalidateQueries({ queryKey: ["salaries"] }),
      ])
      toast({ title: "Décision annulée", description: "Le cours est revenu en attente de décision ; le professeur a été informé." })
    },
  })

  const effectiveHistoryMonth = historyMonth === "all_months" ? undefined : historyMonth

  const shortHoursResolved = resolveShortHoursFilter(shortHoursFilter)
  const shortHoursHistoryQuery = useQuery({
    queryKey: ["validations", "history", "short_hours", effectiveHistoryMonth, shortHoursFilter, debouncedHistorySearch, historyPage],
    queryFn: () => fetchValidationHistory({
      kind: "short_hours",
      month: effectiveHistoryMonth,
      status: shortHoursResolved.status,
      approvalType: shortHoursResolved.approvalType,
      search: debouncedHistorySearch || undefined,
      page: historyPage,
      limit: HISTORY_LIMIT,
    }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

  const gpsResolved = resolveGpsFilter(gpsFilter)
  const gpsHistoryQuery = useQuery({
    queryKey: ["validations", "history", "gps_suspicious", effectiveHistoryMonth, gpsFilter, debouncedHistorySearch, historyPage],
    queryFn: () => fetchValidationHistory({
      kind: "gps_suspicious",
      month: effectiveHistoryMonth,
      status: gpsResolved.status,
      search: debouncedHistorySearch || undefined,
      page: historyPage,
      limit: HISTORY_LIMIT,
    }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
  // Vrai tant que l'historique affiché correspond aux anciens filtres : on n'y annule aucune décision.
  const isHistorySwitching = shortHoursHistoryQuery.isPlaceholderData || gpsHistoryQuery.isPlaceholderData

  const endScanTeachers = endScanQuery.data ?? []
  // Nombre de cours encore à traiter : on exclut les sessions déjà actionnées
  // (tolérées/sanctionnées et non annulées), comme countEligibleSessions. Garantit
  // que le badge de l'onglet retombe à 0 et reste cohérent avec le compteur du menu
  // (countPending côté backend) une fois tous les cas traités.
  const endScanTotal = endScanTeachers.reduce((sum, t) => sum + countEligibleSessions(t), 0)

  const bulkWarnImpact = useMemo(() => {
    if (!bulkWarnTarget) return { teacherCount: 0, eligibleCount: 0, teachers: [] as MissingEndScanTeacher[] }
    const teachers =
      bulkWarnTarget.scope === "all"
        ? endScanTeachers
        : endScanTeachers.filter((t) => t.teacherId === bulkWarnTarget.teacherId)
    const withEligible = teachers
      .map((t) => ({ teacher: t, eligible: countEligibleSessions(t) }))
      .filter((row) => row.eligible > 0)
    return {
      teacherCount: withEligible.length,
      eligibleCount: withEligible.reduce((sum, r) => sum + r.eligible, 0),
      teachers: withEligible.map((r) => r.teacher),
    }
  }, [bulkWarnTarget, endScanTeachers])

  const confirmBulkWarn = () => {
    if (!bulkWarnTarget) return
    const teacherIds =
      bulkWarnTarget.scope === "all"
        ? bulkWarnImpact.teachers.map((t) => t.teacherId)
        : [bulkWarnTarget.teacherId]
    warnMutation.mutate(teacherIds)
    setBulkWarnTarget(null)
  }

  const selectedAmount = useMemo(() => {
    if (!rejectTarget?.hourlyRate || isPermanentTeacher(rejectTarget.teacherType)) return null
    return formatFcfa(rejectTarget.hourlyRate * (rejectTarget.scheduleDurationMinutes / 60))
  }, [rejectTarget])

  /**
   * Ouvre la modale d'action scan de fin en initialisant le choix d'heures :
   * - "estimated" par défaut si l'arrivée tardive suggère un cours court
   *   (sinon le directeur devrait explicitement passer à "planned")
   * - "planned" sinon (statu quo : crédite la durée pleine du créneau)
   */
  const openEndScanAction = (
    session: MissingEndScanSession,
    teacher: MissingEndScanTeacher,
    action: EndScanAction
  ) => {
    setWarnedHoursChoice(
      action === "warned" && session.likelyShortHours && session.estimatedDurationMinutes !== null
        ? "estimated"
        : "planned"
    )
    setEndScanActionTarget({ session, teacher, action })
  }

  const openBulkAction = (action: BulkBarAction) => {
    const shortHoursItems = groups.short_hours
    const selectedItems = shortHoursItems.filter((i) =>
      bulkSelection.selectedIds.has(i.attendanceId)
    )
    if (action === "approve_planned") {
      bulkMutation.mutate({
        action: "approve",
        items: selectedItems.map((i) => ({ attendanceId: i.attendanceId })),
      })
    } else {
      bulkMutation.mutate({
        action: "approve",
        items: selectedItems.map((i) => ({
          attendanceId: i.attendanceId,
          validatedHours: i.actualMinutes !== null
            ? Math.round((i.actualMinutes / 60) * 100) / 100
            : undefined,
        })),
      })
    }
  }

  const resetHistoryPage = () => setHistoryPage(1)

  const renderPendingPagination = (
    totalItems: number,
    currentPage: number,
    totalPages: number,
    onPageChange: (updater: (page: number) => number) => void,
    onBeforePageChange?: () => void
  ) => {
    if (totalItems <= PENDING_LIMIT) return null

    const start = (currentPage - 1) * PENDING_LIMIT + 1
    const end = Math.min(currentPage * PENDING_LIMIT, totalItems)
    const goToPage = (updater: (page: number) => number) => {
      onBeforePageChange?.()
      onPageChange(updater)
    }

    return (
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Affichant {start}-{end} sur {totalItems} entrées
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={currentPage <= 1}
            onClick={() => goToPage((page) => Math.max(1, page - 1))}
          >
            Précédent
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={currentPage >= totalPages}
            onClick={() => goToPage((page) => Math.min(totalPages, page + 1))}
          >
            Suivant
          </Button>
        </div>
      </div>
    )
  }

  const renderHistoryFilters = (kind: "short_hours" | "gps_suspicious") => (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Select value={historyMonth} onValueChange={(v) => { setHistoryMonth(v); resetHistoryPage() }}>
        <SelectTrigger className="w-full sm:w-[160px]">
          <SelectValue placeholder="Tous les mois" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all_months">Tous les mois</SelectItem>
          {historyMonthOptions.map((m) => (
            <SelectItem key={m} value={m}>{formatMonthLabel(m)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {kind === "short_hours" ? (
        <Select
          value={shortHoursFilter}
          onValueChange={(v) => { setShortHoursFilter(v as ShortHoursHistoryFilter); resetHistoryPage() }}
        >
          <SelectTrigger className="w-full sm:w-[210px]">
            <SelectValue placeholder="Tous les statuts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="planned">Heure prévue accordée</SelectItem>
            <SelectItem value="actual">Heure réelle accordée</SelectItem>
          </SelectContent>
        </Select>
      ) : (
        <Select
          value={gpsFilter}
          onValueChange={(v) => { setGpsFilter(v as GpsHistoryFilter); resetHistoryPage() }}
        >
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="Tous les statuts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="approved">Présence validée</SelectItem>
            <SelectItem value="rejected">Marqué absent</SelectItem>
          </SelectContent>
        </Select>
      )}
      <Input
        className="w-full sm:w-[200px]"
        placeholder="Rechercher un professeur"
        value={historySearch}
        onChange={(e) => { setHistorySearch(e.target.value); resetHistoryPage() }}
      />
    </div>
  )

  const renderHistoryTable = (
    items: ValidationHistoryItem[],
    total: number,
    isLoading: boolean,
    kind: "short_hours" | "gps_suspicious"
  ) => {
    if (isLoading) return <LoadingRows />
    if (items.length === 0) {
      return <ValidationsCompactEmpty title="Aucun résultat" message="Aucune entrée ne correspond à ces filtres." />
    }

    const totalPages = Math.ceil(total / HISTORY_LIMIT)

    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{total} entrée(s) au total</p>

        {/* Mobile */}
        <div className="space-y-3 lg:hidden">
          {items.map((item) => (
            <article key={item.attendanceId} className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold">{withMatricule(item.teacherName, item.teacherMatricule)}</h2>
                    <ContractBadge type={item.teacherType} />
                  <p className="text-sm text-muted-foreground">{item.courseDisplay} • {item.className}</p>
                </div>
                <HistoryStatusBadge
                  status={item.validationStatus}
                  kind={kind}
                  validatedHours={item.validatedHours}
                  scheduleDurationMinutes={item.scheduleDurationMinutes}
                />
              </div>
              <dl className="mt-4 grid gap-2 text-sm">
                <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="font-medium">{formatDate(item.date)}</dd>
                </div>
                {kind === "short_hours" && (
                  <>
                    <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                      <dt className="text-muted-foreground">Prévu</dt>
                      <dd className="font-medium">{formatMinutes(item.scheduleDurationMinutes)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                      <dt className="text-muted-foreground">Accordé</dt>
                      <dd className="font-medium">{item.validatedHours !== null ? formatMinutes(Math.round(item.validatedHours * 60)) : "-"}</dd>
                    </div>
                  </>
                )}
                {kind === "gps_suspicious" && (
                  <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <dt className="text-muted-foreground">Créneau</dt>
                    <dd className="font-medium">{item.slotLabel ?? "-"}</dd>
                  </div>
                )}
                {item.validationReason && (
                  <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <dt className="text-muted-foreground">Motif</dt>
                    <dd className="font-medium text-right max-w-[60%] truncate">{item.validationReason}</dd>
                  </div>
                )}
              </dl>
              {canCancelDecision && (
                <Button type="button" size="sm" variant="outline" className="mt-3 w-full" onClick={() => { if (!isHistorySwitching) setCancelDecisionTarget(item) }}>
                  Annuler la décision
                </Button>
              )}
            </article>
          ))}
        </div>

        {/* Desktop */}
        <div className="hidden overflow-x-auto rounded-lg border border-border lg:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Professeur</TableHead>
                <TableHead>Cours</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Créneau</TableHead>
                {kind === "short_hours" && (
                  <>
                    <TableHead>Prévu</TableHead>
                    <TableHead>Accordé</TableHead>
                  </>
                )}
                <TableHead>Statut</TableHead>
                <TableHead>Motif</TableHead>
                {canCancelDecision && <TableHead><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.attendanceId}>
                  <TableCell className="font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      {withMatricule(item.teacherName, item.teacherMatricule)}
                      <ContractBadge type={item.teacherType} />
                    </div>
                  </TableCell>
                  <TableCell>{item.courseDisplay} • {item.className}</TableCell>
                  <TableCell>{formatDate(item.date)}</TableCell>
                  <TableCell>{item.slotLabel ?? "-"}</TableCell>
                  {kind === "short_hours" && (
                    <>
                      <TableCell>{formatMinutes(item.scheduleDurationMinutes)}</TableCell>
                      <TableCell>
                        {item.validatedHours !== null ? formatMinutes(Math.round(item.validatedHours * 60)) : "-"}
                      </TableCell>
                    </>
                  )}
                  <TableCell>
                    <HistoryStatusBadge
                      status={item.validationStatus}
                      kind={kind}
                      validatedHours={item.validatedHours}
                      scheduleDurationMinutes={item.scheduleDurationMinutes}
                    />
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate text-muted-foreground text-sm">
                    {item.validationReason ?? "-"}
                  </TableCell>
                  {canCancelDecision && (
                    <TableCell className="text-right">
                      <Button type="button" size="sm" variant="outline" onClick={() => { if (!isHistorySwitching) setCancelDecisionTarget(item) }}>
                        Annuler la décision
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Page {historyPage} / {totalPages}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage((p) => p - 1)}
              >
                Précédent
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={historyPage >= totalPages}
                onClick={() => setHistoryPage((p) => p + 1)}
              >
                Suivant
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderGpsTable = (items: PendingValidationItem[], totalItems: number) => {
    if (pendingQuery.isLoading) return <LoadingRows />
    if (items.length === 0) {
      return <ValidationsCompactEmpty title="Tout est à jour" message="Les scans GPS hors périmètre apparaîtront ici." />
    }

    const isBusy = approveMutation.isPending || rejectMutation.isPending

    return (
      <>
      <div className="space-y-3 lg:hidden">
        {items.map((item) => (
          <article key={item.attendanceId} className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold">{withMatricule(item.teacherName, item.teacherMatricule)}</h2>
                    <ContractBadge type={item.teacherType} />
                <p className="text-sm text-muted-foreground">{item.courseDisplay} • {item.className}</p>
              </div>
              <KindBadges kinds={item.kinds} />
            </div>
            <dl className="mt-4 grid gap-2 text-sm">
              <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                <dt className="text-muted-foreground">Date</dt>
                <dd className="font-medium">{formatDate(item.date)}</dd>
              </div>
              <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                <dt className="text-muted-foreground">Créneau</dt>
                <dd className="font-medium">{item.slotLabel ?? "-"}</dd>
              </div>
              <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                <dt className="text-muted-foreground">Écart GPS</dt>
                <dd className="font-medium">{item.checkinDistance === null ? "Non mesuré" : `+${Math.round(item.checkinDistance)}m`}</dd>
              </div>
              {item.kinds.includes("late_sync") && item.syncedAt && (
                <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                  <dt className="text-muted-foreground">Reçu le</dt>
                  <dd className="font-medium">{formatDate(item.syncedAt.slice(0, 10))} à {formatTime(item.syncedAt)}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Button type="button" disabled={isBusy} onClick={() => setApproveTarget(item)}>
                <CheckCircle2 className="h-4 w-4" />
                Valider
              </Button>
              <Button type="button" variant="destructive" disabled={isBusy} onClick={() => setRejectTarget(item)}>
                <CircleX className="h-4 w-4" />
                Marquer absent
              </Button>
            </div>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Professeur</TableHead>
              <TableHead>Cours</TableHead>
              <TableHead>Critères</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Créneau</TableHead>
              <TableHead>Salle</TableHead>
              <TableHead>Heure</TableHead>
              <TableHead>Reçu le</TableHead>
              <TableHead>Écart GPS</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.attendanceId}>
                <TableCell className="font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      {withMatricule(item.teacherName, item.teacherMatricule)}
                      <ContractBadge type={item.teacherType} />
                    </div>
                  </TableCell>
                <TableCell>{item.courseDisplay} • {item.className}</TableCell>
                <TableCell><KindBadges kinds={safeKinds(item)} /></TableCell>
                <TableCell>{formatDate(item.date)}</TableCell>
                <TableCell>{item.slotLabel ?? "-"}</TableCell>
                <TableCell>{item.roomName ?? "-"}</TableCell>
                <TableCell>{formatTime(item.checkedInAt)}</TableCell>
                <TableCell>
                  {item.kinds.includes("late_sync") && item.syncedAt
                    ? `${formatDate(item.syncedAt.slice(0, 10))} à ${formatTime(item.syncedAt)}`
                    : "-"}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
                    {item.checkinDistance === null ? "Non mesuré" : `+${Math.round(item.checkinDistance)}m`}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" className="min-h-[48px]" disabled={isBusy} onClick={() => setApproveTarget(item)}>
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Valider
                    </Button>
                    <Button type="button" size="sm" variant="destructive" className="min-h-[48px]" disabled={isBusy} onClick={() => setRejectTarget(item)}>
                      <CircleX className="mr-2 h-4 w-4" />
                      Marquer absent
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {renderPendingPagination(totalItems, gpsPage, gpsTotalPages, setGpsPage)}
      </>
    )
  }

  const renderShortHoursTable = (items: PendingValidationItem[], totalItems: number) => {
    if (pendingQuery.isLoading) return <LoadingRows />
    if (items.length === 0) {
      return <ValidationsCompactEmpty title="Aucun résultat" message="Aucun professeur ne correspond à cette recherche." />
    }

    const allIds = items.map((i) => i.attendanceId)
    const isAllChecked = bulkSelection.isAllSelected(allIds)
    const isBusy = approveMutation.isPending || bulkMutation.isPending
    const allSelectedHaveActual = items
      .filter((i) => bulkSelection.selectedIds.has(i.attendanceId))
      .every((i) => i.actualMinutes !== null)

    return (
      <>
      <div className="space-y-3 lg:hidden">
        {items.map((item) => {
          const plannedHours = item.scheduleDurationMinutes / 60
          const actualHours = (item.actualMinutes ?? 0) / 60
          const plannedAmount = item.hourlyRate === null || isPermanentTeacher(item.teacherType) ? null : item.hourlyRate * plannedHours
          const actualAmount = item.hourlyRate === null || isPermanentTeacher(item.teacherType) ? null : item.hourlyRate * actualHours

          return (
            <article
              key={item.attendanceId}
              className={`rounded-xl border bg-card p-4 shadow-sm transition ${bulkSelection.isSelected(item.attendanceId) ? "ring-2 ring-primary" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Checkbox
                    checked={bulkSelection.isSelected(item.attendanceId)}
                    onCheckedChange={() => bulkSelection.toggleSelection(item.attendanceId)}
                    aria-label={`Sélectionner ${withMatricule(item.teacherName, item.teacherMatricule)}`}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold">{withMatricule(item.teacherName, item.teacherMatricule)}</h2>
                    <ContractBadge type={item.teacherType} />
                    <p className="text-sm text-muted-foreground">{item.courseDisplay} • {item.className}</p>
                  </div>
                </div>
                <KindBadges kinds={safeKinds(item)} />
              </div>
              <dl className="mt-4 grid gap-2 text-sm">
                <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="font-medium">{formatDate(item.date)}</dd>
                </div>
                <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                  <dt className="text-muted-foreground">Prévu</dt>
                  <dd className="font-medium">{formatMinutes(item.scheduleDurationMinutes)}</dd>
                </div>
                <div className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                  <dt className="text-muted-foreground">Effectué</dt>
                  <dd className="font-medium">{formatMinutes(item.actualMinutes)}</dd>
                </div>
              </dl>
              <div className="mt-4 grid gap-2">
                <Button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    setApproveShortHoursTarget({
                      item,
                      validatedHours: undefined,
                      label: `${formatMinutes(item.scheduleDurationMinutes)}${plannedAmount !== null ? ` - ${formatFcfa(plannedAmount)}` : ""}`,
                    })
                  }
                >
                  Accorder le prévu
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy || item.actualMinutes === null}
                  onClick={() =>
                    setApproveShortHoursTarget({
                      item,
                      validatedHours: Math.round(actualHours * 100) / 100,
                      label: `${formatMinutes(item.actualMinutes)}${actualAmount !== null ? ` - ${formatFcfa(actualAmount)}` : ""}`,
                    })
                  }
                >
                  Accorder l'effectué
                </Button>
              </div>
            </article>
          )
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" data-tour="validations-bulk-checkbox">
                <Checkbox
                  checked={isAllChecked}
                  onCheckedChange={() => bulkSelection.toggleAll(allIds)}
                  aria-label="Tout sélectionner"
                />
              </TableHead>
              <TableHead>Professeur</TableHead>
              <TableHead>Cours</TableHead>
              <TableHead>Critères</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Créneau</TableHead>
              <TableHead>Salle</TableHead>
              <TableHead>Prévu</TableHead>
              <TableHead>Effectué</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const plannedHours = item.scheduleDurationMinutes / 60
              const actualHours = (item.actualMinutes ?? 0) / 60
              const plannedAmount = item.hourlyRate === null || isPermanentTeacher(item.teacherType) ? null : item.hourlyRate * plannedHours
              const actualAmount = item.hourlyRate === null || isPermanentTeacher(item.teacherType) ? null : item.hourlyRate * actualHours
              return (
                <TableRow
                  key={item.attendanceId}
                  className={bulkSelection.isSelected(item.attendanceId) ? "bg-muted/40" : ""}
                >
                  <TableCell>
                    <Checkbox
                      checked={bulkSelection.isSelected(item.attendanceId)}
                      onCheckedChange={() => bulkSelection.toggleSelection(item.attendanceId)}
                      aria-label={`Sélectionner ${withMatricule(item.teacherName, item.teacherMatricule)}`}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      {withMatricule(item.teacherName, item.teacherMatricule)}
                      <ContractBadge type={item.teacherType} />
                    </div>
                  </TableCell>
                  <TableCell>{item.courseDisplay} • {item.className}</TableCell>
                  <TableCell><KindBadges kinds={safeKinds(item)} /></TableCell>
                  <TableCell>{formatDate(item.date)}</TableCell>
                  <TableCell>{item.slotLabel ?? "-"}</TableCell>
                  <TableCell>{item.roomName ?? "-"}</TableCell>
                  <TableCell>{formatMinutes(item.scheduleDurationMinutes)}</TableCell>
                  <TableCell>{formatMinutes(item.actualMinutes)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-[40px]"
                        disabled={isBusy}
                        onClick={() =>
                          setApproveShortHoursTarget({
                            item,
                            validatedHours: undefined,
                            label: `${formatMinutes(item.scheduleDurationMinutes)}${plannedAmount !== null ? ` - ${formatFcfa(plannedAmount)}` : ""}`,
                          })
                        }
                      >
                        Accorder {formatMinutes(item.scheduleDurationMinutes)}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-[40px]"
                        disabled={isBusy || item.actualMinutes === null}
                        onClick={() =>
                          setApproveShortHoursTarget({
                            item,
                            validatedHours: Math.round(actualHours * 100) / 100,
                            label: `${formatMinutes(item.actualMinutes)}${actualAmount !== null ? ` - ${formatFcfa(actualAmount)}` : ""}`,
                          })
                        }
                      >
                        Accorder {formatMinutes(item.actualMinutes)}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <BulkActionsBar
        selectedCount={bulkSelection.selectedCount}
        onClearSelection={bulkSelection.clearSelection}
        onBulkAction={openBulkAction}
        isLoading={bulkMutation.isPending}
        hasActualMinutes={allSelectedHaveActual}
      />
      {renderPendingPagination(
        totalItems,
        shortHoursPage,
        shortHoursTotalPages,
        setShortHoursPage,
        bulkSelection.clearSelection
      )}
      </>
    )
  }

  const renderHistoryView = (
    kind: "short_hours" | "gps_suspicious",
    query: { isLoading: boolean; isError: boolean; isPlaceholderData: boolean; refetch: () => unknown; data?: { items: ValidationHistoryItem[]; total: number } }
  ) => {
    const items = query.data?.items ?? []
    const filtersActive =
      historyMonth !== "all_months" ||
      historySearch !== "" ||
      (kind === "short_hours" ? shortHoursFilter !== "all" : gpsFilter !== "all")
    if (query.isLoading) return <LoadingRows />
    if (query.isError) {
      return <QueryErrorState message="Impossible de charger l'historique." onRetry={() => void query.refetch()} />
    }
    if (items.length === 0 && !filtersActive) {
      return <ValidationsCompactEmpty title="Aucun historique" message="Les présences traitées apparaîtront ici." />
    }
    return (
      <div className="space-y-4">
        {renderHistoryFilters(kind)}
        <div className={busyZoneClass(query.isPlaceholderData)} aria-busy={query.isPlaceholderData}>
          {renderHistoryTable(items, query.data?.total ?? 0, false, kind)}
        </div>
      </div>
    )
  }

  const endScanMonthFilter = (
    <Select value={endScanMonth} onValueChange={setEndScanMonth}>
      <SelectTrigger aria-label="Mois des scans de fin" className="w-full sm:w-[180px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all_months">Tous les mois</SelectItem>
        {endScanMonthOptions.map((m) => (
          <SelectItem key={m} value={m}>
            {formatMonthLabel(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  // Chiffres cohérents : le compteur de l'onglet, le résumé et la liste mesurent la même chose
  // (cours encore à traiter, tolérés/sanctionnés non annulés exclus). Les professeurs sans cours à traiter ne comptent pas.
  const endScanTodoTeachers = endScanTeachers.filter((t) => countEligibleSessions(t) > 0)
  const endScanHistoryCount = endScanTeachers.reduce((sum, t) => sum + t.sessions.filter((x) => x.endScanAction !== null).length, 0)

  /** Vue « À traiter » : chargement, erreur avec « Réessayer », état vide unique, sinon le contenu. */
  const renderPendingView = (count: number, emptyMessage: string, content: ReactNode) => {
    if (pendingQuery.isLoading) return <LoadingRows />
    if (pendingQuery.isError) {
      return <QueryErrorState message="Impossible de charger les validations en attente." onRetry={() => void pendingQuery.refetch()} />
    }
    if (count === 0) return <ValidationsCompactEmpty title="Tout est à jour" message={emptyMessage} />
    return <div className="space-y-4">{content}</div>
  }

  const renderEndScanTab = () => {
    if (endScanQuery.isLoading) return <LoadingRows />
    if (endScanQuery.isError) {
      return <QueryErrorState message="Impossible de charger les scans de fin." onRetry={() => void endScanQuery.refetch()} />
    }
    const isTodo = endScanView === "todo"
    const hasItems = isTodo ? endScanTotal > 0 : endScanHistoryCount > 0
    const monthFilterVisible = hasItems || endScanMonth !== "all_months"
    if (!hasItems) {
      return (
        <div className="space-y-4">
          {monthFilterVisible ? <div className="flex">{endScanMonthFilter}</div> : null}
          {isTodo
            ? <ValidationsCompactEmpty title="Tout est à jour" message="Les cours sans scan de fin apparaîtront ici." />
            : <ValidationsCompactEmpty title="Aucun historique" message="Les cours déjà traités apparaîtront ici." />}
        </div>
      )
    }

    // Tri des professeurs : celui dont la session la plus récente est la première
    const sortedTeachers = [...(isTodo ? endScanTodoTeachers : endScanTeachers)].sort((a, b) => {
      const latestA = a.sessions.reduce((max, s) => s.date > max ? s.date : max, "")
      const latestB = b.sessions.reduce((max, s) => s.date > max ? s.date : max, "")
      return latestB.localeCompare(latestA)
    })

    return (
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {monthFilterVisible ? endScanMonthFilter : null}
            {!isTodo ? (
              <Select value={endScanStatusFilter} onValueChange={(v) => setEndScanStatusFilter(v as typeof endScanStatusFilter)}>
                <SelectTrigger data-tour="validations-endscan-filters" aria-label="Statut des scans de fin" className="w-full sm:w-[180px]">
                  <SelectValue placeholder="Filtrer par statut" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  <SelectItem value="warned">Toléré</SelectItem>
                  <SelectItem value="sanctioned">Sanctionné</SelectItem>
                  <SelectItem value="cancelled">Sanction annulée</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
          </div>
          {isTodo ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full sm:w-auto"
                disabled={warnMutation.isPending || endScanTotal === 0 || isEndScanSwitching}
                onClick={() => { if (!isEndScanSwitching) setBulkWarnTarget({ scope: "all" }) }}
              >
                <TriangleAlert className="mr-2 h-4 w-4" />
                {warnMutation.isPending ? "Traitement..." : "Tolérer tous avec un avertissement"}
              </Button>
            </div>
          ) : null}
        </div>
        {isTodo ? (
          <p className="text-sm text-muted-foreground">{endScanTodoTeachers.length} professeur(s), {endScanTotal} cours sans scan de fin à traiter</p>
        ) : null}
        {endScanTeachers.some((teacher) => teacher.sessionsTruncated) ? (
          <p className="text-sm text-muted-foreground">
            Seuls les cours les plus récents de chaque professeur sont détaillés. Choisissez un mois pour les voir tous.
          </p>
        ) : null}

        <div className={`space-y-2 ${busyZoneClass(isEndScanSwitching)}`} aria-busy={isEndScanSwitching}>
          {sortedTeachers.map((teacher) => {
            // Trier les sessions du plus récent au plus ancien
            const sortedSessions = [...teacher.sessions].sort((a, b) => {
              const dateCmp = b.date.localeCompare(a.date)
              if (dateCmp !== 0) return dateCmp
              return b.timeSlot.localeCompare(a.timeSlot)
            })

            // « À traiter » : cours encore éligibles. « Historique » : cours déjà tolérés ou sanctionnés, filtrés par statut.
            const filteredSessions = isTodo
              ? sortedSessions.filter(isEligibleSession)
              : sortedSessions.filter((s) => s.endScanAction !== null && (endScanStatusFilter === "all" || getEndScanStatus(s) === endScanStatusFilter))

            if (filteredSessions.length === 0) return null

            return (
              <Collapsible
                key={teacher.teacherId}
                open={expandedTeacher === teacher.teacherId}
                onOpenChange={(open) => setExpandedTeacher(open ? teacher.teacherId : null)}
              >
                <div className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <CollapsibleTrigger className="flex min-h-11 min-w-0 flex-wrap items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                    {expandedTeacher === teacher.teacherId ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="font-medium">{withMatricule(teacher.teacherName, teacher.teacherMatricule)}</span>
                    <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
                      {isTodo ? countEligibleSessions(teacher) : filteredSessions.length} cours
                    </Badge>
                    {!isTodo && teacher.warningCount > 0 ? (
                      <Badge variant="outline" className="border-orange-200 bg-orange-50 text-orange-700">
                        {teacher.warningCount} avertissement{teacher.warningCount > 1 ? "s" : ""}
                      </Badge>
                    ) : null}
                    {!isTodo && teacher.sanctionCount > 0 ? (
                      <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                        {teacher.sanctionCount} sanction{teacher.sanctionCount > 1 ? "s" : ""}
                      </Badge>
                    ) : null}
                  </CollapsibleTrigger>
                  {isTodo ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full border-amber-200 text-amber-900 hover:bg-amber-50 sm:w-auto"
                      disabled={warnMutation.isPending || isEndScanSwitching}
                      onClick={() => {
                        if (isEndScanSwitching) return
                        setBulkWarnTarget({
                          scope: "teacher",
                          teacherId: teacher.teacherId,
                          teacherName: teacher.teacherName,
                          teacherMatricule: teacher.teacherMatricule,
                        })
                      }}
                    >
                      <TriangleAlert className="mr-2 h-3 w-3" />
                      Tolérer tous ses cours avec un avertissement
                    </Button>
                  ) : null}
                </div>

                <CollapsibleContent>
                  <div className="mt-2 space-y-2 lg:hidden">
                    {filteredSessions.map((session) => {
                      const hasActiveAction =
                        session.endScanAction !== null && session.endScanActionCancelledAt === null
                      const isSanctioned =
                        session.endScanAction === "sanctioned" && session.endScanActionCancelledAt === null

                      return (
                        <article key={session.attendanceId} className="rounded-xl border bg-muted/30 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium">{session.subjectDisplay}</p>
                              <p className="text-sm text-muted-foreground">{formatDate(session.date)} • {session.timeSlot}</p>
                            </div>
                            <EndScanStatusBadge session={session} />
                          </div>
                          <p className="mt-2 text-sm text-muted-foreground">Salle: {session.roomName ?? "-"}</p>
                          {session.startScanAt ? (
                            <p
                              className={`flex items-center gap-1 mt-1 text-sm ${
                                session.likelyShortHours ? "text-orange-700" : "text-muted-foreground"
                              }`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Arrivée : {formatTime(session.startScanAt)}
                              {session.likelyShortHours && session.estimatedDurationMinutes !== null ? (
                                <span className="font-medium">
                                  {" "}
                                  (≤ {formatMinutes(session.estimatedDurationMinutes)})
                                </span>
                              ) : null}
                            </p>
                          ) : null}
                          {hasActiveAction ? (
                            isSanctioned ? (
                              <Button
                                type="button"
                                variant="outline"
                                className="mt-3 w-full border-red-200 text-red-600 hover:bg-red-50"
                                onClick={() => { if (!isEndScanSwitching) setCancelSanctionTarget({ session, teacher }) }}
                              >
                                Annuler la sanction
                              </Button>
                            ) : null
                          ) : (
                            <div className="mt-3 grid gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="border-amber-200 text-amber-900 hover:bg-amber-50"
                                disabled={endScanActionMutation.isPending}
                                onClick={() =>
                                  openEndScanAction(session, teacher, "warned")
                                }
                              >
                                Tolérer avec avertissement
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                disabled={endScanActionMutation.isPending}
                                onClick={() =>
                                  openEndScanAction(session, teacher, "sanctioned")
                                }
                              >
                                Sanctionner
                              </Button>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>

                  <div className="ml-6 mt-1 hidden overflow-x-auto rounded-lg border border-border lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Matière</TableHead>
                          <TableHead>Créneau</TableHead>
                          <TableHead>Salle</TableHead>
                          <TableHead>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              Arrivée
                            </span>
                          </TableHead>
                          <TableHead>Statut</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSessions.map((session) => {
                          const hasActiveAction =
                            session.endScanAction !== null && session.endScanActionCancelledAt === null
                          const isSanctioned =
                            session.endScanAction === "sanctioned" && session.endScanActionCancelledAt === null

                          return (
                            <TableRow key={session.attendanceId}>
                              <TableCell>{formatDate(session.date)}</TableCell>
                              <TableCell>{session.subjectDisplay}</TableCell>
                              <TableCell>{session.timeSlot}</TableCell>
                              <TableCell>{session.roomName ?? "-"}</TableCell>
                              <TableCell
                                className={
                                  session.likelyShortHours ? "text-orange-700 font-medium" : "text-muted-foreground"
                                }
                                title={
                                  session.likelyShortHours && session.estimatedDurationMinutes !== null
                                    ? `Durée maximale possible : ${formatMinutes(session.estimatedDurationMinutes)} (jusqu'à l'heure de fin prévue de ${formatMinutes(session.scheduleDurationMinutes)})`
                                    : undefined
                                }
                              >
                                {session.startScanAt ? formatTime(session.startScanAt) : "-"}
                                {session.likelyShortHours && session.estimatedDurationMinutes !== null ? (
                                  <span className="ml-1 text-xs">
                                    (cours ≤ {formatMinutes(session.estimatedDurationMinutes)})
                                  </span>
                                ) : null}
                              </TableCell>
                              <TableCell>
                                <EndScanStatusBadge session={session} />
                              </TableCell>
                              <TableCell className="text-right">
                                {hasActiveAction ? (
                                  isSanctioned ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="min-h-10 text-red-600 border-red-200 hover:bg-red-50"
                                      onClick={() => { if (!isEndScanSwitching) setCancelSanctionTarget({ session, teacher }) }}
                                    >
                                      Annuler la sanction
                                    </Button>
                                  ) : null
                                ) : (
                                  <div className="flex justify-end gap-2">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="min-h-10 text-amber-900 border-amber-200 hover:bg-amber-50"
                                      disabled={endScanActionMutation.isPending}
                                      onClick={() =>
                                        openEndScanAction(session, teacher, "warned")
                                      }
                                    >
                                      Tolérer avec avertissement
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="destructive"
                                      className="min-h-10"
                                      disabled={endScanActionMutation.isPending}
                                      onClick={() =>
                                        openEndScanAction(session, teacher, "sanctioned")
                                      }
                                    >
                                      Sanctionner
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <>
      <OfflineIndicator offlineCapable />
      <TourGuide
        steps={validationsTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
      <div className="space-y-6 animate-in fade-in duration-200">
        <PageHeader title="Validation des horaires" subtitle="Présences en attente de décision." />
        <MenuActionBanner />

        <Tabs defaultValue="hours" className="space-y-4">
          <TabsList data-tour="validations-tabs" className="grid h-auto w-full grid-cols-1 gap-1 rounded-xl border border-border bg-muted/50 p-1 sm:grid-cols-3">
            <TabsTrigger value="hours" className="min-h-12">
              Heures à valider
              <ValidationsTabCount count={groups.short_hours.length} />
            </TabsTrigger>
            <TabsTrigger value="end-scan" className="min-h-12">
              {endScanTotal > 0 ? <AlertTriangle aria-hidden="true" className="mr-1 h-3.5 w-3.5" /> : null}
              Scan de fin
              <ValidationsTabCount count={endScanTotal} />
            </TabsTrigger>
            <TabsTrigger value="gps" className="min-h-12">
              Présences suspectes
              <ValidationsTabCount count={groups.gps_suspicious.length} />
            </TabsTrigger>
          </TabsList>
          <TabsContent value="hours" className={PANEL_CLASS}>
            <div data-tour="validations-hours-info"><InfoBox>Ces professeurs ont terminé leur cours avant l’heure prévue.
Sélectionnez les heures à valider : elles déterminent la rémunération des vacataires. Pour les permanents, elles sont uniquement prises en compte dans le suivi des heures effectivement dispensées et de l’assiduité.</InfoBox></div>
            <ValidationsViewSwitch label="Vue des heures à valider" value={hoursView} onChange={setHoursView} todoCount={groups.short_hours.length} />
            {hoursView === "todo" ? renderPendingView(groups.short_hours.length, "Les cours terminés trop tôt apparaîtront ici.", (
              <>
                <Input
                  aria-label="Rechercher un professeur à valider"
                  data-tour="validations-search"
                  className="w-full sm:max-w-sm"
                  placeholder="Rechercher un professeur"
                  value={shortHoursSearch}
                  onChange={(event) => {
                    setShortHoursSearch(event.target.value)
                    setShortHoursPage(1)
                    bulkSelection.clearSelection()
                  }}
                />
                {renderShortHoursTable(shortHoursPageItems, filteredShortHours.length)}
              </>
            )) : renderHistoryView("short_hours", shortHoursHistoryQuery)}
          </TabsContent>
          <TabsContent value="end-scan" className={PANEL_CLASS}>
            <div data-tour="validations-endscan-info"><InfoBox>Ces professeurs ont pointé leur arrivée, mais n’ont pas effectué le scan de fin de cours.</InfoBox></div>
            <ValidationsViewSwitch label="Vue des scans de fin" value={endScanView} onChange={setEndScanView} todoCount={endScanTotal} />
            {renderEndScanTab()}
          </TabsContent>
          <TabsContent value="gps" className={PANEL_CLASS}>
            <div data-tour="validations-gps-info"><InfoBox>Ces professeurs étaient hors de la salle au moment du scan. Vérifiez avec eux avant de valider.</InfoBox></div>
            <ValidationsViewSwitch label="Vue des présences suspectes" value={gpsView} onChange={setGpsView} todoCount={groups.gps_suspicious.length} />
            {gpsView === "todo"
              ? renderPendingView(groups.gps_suspicious.length, "Les scans GPS hors périmètre apparaîtront ici.", renderGpsTable(gpsPageItems, groups.gps_suspicious.length))
              : renderHistoryView("gps_suspicious", gpsHistoryQuery)}
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Modale confirmation accordé heures courtes ──────────────────────── */}
      <Dialog open={approveShortHoursTarget !== null} onOpenChange={(open) => !open && setApproveShortHoursTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer l'accord d'heures</DialogTitle>
            <DialogDescription>
              {approveShortHoursTarget
                ? approveHoursImpact(
                    approveShortHoursTarget.item.teacherType,
                    withMatricule(approveShortHoursTarget.item.teacherName, approveShortHoursTarget.item.teacherMatricule)
                  )
                : null}
            </DialogDescription>
          </DialogHeader>
          {approveShortHoursTarget ? (
            <div className="space-y-2">
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">{approveShortHoursTarget.item.courseName} • {approveShortHoursTarget.item.className}</p>
                <p className="mt-1 text-muted-foreground">{formatDate(approveShortHoursTarget.item.date)}</p>
                {approveShortHoursTarget.item.slotLabel ? (
                  <p className="mt-0.5 text-muted-foreground">Créneau : {approveShortHoursTarget.item.slotLabel}</p>
                ) : null}
                {approveShortHoursTarget.item.roomName ? (
                  <p className="mt-0.5 text-muted-foreground">Salle : {approveShortHoursTarget.item.roomName}</p>
                ) : null}
                <div className="mt-2">
                  <KindBadges kinds={safeKinds(approveShortHoursTarget.item)} />
                </div>
              </div>
              <p className="text-sm font-medium">Heures accordées : {approveShortHoursTarget.label}</p>
              <p className="text-sm text-muted-foreground">{teacherMessageHint(approveShortHoursTarget.item.teacherType)}</p>
              {safeKinds(approveShortHoursTarget.item).length > 1 ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Cette présence cumule plusieurs critères. Cet accord lève également
                    l'alerte GPS suspect en plus des heures. Convoquez ce professeur pour en savoir plus avant de valider cette présence.
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setApproveShortHoursTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={approveMutation.isPending || !approveShortHoursTarget}
              onClick={() => {
                if (!approveShortHoursTarget) return
                void runApprove({
                  attendanceId: approveShortHoursTarget.item.attendanceId,
                  validatedHours: approveShortHoursTarget.validatedHours,
                })
                setApproveShortHoursTarget(null)
              }}
            >
              {approveMutation.isPending ? "Validation..." : "Confirmer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale valider présence suspecte ────────────────────────────────── */}
      <Dialog open={approveTarget !== null} onOpenChange={(open) => !open && setApproveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Valider la présence de {withMatricule(approveTarget?.teacherName ?? "", approveTarget?.teacherMatricule)}</DialogTitle>
            <DialogDescription>
              {approveTarget ? approvePresenceImpact(approveTarget.teacherType) : null}
            </DialogDescription>
          </DialogHeader>
          {approveTarget ? (
            <div className="space-y-2">
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">{approveTarget.courseName} • {approveTarget.className}</p>
                <p className="mt-1 text-muted-foreground">
                  {formatDate(approveTarget.date)} à {formatTime(approveTarget.checkedInAt)}
                </p>
                <div className="mt-2">
                  <KindBadges kinds={safeKinds(approveTarget)} />
                </div>
              </div>
              {safeKinds(approveTarget).length > 1 ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Cette présence cumule plusieurs critères. Confirmer ici lève
                    l'ensemble des alertes (heures courtes et GPS suspect) en une seule action.
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setApproveTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={approveMutation.isPending || !approveTarget}
              onClick={() => {
                if (!approveTarget) return
                void runApprove({ attendanceId: approveTarget.attendanceId })
              }}
            >
              {approveMutation.isPending ? "Validation..." : "Confirmer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale refuser présence suspecte ────────────────────────────────── */}
      <Dialog open={rejectTarget !== null} onOpenChange={(open) => !open && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refuser la présence de {withMatricule(rejectTarget?.teacherName ?? "", rejectTarget?.teacherMatricule)}</DialogTitle>
            <DialogDescription>Une notification sera envoyée au professeur avec ce motif.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {rejectTarget ? (
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">{rejectTarget.courseName} • {rejectTarget.className}</p>
                <div className="mt-2">
                  <KindBadges kinds={safeKinds(rejectTarget)} />
                </div>
              </div>
            ) : null}
            <Input
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Motif du refus"
            />
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {selectedAmount ? `Montant planifié concerné : ${selectedAmount}. ` : ""}
                {rejectTarget && isPermanentTeacher(rejectTarget.teacherType)
                  ? "Les heures refusées ne seront pas comptées dans les heures effectuées ni dans l'assiduité. Son salaire fixe ne change pas."
                  : "Les heures refusées ne seront pas comptabilisées."}
                {rejectTarget && safeKinds(rejectTarget).length > 1
                  ? " Ce refus s'applique à tous les critères déclenchés sur ce cours."
                  : ""}
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={rejectMutation.isPending || rejectReason.trim().length < 3 || !rejectTarget}
              onClick={() => {
                if (!rejectTarget) return
                void runReject({ attendanceId: rejectTarget.attendanceId, reason: rejectReason.trim() })
              }}
            >
              {rejectMutation.isPending ? "Refus..." : "Confirmer refus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale action scan de fin (Avertir / Sanctionner) ───────────────── */}
      <Dialog
        open={endScanActionTarget !== null}
        onOpenChange={(open) => !open && setEndScanActionTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {endScanActionTarget?.action === "warned"
                ? "Tolérer avec avertissement"
                : "Sanctionner le professeur"}
            </DialogTitle>
            <DialogDescription>
              {withMatricule(endScanActionTarget?.teacher.teacherName ?? "", endScanActionTarget?.teacher.teacherMatricule)} - {endScanActionTarget?.session.subject} du{" "}
              {endScanActionTarget ? formatDate(endScanActionTarget.session.date) : ""}
            </DialogDescription>
          </DialogHeader>
          {endScanActionTarget ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-border p-3 text-sm space-y-1">
                <p className="text-muted-foreground">Créneau : {endScanActionTarget.session.timeSlot}</p>
                {endScanActionTarget.session.roomName ? (
                  <p className="text-muted-foreground">Salle : {endScanActionTarget.session.roomName}</p>
                ) : null}
                {endScanActionTarget.session.startScanAt ? (
                  <p
                    className={
                      endScanActionTarget.session.likelyShortHours
                        ? "text-orange-700 font-medium"
                        : "text-muted-foreground"
                    }
                  >
                    Arrivée : {formatTime(endScanActionTarget.session.startScanAt)}
                    {endScanActionTarget.session.likelyShortHours &&
                    endScanActionTarget.session.estimatedDurationMinutes !== null
                      ? ` (≤ ${formatMinutes(endScanActionTarget.session.estimatedDurationMinutes)} sur ${formatMinutes(endScanActionTarget.session.scheduleDurationMinutes)} prévu)`
                      : ""}
                  </p>
                ) : null}
              </div>
              {endScanActionTarget.action === "warned" ? (
                <>
                  {endScanActionTarget.session.likelyShortHours &&
                  endScanActionTarget.session.estimatedDurationMinutes !== null &&
                  endScanActionTarget.session.estimatedDurationMinutes <
                    endScanActionTarget.session.scheduleDurationMinutes ? (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-medium">Heures à créditer</legend>
                      {(() => {
                        const session = endScanActionTarget.session
                        const teacher = endScanActionTarget.teacher
                        const plannedHours = session.scheduleDurationMinutes / 60
                        const estimatedHours = (session.estimatedDurationMinutes ?? 0) / 60
                        const plannedAmount =
                          teacher.hourlyRate !== null && !isPermanentTeacher(teacher.teacherType) ? formatFcfa(teacher.hourlyRate * plannedHours) : null
                        const estimatedAmount =
                          teacher.hourlyRate !== null && !isPermanentTeacher(teacher.teacherType) ? formatFcfa(teacher.hourlyRate * estimatedHours) : null
                        return (
                          <>
                            <label
                              className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                                warnedHoursChoice === "estimated"
                                  ? "border-primary bg-primary/5"
                                  : "border-border hover:bg-muted/50"
                              }`}
                            >
                              <input
                                type="radio"
                                name="warned-hours-choice"
                                value="estimated"
                                checked={warnedHoursChoice === "estimated"}
                                onChange={() => setWarnedHoursChoice("estimated")}
                                className="mt-0.5 h-4 w-4 accent-primary"
                              />
                              <span className="flex-1">
                                <span className="block font-medium">
                                  {formatMinutes(session.estimatedDurationMinutes)} estimées
                                  {estimatedAmount ? ` · ${estimatedAmount}` : ""}
                                </span>
                                <span className="block text-xs text-muted-foreground mt-0.5">
                                  Recommandé - durée max possible jusqu'à l'heure de fin prévue.
                                </span>
                              </span>
                            </label>
                            <label
                              className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                                warnedHoursChoice === "planned"
                                  ? "border-primary bg-primary/5"
                                  : "border-border hover:bg-muted/50"
                              }`}
                            >
                              <input
                                type="radio"
                                name="warned-hours-choice"
                                value="planned"
                                checked={warnedHoursChoice === "planned"}
                                onChange={() => setWarnedHoursChoice("planned")}
                                className="mt-0.5 h-4 w-4 accent-primary"
                              />
                              <span className="flex-1">
                                <span className="block font-medium">
                                  {formatMinutes(session.scheduleDurationMinutes)} prévues
                                  {plannedAmount ? ` · ${plannedAmount}` : ""}
                                </span>
                                <span className="block text-xs text-muted-foreground mt-0.5">
                                  Crédite la durée pleine du créneau (le professeur a peut-être enseigné plus que l'estimation).
                                </span>
                              </span>
                            </label>
                          </>
                        )
                      })()}
                    </fieldset>
                  ) : null}
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Un message d'avertissement sera envoyé au professeur.</span>
                  </div>
                </>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {endScanActionTarget.teacher.hourlyRate !== null && !isPermanentTeacher(endScanActionTarget.teacher.teacherType)
                      ? `Montant planifié concerné : ${formatFcfa(endScanActionTarget.teacher.hourlyRate * (endScanActionTarget.session.scheduleDurationMinutes / 60))}. `
                      : ""}
                    {isPermanentTeacher(endScanActionTarget.teacher.teacherType)
                      ? "Ce cours ne sera pas compté dans ses heures effectuées ni dans son assiduité (salaire fixe inchangé). "
                      : "Ce cours ne sera pas comptabilisé. "}
                    Le professeur devra se rendre à l'administration pour justifier cette absence en vue d'un rattrapage.
                  </span>
                </div>
              )}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEndScanActionTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              variant={endScanActionTarget?.action === "sanctioned" ? "destructive" : "default"}
              disabled={endScanActionMutation.isPending || !endScanActionTarget}
              onClick={() => {
                if (!endScanActionTarget) return
                const session = endScanActionTarget.session
                // Pour 'warned' : si le choix porte sur les heures estimées et que
                // l'estimation est strictement inférieure aux heures prévues, on
                // transmet validatedHours pour que le salaire reflète cette décision.
                // Si "planned", on n'envoie rien → comportement statu quo (heures pleines).
                const validatedHours =
                  endScanActionTarget.action === "warned" &&
                  warnedHoursChoice === "estimated" &&
                  session.estimatedDurationMinutes !== null &&
                  session.estimatedDurationMinutes < session.scheduleDurationMinutes
                    ? Math.round((session.estimatedDurationMinutes / 60) * 100) / 100
                    : undefined
                endScanActionMutation.mutate({
                  attendanceId: session.attendanceId,
                  action: endScanActionTarget.action,
                  reason:
                    endScanActionTarget.action === "warned"
                      ? validatedHours !== undefined
                        ? `Scan de fin manquant - toléré, heures estimées créditées (${formatMinutes(session.estimatedDurationMinutes)})`
                        : "Scan de fin manquant - toléré avec avertissement"
                      : "Scan de fin manquant - sanctionné",
                  validatedHours,
                  teacherType: endScanActionTarget.teacher.teacherType,
                })
              }}
            >
              {endScanActionMutation.isPending
                ? "En cours..."
                : endScanActionTarget?.action === "warned"
                  ? "Confirmer l'avertissement"
                  : "Confirmer la sanction"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale annulation de sanction ───────────────────────────────────── */}
      <Dialog
        open={cancelSanctionTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelSanctionTarget(null)
            setCancelSanctionReason("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annuler la sanction</DialogTitle>
            <DialogDescription>
              {withMatricule(cancelSanctionTarget?.teacher.teacherName ?? "", cancelSanctionTarget?.teacher.teacherMatricule)} - {cancelSanctionTarget?.session.subject} du{" "}
              {cancelSanctionTarget ? formatDate(cancelSanctionTarget.session.date) : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              value={cancelSanctionReason}
              onChange={(event) => setCancelSanctionReason(event.target.value)}
              placeholder="Motif de l'annulation (ex: erreur de saisie, situation résolue...)"
            />
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Le cours sera à nouveau comptabilisé et le professeur recevra une notification d'information.</span>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCancelSanctionTarget(null)
                setCancelSanctionReason("")
              }}
            >
              Fermer
            </Button>
            <Button
              type="button"
              disabled={cancelSanctionMutation.isPending || cancelSanctionReason.trim().length < 3 || !cancelSanctionTarget}
              onClick={() => {
                if (!cancelSanctionTarget) return
                cancelSanctionMutation.mutate({
                  attendanceId: cancelSanctionTarget.session.attendanceId,
                  reason: cancelSanctionReason.trim(),
                })
              }}
            >
              {cancelSanctionMutation.isPending ? "Annulation..." : "Confirmer l'annulation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale annulation d'une décision ────────────────────────────────── */}
      <Dialog
        open={cancelDecisionTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelDecisionTarget(null)
            setCancelDecisionReason("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annuler la décision</DialogTitle>
            <DialogDescription>
              {cancelDecisionTarget ? `${withMatricule(cancelDecisionTarget.teacherName, cancelDecisionTarget.teacherMatricule)} - ${cancelDecisionTarget.courseDisplay} du ${formatDate(cancelDecisionTarget.date)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              value={cancelDecisionReason}
              onChange={(event) => setCancelDecisionReason(event.target.value)}
              placeholder="Motif de l'annulation (ex: erreur de clic, nouvelle information...)"
              aria-label="Motif de l'annulation de la décision"
            />
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Le cours revient en attente de décision et ne compte plus dans la paie tant que vous ne l'avez pas décidé à nouveau.
                Le professeur recevra une notification. Impossible si le salaire du mois a déjà été versé.
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCancelDecisionTarget(null)
                setCancelDecisionReason("")
              }}
            >
              Fermer
            </Button>
            <Button
              type="button"
              disabled={cancelDecisionMutation.isPending || cancelDecisionReason.trim().length < 3 || !cancelDecisionTarget}
              onClick={() => {
                if (!cancelDecisionTarget) return
                cancelDecisionMutation.mutate({
                  attendanceId: cancelDecisionTarget.attendanceId,
                  reason: cancelDecisionReason.trim(),
                })
              }}
            >
              {cancelDecisionMutation.isPending ? "Annulation..." : "Confirmer l'annulation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modale confirmation tolérance en masse ──────────────────────────── */}
      <Dialog
        open={bulkWarnTarget !== null}
        onOpenChange={(open) => !open && setBulkWarnTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulkWarnTarget?.scope === "all"
                ? "Tolérer tous avec un avertissement"
                : `Tolérer tous les cours de ${bulkWarnTarget?.scope === "teacher" ? withMatricule(bulkWarnTarget.teacherName, bulkWarnTarget.teacherMatricule) : ""}`}
            </DialogTitle>
            <DialogDescription>
              {bulkWarnImpact.eligibleCount === 0
                ? "Aucun cours éligible : toutes les sessions sont déjà traitées."
                : bulkWarnTarget?.scope === "all"
                  ? `Vous êtes sur le point de tolérer ${bulkWarnImpact.eligibleCount} cours sans scan de fin pour ${bulkWarnImpact.teacherCount} professeur(s).`
                  : `Vous êtes sur le point de tolérer ${bulkWarnImpact.eligibleCount} cours sans scan de fin.`}
            </DialogDescription>
          </DialogHeader>
          {bulkWarnImpact.eligibleCount > 0 ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 space-y-2">
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-medium">Conséquences de cette action :</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      <li>Ces sessions seront marquées « Toléré ».</li>
                      <li>{bulkWarnImpact.teacherCount > 1 ? "Les professeurs" : "Le professeur"} recevr{bulkWarnImpact.teacherCount > 1 ? "ont" : "a"} une notification {smsEnabled ? "par SMS et email" : "par email (SMS non inclus dans le plan)"}.</li>
                      <li>Aucune heure n'est retirée : ni les salaires des vacataires ni les heures effectuées ne changent.</li>
                      <li>Les sanctions et tolérances déjà appliquées ne seront pas modifiées.</li>
                    </ul>
                  </div>
                </div>
              </div>
              {bulkWarnTarget?.scope === "all" && bulkWarnImpact.teachers.length > 0 ? (
                <div className="rounded-lg border border-border p-3 text-sm">
                  <p className="text-muted-foreground mb-1">Professeurs concernés :</p>
                  <ul className="space-y-0.5">
                    {bulkWarnImpact.teachers.map((t) => (
                      <li key={t.teacherId} className="flex justify-between gap-2">
                        <span className="truncate">{withMatricule(t.teacherName, t.teacherMatricule)}</span>
                        <span className="text-muted-foreground shrink-0">
                          {countEligibleSessions(t)} cours
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkWarnTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={warnMutation.isPending || bulkWarnImpact.eligibleCount === 0}
              onClick={confirmBulkWarn}
            >
              {warnMutation.isPending ? "Traitement..." : "Confirmer et tolérer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </>
  )
}
