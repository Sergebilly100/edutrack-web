import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { useEffect, useMemo, useRef, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router-dom"
import { ChevronLeft, ChevronRight, Download, Info, TriangleAlert } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { salaryPageSubtitle, salaryHavMessage } from "@/modules/salaries/salaries.wording"
import { SalaryTypeTabsList } from "@/modules/salaries/components/SalaryTypeTabsList"
import { SalaryTableSkeleton } from "@/modules/salaries/components/SalaryTableSkeleton"
import { HoursAwaitingNotice } from "@/modules/salaries/components/HoursAwaitingNotice"
import { MarkPaidDialog } from "@/modules/salaries/components/MarkPaidDialog"
import { SalaryDetailsDialog } from "@/modules/salaries/components/SalaryDetailsDialog"
import {
  STALE_TIME,
  attendanceStatusMeta,
  formatSalaryDescriptor,
  getSchoolYearBounds,
  getStatusBadgeClass,
  resolveDownloadFileName,
  summarizeSalaryType,
  toDisplayedStatus,
  toSalaryRowStatus,
} from "@/modules/salaries/salaries.helpers"
import { useToast } from "@/components/ui/use-toast"
import { triggerPdfExportDownload } from "@/shared/api/pdfExport.api"
import { cn } from "@/lib/utils"
import {
  computeSalaries,
  formatMonthLabel,
  getCurrentMonth,
  getExportJobStatus,
  getNextMonth,
  getPreviousMonth,
  getRecentMonthOptions,
  getSalarySummary,
  getSalaryUnpaidAlerts,
  getTeacherPaymentHistory,
  getTeacherSalaryDetails,
  isFutureMonth,
  queueBulkSalaryExport,
  queuePaymentHistoryExport,
  updateSalaryStatus,
  bulkMarkSalariesPaid,
  type SalaryTeacherDetails,
  type SalarySummaryItem,
  type UpdateSalaryStatusInput,
} from "@/modules/salaries/salaries.api"
import { useBulkSelection } from "@/shared/hooks/useBulkSelection"
import { usePendingValidationCount } from "@/shared/hooks/usePendingValidationCount"
import { useSchoolYearMonths } from "@/shared/hooks/useSchoolYearMonths"
import { SalarySummaryCards } from "@/modules/salaries/components/SalarySummaryCards"
import { SalariesStatsCards } from "@/modules/salaries/components/SalariesStatsCards"
import { SalaryExportSection } from "@/modules/salaries/components/SalaryExportSection"
import { withMatricule } from "@/shared/utils/person-name"
import { ContextualHelp, EmptyState, OfflineGuard, OfflineIndicator, QueryErrorState, SalaryRow, emptyStateIcons } from "@/shared/components"
import { HEADER_CONTROL_HEIGHT, HeaderAction, PageHeader } from "@/shared/components/PageHeader"
import { formatDateTimeFr } from "@/shared/utils/formatting"
import { TourGuide } from "@/shared/components/TourGuide"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import {
  OfflineMutationQueuedError,
  useOfflineMutation,
} from "@/shared/hooks/useOfflineMutation"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { OFFLINE_QUEUE_KEYS } from "@/shared/store/offline-processors"
import { formatFcfa } from "@/shared/utils/formatting"
import { formatDecimalHours } from "@/shared/utils/time"
import { generateId } from "@/shared/utils/generateId"
import { salariesTourSteps } from "@/shared/lib/tour-steps"
import { userMessageOf } from "@/shared/api/api-error"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { getAvatarColor, getInitials } from "@/shared/utils/avatar"

// Tooltip pour les actions qui restent online-only (exports, paiement
// permanent qui nécessite un GET intermédiaire pour récupérer le salaryRecordId).
const OFFLINE_ACTION_TITLE = "Indisponible hors ligne - réessayer une fois reconnecté."

export default function SalariesPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const { isOnline } = useNetworkStatus()
  const tour = useTourGuide("salaries", true)
  const canComputeSalaries = hasPermission("salary.compute")
  const canMarkSalaryAsPaid = hasPermission("salary.mark_paid")
  const canExportSalaries = hasPermission("salary.export")
  const canViewValidations = hasPermission("validations.view")

  const bulkSelection = useBulkSelection<string>()
  const bulkPermanentSelection = useBulkSelection<string>()
  // Un seul état pilote la fenêtre de paiement groupé : jamais deux fenêtres ni deux barres en même temps.
  const [bulkPayGroup, setBulkPayGroup] = useState<"vacataire" | "permanent" | null>(null)
  const bulkPayDialogOpen = bulkPayGroup === "vacataire"
  const bulkPermanentPayDialogOpen = bulkPayGroup === "permanent"
  const setBulkPayDialogOpen = (open: boolean) => setBulkPayGroup(open ? "vacataire" : null)
  const setBulkPermanentPayDialogOpen = (open: boolean) => setBulkPayGroup(open ? "permanent" : null)
  // Sélectionner un groupe annule la sélection de l'autre et ferme la fenêtre précédente.
  const selectingVacataires = (apply: () => void) => {
    bulkPermanentSelection.clearSelection()
    setBulkPayGroup(null)
    apply()
  }
  const selectingPermanents = (apply: () => void) => {
    bulkSelection.clearSelection()
    setBulkPayGroup(null)
    apply()
  }

  // Escape annule la sélection bulk active (vacataires et permanents)
  useEffect(() => {
    if (bulkSelection.selectedCount === 0 && bulkPermanentSelection.selectedCount === 0) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        bulkSelection.clearSelection()
        setBulkPayDialogOpen(false)
        bulkPermanentSelection.clearSelection()
        setBulkPermanentPayDialogOpen(false)
      }
    }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [bulkSelection, bulkPermanentSelection])

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth)
  const [computeDialogOpen, setComputeDialogOpen] = useState(false)
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [selectedSalaryRow, setSelectedSalaryRow] = useState<SalarySummaryItem | null>(null)
  const [payDialogDetails, setPayDialogDetails] = useState<SalaryTeacherDetails | null>(null)
  const [payDialogDetailsLoading, setPayDialogDetailsLoading] = useState(false)
  const [payDialogDetailsError, setPayDialogDetailsError] = useState(false)
  const [payTargetMonth, setPayTargetMonth] = useState(getCurrentMonth)
  const [paymentNotes, setPaymentNotes] = useState("")
  const [exportJobId, setExportJobId] = useState<string | null>(null)
  const [bulkExportDialogOpen, setBulkExportDialogOpen] = useState(false)
  const [bulkExportTarget, setBulkExportTarget] = useState<string>("all")
  const [bulkPeriodFrom, setBulkPeriodFrom] = useState(getCurrentMonth)
  const [bulkPeriodTo, setBulkPeriodTo] = useState(getCurrentMonth)
  const [bulkChiefBox, setBulkChiefBox] = useState(false)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [detailsRow, setDetailsRow] = useState<SalarySummaryItem | null>(null)
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false)
  const [historyTeacherRow, setHistoryTeacherRow] = useState<SalarySummaryItem | null>(null)
  const [historySelectedMonth, setHistorySelectedMonth] = useState(getCurrentMonth)
  const [vacatairePage, setVacatairePage] = useState(1)
  const [fixedPage, setFixedPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState("")
  const [activeType, setActiveType] = useState<"vacataire" | "permanent">("vacataire")
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "pending" | "partial">("all")
  const [sortBy, setSortBy] = useState<"name" | "hours" | "amount">("name")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const lastNotifiedExportJobIdRef = useRef<string | null>(null)
  const pageSize = 10

  const schoolYear = useSchoolYearMonths()
  const monthOptions = useMemo(() => {
    const today = getCurrentMonth()
    if (schoolYear.bounds && schoolYear.monthsInYear.length > 0) {
      return schoolYear.monthsInYear.filter((m) => m <= today)
    }
    return getRecentMonthOptions(today, 18)
  }, [schoolYear.bounds, schoolYear.monthsInYear])
  const payMonthOptions = useMemo(() => {
    const current = getCurrentMonth()
    const minus1 = getPreviousMonth(current)
    const minus2 = getPreviousMonth(minus1)
    const plus1 = getNextMonth(current)
    return [minus2, minus1, current, plus1]
  }, [])

  const salarySummaryQuery = useQuery({
    queryKey: ["salaries", "summary", selectedMonth],
    queryFn: () => getSalarySummary(selectedMonth),
    staleTime: STALE_TIME,
    // Changement de mois : on garde l'affichage du mois précédent (atténué) au lieu de repasser par un écran vide.
    placeholderData: keepPreviousData,
  })
  // Vrai tant que les lignes affichées sont celles du mois précédent : aucune action ne doit les viser.
  const isMonthSwitching = salarySummaryQuery.isPlaceholderData

  const unpaidAlertsQuery = useQuery({
    queryKey: ["salaries", "unpaid-alerts", getCurrentMonth()],
    queryFn: () => getSalaryUnpaidAlerts(getCurrentMonth()),
    staleTime: STALE_TIME,
  })

  const validationCountQuery = usePendingValidationCount({ enabled: canViewValidations })

  const exportJobQuery = useQuery({
    queryKey: ["salaries", "export-job", exportJobId],
    queryFn: () => getExportJobStatus(exportJobId ?? ""),
    enabled: Boolean(exportJobId),
    staleTime: 0,
    refetchInterval: (query) => {
      const state = query.state.data?.state
      if (!state) {
        return 2000
      }

      return state === "done" || state === "failed" ? false : 2000
    },
  })

  const computeMutation = useOfflineMutation<
    { month: string; updatedCount: number },
    string
  >(computeSalaries, {
    queueKey: OFFLINE_QUEUE_KEYS.salaryCompute,
  })

  const runCompute = async (options: { auto?: boolean } = {}) => {
    try {
      const result = await computeMutation.mutateAsync(selectedMonth)
      setComputeDialogOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["salaries", "summary", selectedMonth] })
      await queryClient.invalidateQueries({ queryKey: ["salaries-stats", selectedMonth] })
      toast({
        title: options.auto ? "Salaires mis à jour automatiquement" : "Calcul terminé",
        description: `${result.updatedCount} fiche${result.updatedCount > 1 ? "s" : ""} salaire${result.updatedCount > 1 ? "s" : ""} recalculée${result.updatedCount > 1 ? "s" : ""}.`,
      })
    } catch (error) {
      if (error instanceof OfflineMutationQueuedError) {
        setComputeDialogOpen(false)
        toast({
          title: "Calcul en attente",
          description: "Le recalcul sera lancé dès le retour du réseau.",
        })
        return
      }
      toast({
        title: "Erreur",
        description: "Impossible de recalculer les salaires.",
        variant: "destructive",
      })
    }
  }

  const markPaidMutation = useOfflineMutation<void, UpdateSalaryStatusInput>(
    updateSalaryStatus,
    {
      queueKey: OFFLINE_QUEUE_KEYS.salaryMarkPaid,
    }
  )

  const bulkMarkPaidMutation = useMutation({
    mutationFn: (items: { recordId: string; hoursToPay: number }[]) =>
      bulkMarkSalariesPaid({ items }),
    onSuccess: async (result) => {
      setBulkPayDialogOpen(false)
      bulkSelection.clearSelection()
      await queryClient.invalidateQueries({ queryKey: ["salaries", "summary", selectedMonth] })
      await queryClient.invalidateQueries({ queryKey: ["salaries-stats", selectedMonth] })
      if (result.skipped > 0) {
        toast({
          title: `${result.paid} paiement(s) enregistré(s)`,
          description: `${result.skipped} ligne(s) ignorée(s) (déjà payée ou erreur).`,
        })
      } else {
        toast({ title: `${result.paid} salaire(s) marqué(s) comme payés` })
      }
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible d'effectuer les paiements groupés.",
        variant: "destructive",
      })
    },
  })

  const bulkMarkPermanentPaidMutation = useMutation({
    mutationFn: (items: { recordId: string; hoursToPay: number }[]) =>
      bulkMarkSalariesPaid({ items }),
    onSuccess: async (result) => {
      setBulkPermanentPayDialogOpen(false)
      bulkPermanentSelection.clearSelection()
      await queryClient.invalidateQueries({ queryKey: ["salaries", "summary", selectedMonth] })
      await queryClient.invalidateQueries({ queryKey: ["salaries-stats", selectedMonth] })
      if (result.skipped > 0) {
        toast({
          title: `${result.paid} paiement(s) enregistré(s)`,
          description: `${result.skipped} ligne(s) ignorée(s) (déjà payée ou erreur).`,
        })
      } else {
        toast({ title: `${result.paid} salaire(s) permanent(s) marqué(s) comme payés` })
      }
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible d'effectuer les paiements groupés des permanents.",
        variant: "destructive",
      })
    },
  })

  const closePayDialog = () => {
    setPayDialogOpen(false)
    setSelectedSalaryRow(null)
    setPayDialogDetails(null)
    setPayDialogDetailsLoading(false)
    setPayDialogDetailsError(false)
    setPaymentNotes("")
  }

  const invalidateSalaryQueriesAfterPayment = async () => {
    await queryClient.invalidateQueries({ queryKey: ["salaries", "summary", selectedMonth] })
    await queryClient.invalidateQueries({ queryKey: ["salaries", "summary", payTargetMonth] })
    await queryClient.invalidateQueries({ queryKey: ["salaries-stats", selectedMonth] })
    await queryClient.invalidateQueries({ queryKey: ["salaries-stats", payTargetMonth] })
  }

  const runMarkPaid = async (input: {
    recordId: string
    notes?: string
    hoursToPay?: number
  }) => {
    try {
      await markPaidMutation.mutateAsync({
        recordId: input.recordId,
        status: "paid",
        notes: input.notes,
        hoursToPay: input.hoursToPay,
        // Même clé pour l'envoi et un éventuel rejeu hors ligne (audit F-T5-04).
        requestId: generateId(), // clé anti-doublon générée au clic
      })
      closePayDialog()
      await invalidateSalaryQueriesAfterPayment()
      toast({ title: "Salaire marqué comme payé" })
    } catch (error) {
      if (error instanceof OfflineMutationQueuedError) {
        closePayDialog()
        toast({
          title: "Paiement en attente",
          description:
            "L'opération sera envoyée au serveur dès le retour du réseau.",
        })
        return
      }
      const message =
        typeof error === "object" &&
        error !== null &&
        "response" in error &&
        typeof (error as { response?: { data?: { code?: string } } }).response?.data?.code === "string" &&
        (error as { response?: { data?: { code?: string } } }).response?.data?.code === "SALARY_ALREADY_PAID_FOR_MONTH"
          ? "Ce mois est déjà payé pour ce professeur."
          : "Impossible de mettre à jour le statut du salaire."
      toast({
        title: "Erreur",
        description: message,
        variant: "destructive",
      })
    }
  }

  const computeAndMarkPaidMutation = useMutation({
    mutationFn: async (input: { teacherId: string; month: string; notes?: string }) => {
      // Étape 1 : recalcul de la fiche pour ce mois
      await computeSalaries(input.month)
      // Étape 2 : récupération du salaryRecordId fraîchement calculé
      const summary = await getSalarySummary(input.month)
      const teacherMonth = summary.items.find((item) => item.teacherId === input.teacherId)

      if (!teacherMonth?.salaryRecordId) {
        // Pas de fiche → le prof n'a pas de données ce mois (congé, etc.)
        throw new Error("SALARY_RECORD_NOT_READY")
      }
      if (teacherMonth.status === "paid" && !teacherMonth.isPartiallyPaid) {
        // Doublon : déjà payé ce mois
        throw new Error("SALARY_ALREADY_PAID_FOR_MONTH")
      }

      // Étape 3 : marquer comme payé
      await updateSalaryStatus({
        recordId: teacherMonth.salaryRecordId,
        status: "paid",
        notes: input.notes,
        requestId: generateId(), // clé anti-doublon générée au clic
      })
    },
    onSuccess: async () => {
      closePayDialog()
      await invalidateSalaryQueriesAfterPayment()
      toast({ title: "Salaire marqué comme payé" })
    },
    onError: (error: unknown) => {
      const code =
        userMessageOf(error, "")
      const description =
        code === "SALARY_RECORD_NOT_READY"
          ? "Le salaire de ce mois n'est pas prêt pour le paiement."
          : code === "SALARY_ALREADY_PAID_FOR_MONTH"
            ? "Ce mois est déjà payé pour ce professeur."
            : "Impossible de finaliser le paiement pour le mois sélectionné."
      toast({ title: "Erreur", description, variant: "destructive" })
    },
  })

  const exportBulkMutation = useMutation({
    mutationFn: (input: { periodFrom: string; periodTo: string; teacherId?: string; includeChiefBox?: boolean }) =>
      queueBulkSalaryExport(input),
    onSuccess: ({ jobId }) => {
      setExportJobId(jobId)
      setBulkExportDialogOpen(false)
      toast({
        title: "Export lancé",
        description: "Le bilan multi-période est en cours de génération.",
      })
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible de lancer l'export du bilan.",
        variant: "destructive",
      })
    },
  })

  const exportPaymentHistoryMutation = useMutation({
    mutationFn: (input: { teacherId: string; periodFrom: string; periodTo: string }) =>
      queuePaymentHistoryExport(input),
    onSuccess: ({ jobId }) => {
      setExportJobId(jobId)
      setHistoryDialogOpen(false)
      toast({
        title: "Export lancé",
        description: "L'historique des paiements (PDF) est en cours de génération.",
      })
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible de lancer l'export de l'historique des paiements.",
        variant: "destructive",
      })
    },
  })

  const detailsMutation = useMutation({
    mutationFn: (teacherId: string) => getTeacherSalaryDetails(teacherId, selectedMonth),
  })

  const paymentHistoryMutation = useMutation({
    mutationFn: (teacherId: string) => getTeacherPaymentHistory(teacherId, 2000),
  })

  const items = salarySummaryQuery.data?.items ?? []

  const vacataireSummary = useMemo(() => summarizeSalaryType(items, "vacataire"), [items])
  const permanentSummary = useMemo(() => summarizeSalaryType(items, "permanent"), [items])
  // Types concernés : ceux de l'effectif actif de l'école, plus ceux qui ont une fiche ce mois
  // (professeur parti depuis, ancien contrat). Inconnus tant que le résumé n'est pas chargé.
  const hasSummary = salarySummaryQuery.data !== undefined
  const roster = salarySummaryQuery.data?.roster
  const presence = hasSummary
    ? {
        vacataire: (roster?.vacataire ?? 0) > 0 || vacataireSummary.count > 0,
        permanent: (roster?.permanent ?? 0) > 0 || permanentSummary.count > 0,
      }
    : null
  const hasAnyTeacher = Boolean(presence?.vacataire || presence?.permanent)
  // Les onglets n'existent que s'il y a les deux types de professeurs (liste complète, hors filtres de recherche).
  const showTypeTabs = Boolean(presence?.vacataire && presence.permanent)
  const visibleType: "vacataire" | "permanent" = showTypeTabs
    ? activeType
    : presence?.permanent
      ? "permanent"
      : "vacataire"
  // Changer d'onglet annule la sélection groupée : jamais de paiement groupé sur des lignes devenues invisibles.
  const changeTypeTab = (value: string) => {
    bulkSelection.clearSelection()
    bulkPermanentSelection.clearSelection()
    setBulkPayGroup(null)
    setActiveType(value === "permanent" ? "permanent" : "vacataire")
  }

  // Filtrage et tri
  const filteredAndSortedItems = useMemo(() => {
    let filtered = items

    // Filtre par recherche (nom ou matricule du professeur)
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter((item) =>
        item.teacherName.toLowerCase().includes(query) ||
        (item.teacherMatricule ?? "").toLowerCase().includes(query)
      )
    }

    // Filtre par statut
    if (statusFilter !== "all") {
      if (statusFilter === "paid") {
        filtered = filtered.filter((item) => item.status === "paid" && !item.isPartiallyPaid)
      } else if (statusFilter === "pending") {
        filtered = filtered.filter((item) => item.status === "pending")
      } else if (statusFilter === "partial") {
        filtered = filtered.filter((item) => item.isPartiallyPaid)
      }
    }

    // Tri
    filtered.sort((a, b) => {
      let comparison = 0
      if (sortBy === "name") {
        comparison = a.teacherName.localeCompare(b.teacherName)
      } else if (sortBy === "hours") {
        comparison = (a.hoursDone ?? 0) - (b.hoursDone ?? 0)
      } else if (sortBy === "amount") {
        comparison = (a.totalFcfa ?? 0) - (b.totalFcfa ?? 0)
      }
      return sortOrder === "asc" ? comparison : -comparison
    })

    return filtered
  }, [items, searchQuery, statusFilter, sortBy, sortOrder])

  const vacataireRows = useMemo(
    () => filteredAndSortedItems.filter((item) => item.teacherType === "vacataire"),
    [filteredAndSortedItems]
  )

  // Lignes éligibles à la sélection bulk : vacataires avec fiche, heures restantes et non entièrement payés
  const bulkSelectableRows = useMemo(
    () =>
      vacataireRows.filter(
        (row) =>
          canMarkSalaryAsPaid &&
          row.salaryRecordId &&
          row.hoursDone > 0 &&
          (row.totalFcfa ?? 0) > 0 &&
          row.status !== "paid" &&
          row.status !== "nothing_to_pay"
      ),
    [vacataireRows, canMarkSalaryAsPaid]
  )
  const bulkSelectableIds = useMemo(
    () => bulkSelectableRows.map((row) => row.salaryRecordId as string),
    [bulkSelectableRows]
  )

  const permanentRows = useMemo(
    () => filteredAndSortedItems.filter((item) => item.teacherType === "permanent"),
    [filteredAndSortedItems]
  )

  // Lignes éligibles au paiement groupé pour les permanents : fiche calculée, montant > 0, non entièrement payés
  const bulkSelectablePermanentRows = useMemo(
    () =>
      permanentRows.filter(
        (row) =>
          canMarkSalaryAsPaid &&
          row.salaryRecordId &&
          (row.totalFcfa ?? 0) > 0 &&
          row.status !== "paid" &&
          row.status !== "nothing_to_pay"
      ),
    [permanentRows, canMarkSalaryAsPaid]
  )
  const bulkSelectablePermanentIds = useMemo(
    () => bulkSelectablePermanentRows.map((row) => row.salaryRecordId as string),
    [bulkSelectablePermanentRows]
  )

  const toPayVacataire = useMemo(
    () => vacataireRows
      .filter((item) => item.status !== "nothing_to_pay" && item.totalFcfa !== null)
      .reduce((sum, item) => sum + (item.totalFcfa ?? 0) - item.amountAlreadyPaid, 0),
    [vacataireRows]
  )
  const toPayPermanent = useMemo(
    () => permanentRows
      .filter((item) => item.status !== "nothing_to_pay" && item.totalFcfa !== null)
      .reduce((sum, item) => sum + (item.totalFcfa ?? 0) - item.amountAlreadyPaid, 0),
    [permanentRows]
  )

  const vacataireTotalPages = Math.max(1, Math.ceil(vacataireRows.length / pageSize))
  const fixedTotalPages = Math.max(1, Math.ceil(permanentRows.length / pageSize))
  const vacataireCurrentPage = Math.min(vacatairePage, vacataireTotalPages)
  const fixedCurrentPage = Math.min(fixedPage, fixedTotalPages)
  const pagedVacataireRows = useMemo(() => {
    const start = (vacataireCurrentPage - 1) * pageSize
    return vacataireRows.slice(start, start + pageSize)
  }, [vacataireCurrentPage, vacataireRows])
  const pagedPermanentRows = useMemo(() => {
    const start = (fixedCurrentPage - 1) * pageSize
    return permanentRows.slice(start, start + pageSize)
  }, [fixedCurrentPage, permanentRows])

  // montant restant à payer = totalFcfa - amountAlreadyPaid,
  // ce qui gère correctement les paiements partiels
  const totalPending = useMemo(
    () =>
      vacataireRows.reduce((acc, row) => {
        // Exclure les lignes déjà entièrement payées ou sans montant dû
        if (row.status === "paid" || row.status === "nothing_to_pay") {
          return acc
        }
        // Pour un partiellement payé : seule la portion restante est "en attente"
        const remaining = Math.max(0, (row.totalFcfa ?? 0) - row.amountAlreadyPaid)
        return acc + remaining
      }, 0),
    [vacataireRows]
  )

  // on somme amountAlreadyPaid pour tous les vacataires ayant reçu un paiement,
  // quel que soit leur status (paid OU isPartiallyPaid avec pending).
  // amountAlreadyPaid est maintenant disponible.
  const totalPaid = useMemo(
    () =>
      vacataireRows.reduce((acc, row) => {
        // amountAlreadyPaid = ce qui a été effectivement versé.
        // On l'inclut si > 0, indépendamment du status (gère les partiels).
        const paid = row.amountAlreadyPaid
        if (paid <= 0) {
          return acc
        }
        return acc + paid
      }, 0),
    [vacataireRows]
  )
  const unpaidAlert = unpaidAlertsQuery.data

  // Fiches manquantes ou périmées (pointages modifiés depuis le dernier calcul) : sans recalcul, les paiements
  // ne peuvent pas être validés et l'écran peut afficher « rien à payer » à tort.
  const staleRecordsCount = useMemo(
    () => (isMonthSwitching ? 0 : items.filter((item) => item.needsRecalculation).length),
    [items, isMonthSwitching]
  )
  const autoComputedMonthsRef = useRef(new Set<string>())

  const isSelectedMonthFuture = isFutureMonth(selectedMonth)

  // Automatisation : une seule tentative par mois affiché, pour les utilisateurs autorisés à calculer.
  // En cas d'échec ou sans droit de calcul, le bandeau ci-dessous prend le relais.
  useEffect(() => {
    if (!canComputeSalaries || !isOnline || isSelectedMonthFuture) return
    if (!salarySummaryQuery.isSuccess || staleRecordsCount === 0) return
    if (autoComputedMonthsRef.current.has(selectedMonth) || computeMutation.isPending) return
    autoComputedMonthsRef.current.add(selectedMonth)
    void runCompute({ auto: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runCompute est recréée à chaque rendu ; la garde par mois évite toute boucle
  }, [canComputeSalaries, isOnline, isSelectedMonthFuture, salarySummaryQuery.isSuccess, staleRecordsCount, selectedMonth])
  const teacherOptions = useMemo(
    () => items.map((item) => ({ id: item.teacherId, label: withMatricule(item.teacherName, item.teacherMatricule) })),
    [items]
  )

  const loadPayDialogDetails = async (teacherId: string, month: string) => {
    setPayDialogDetailsLoading(true)
    setPayDialogDetailsError(false)
    try {
      const details = await getTeacherSalaryDetails(teacherId, month)
      setPayDialogDetails(details)
    } catch {
      setPayDialogDetailsError(true)
      toast({
        title: "Erreur",
        description: "Impossible de charger les informations de paiement détaillées.",
        variant: "destructive",
      })
    } finally {
      setPayDialogDetailsLoading(false)
    }
  }

  // logique claire :
  // 1. Si vacataire sans salaryRecordId → on tente le compute automatique
  // 2. Si toujours pas de salaryRecordId après compute → toast + sortie
  // 3. Si OK → ouvrir le dialog
  // Note : on n'utilise plus de mutation de paramètre (let + réassignation propre)
  const openMarkPaidDialog = async (initialRow: SalarySummaryItem) => {
    // Défense en profondeur : l'API refuse de toute façon sans salary.mark_paid.
    if (!canMarkSalaryAsPaid || isMonthSwitching) return
    // On travaille sur une copie locale pour éviter la mutation du paramètre
    let row: SalarySummaryItem = initialRow

    // Un vacataire sans salaryRecordId n'a pas encore de fiche calculée.
    // On tente un compute automatique pour créer la fiche avant d'ouvrir le dialog.
    if (row.teacherType !== "permanent" && !row.salaryRecordId) {
      try {
        // computeSalaries crée ou met à jour salary_records pour ce mois
        await computeSalaries(selectedMonth)
        // On recharge le résumé pour récupérer le salaryRecordId fraîchement créé
        const freshSummary = await getSalarySummary(selectedMonth)
        const freshRow = freshSummary.items.find((item) => item.teacherId === initialRow.teacherId)

        if (!freshRow?.salaryRecordId) {
          // Aucune heure enregistrée ce mois : impossible de créer une fiche
          toast({
            title: "Action indisponible",
            description: "Aucune heure enregistrée ce mois pour ce vacataire.",
            variant: "destructive",
          })
          return
        }

        // On continue avec la ligne fraîche qui contient le salaryRecordId
        row = freshRow
      } catch {
        toast({
          title: "Erreur",
          description: "Impossible de préparer la fiche de salaire pour le paiement.",
          variant: "destructive",
        })
        return
      }
    }

    // Ici row.salaryRecordId est garanti non-null pour les vacataires
    setSelectedSalaryRow(row)
    setPayDialogDetails(null)
    setPaymentNotes("")

    const initialMonth =
      row.teacherType === "permanent"
        ? payMonthOptions.includes(selectedMonth)
          ? selectedMonth
          : getCurrentMonth()
        : selectedMonth

    setPayTargetMonth(initialMonth)
    setPayDialogOpen(true)
    await loadPayDialogDetails(row.teacherId, initialMonth)
  }

  const openDetailsDialog = async (row: SalarySummaryItem) => {
    setDetailsRow(row)
    setDetailsDialogOpen(true)
    try {
      await detailsMutation.mutateAsync(row.teacherId)
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible de charger les détails du salaire.",
        variant: "destructive",
      })
    }
  }

  const openHistoryDialog = async (row: SalarySummaryItem) => {
    setHistoryTeacherRow(row)
    setHistorySelectedMonth(selectedMonth)
    paymentHistoryMutation.reset()
    setHistoryDialogOpen(true)
    try {
      await paymentHistoryMutation.mutateAsync(row.teacherId)
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible de charger l'historique des paiements.",
        variant: "destructive",
      })
    }
  }

  const exportFileName = useMemo(
    () => resolveDownloadFileName(exportJobQuery.data?.downloadUrl ?? null),
    [exportJobQuery.data?.downloadUrl]
  )
  const historyMonthOptions = useMemo(() => {
    const fromHistory = paymentHistoryMutation.data?.items.map((item) => item.month) ?? []
    return Array.from(new Set([selectedMonth, ...fromHistory])).sort((a, b) => b.localeCompare(a))
  }, [paymentHistoryMutation.data?.items, selectedMonth])
  const displayedHistoryItems = useMemo(() => {
    const items = paymentHistoryMutation.data?.items ?? []
    if (historyTeacherRow?.teacherType !== "vacataire") {
      return items
    }
    return items.filter((item) => item.month === historySelectedMonth)
  }, [historySelectedMonth, historyTeacherRow?.teacherType, paymentHistoryMutation.data?.items])
  const handleDownloadExport = () => {
    const downloadUrl = exportJobQuery.data?.downloadUrl
    if (!downloadUrl) {
      return
    }

    triggerPdfExportDownload(downloadUrl, exportFileName ?? "export-salaires.pdf")
  }

  useEffect(() => {
    const exportState = exportJobQuery.data?.state
    const exportDownloadUrl = exportJobQuery.data?.downloadUrl
    if (exportState !== "done" || !exportDownloadUrl || !exportJobId) {
      return
    }

    if (lastNotifiedExportJobIdRef.current === exportJobId) {
      return
    }

    lastNotifiedExportJobIdRef.current = exportJobId
    toast({
      title: "Export prêt",
      description: "Le fichier est prêt. Vous pouvez lancer le téléchargement.",
    })
  }, [exportJobId, exportJobQuery.data?.downloadUrl, exportJobQuery.data?.state, toast])

  return (
    <>
      <OfflineIndicator offlineCapable />
      <TourGuide
        steps={salariesTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />

      <div className="space-y-4 animate-fade-in" data-testid="salaries-page">
        <div className="space-y-4">
          <PageHeader
            title="Gestion des salaires"
            subtitle={salaryPageSubtitle(presence)}
            actions={
              <>
              <div className="flex items-center gap-2" data-tour="salaries-month">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={Boolean(schoolYear.bounds && getPreviousMonth(selectedMonth) < schoolYear.bounds.minMonth)}
                  onClick={() => setSelectedMonth((current) => getPreviousMonth(current))}
                  aria-label="Mois précédent"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>

                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className={`${HEADER_CONTROL_HEIGHT} w-[210px] max-[359px]:w-[190px]`} data-testid="salaries-month-select-trigger" aria-label="Mois de paie">
                    <SelectValue placeholder="Sélectionner un mois" />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map((option) => (
                      <SelectItem key={option} value={option}>
                        {formatMonthLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  // On ne peut pas consulter un mois futur : le salaire se calcule
                  // sur des pointages passés. Le bouton est désactivé dès que le
                  // mois suivant dépasserait le mois courant.
                  disabled={isFutureMonth(getNextMonth(selectedMonth))}
                  onClick={() =>
                    setSelectedMonth((current) =>
                      isFutureMonth(getNextMonth(current)) ? current : getNextMonth(current)
                    )
                  }
                  aria-label="Mois suivant"
                  title={isFutureMonth(getNextMonth(selectedMonth)) ? "Mois futur indisponible" : undefined}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              {canExportSalaries ? (
                <Button
                  type="button"
                  variant="outline"
                  className={HEADER_CONTROL_HEIGHT}
                  onClick={() => {
                    setBulkExportTarget("all")
                    setBulkPeriodFrom(selectedMonth)
                    setBulkPeriodTo(selectedMonth)
                    setBulkExportDialogOpen(true)
                  }}
                  disabled={exportBulkMutation.isPending || !isOnline}
                  title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
                  data-testid="salaries-export-school-button"
                  data-tour="salaries-export"
                >
                  Export bilan PDF
                </Button>
              ) : null}
                {canComputeSalaries ? (
                  <HeaderAction
                    note={!isMonthSwitching && salarySummaryQuery.data?.lastComputedAt ? `Dernier calcul : ${formatDateTimeFr(salarySummaryQuery.data.lastComputedAt)}` : undefined}
                  >
                    <Button
                      type="button"
                      className={HEADER_CONTROL_HEIGHT}
                      onClick={() => setComputeDialogOpen(true)}
                      disabled={isSelectedMonthFuture || computeMutation.isPending}
                      data-testid="salaries-compute-button"
                      data-tour="salaries-compute"
                    >
                      Calculer les salaires
                    </Button>
                  </HeaderAction>
                ) : null}
              </>
            }
          />
          <MenuActionBanner />

          {isSelectedMonthFuture ? (
            <p className="text-sm text-amber-900">Le calcul est désactivé pour un mois futur.</p>
          ) : null}

          <SalaryExportSection
            exportJobId={exportJobId}
            exportFileName={exportFileName}
            exportJobState={exportJobQuery.data?.state}
            downloadUrl={exportJobQuery.data?.downloadUrl}
            failedReason={exportJobQuery.data?.failedReason}
            onDownload={handleDownloadExport}
          />
        </div>

        <div data-tour="salaries-stats">
          <SalariesStatsCards
            month={selectedMonth}
            toPayVacataire={salarySummaryQuery.isSuccess ? toPayVacataire : undefined}
            toPayPermanent={salarySummaryQuery.isSuccess ? toPayPermanent : undefined}
            hasVacataire={presence?.vacataire}
            hasPermanent={presence?.permanent}
          />
        </div>

        {canViewValidations && (validationCountQuery.data?.total ?? 0) > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900" data-tour="salaries-hav">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">
                    {validationCountQuery.data?.total ?? 0} présence{validationCountQuery.data?.total ?? 0 > 1 ? "s" : ""} en attente de validation (HAV)
                  </p>
                  <p className="text-sm">
                    {salaryHavMessage(presence)}
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="min-h-10 border-amber-300 bg-white">
                <Link to="/validations">Valider maintenant</Link>
              </Button>
            </div>
          </div>
        ) : null}

        {staleRecordsCount > 0 && !isSelectedMonthFuture ? (
          <div role="status" data-testid="salaries-recalc-banner" data-tour="salaries-stale" className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">
                    {computeMutation.isPending
                      ? "Mise à jour des fiches de salaire…"
                      : `${staleRecordsCount} fiche${staleRecordsCount > 1 ? "s" : ""} de salaire à recalculer`}
                  </p>
                  <p className="text-sm">
                    {canComputeSalaries
                      ? "Les pointages ont changé depuis le dernier calcul. Tant que les salaires ne sont pas recalculés, certains montants peuvent apparaître à zéro et les paiements concernés ne peuvent pas être validés."
                      : "Les pointages ont changé depuis le dernier calcul. Demandez à un responsable autorisé à calculer les salaires de lancer le recalcul : en attendant, certains montants peuvent apparaître à zéro."}
                  </p>
                </div>
              </div>
              {canComputeSalaries ? (
                <Button type="button" variant="outline" className="min-h-10 shrink-0 bg-background" disabled={computeMutation.isPending || !isOnline} title={!isOnline ? OFFLINE_ACTION_TITLE : undefined} onClick={() => void runCompute()}>
                  {computeMutation.isPending ? "Recalcul en cours…" : "Recalculer maintenant"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {unpaidAlert && unpaidAlert.count > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <div className="flex items-start gap-3">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">Salaires des mois passés à régler</p>
                  <p className="text-sm">
                    {unpaidAlert.count} fiche{unpaidAlert.count > 1 ? "s" : ""} non soldée{unpaidAlert.count > 1 ? "s" : ""}, pour {formatFcfa(unpaidAlert.totalRemainingFcfa)}.
                  </p>
                  <p className="text-xs">
                    Mois concernés: {unpaidAlert.months.map((item) => formatMonthLabel(item.month)).join(", ")}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

        {(!canComputeSalaries || !canMarkSalaryAsPaid) ? (
          <ContextualHelp title="Droits disponibles sur votre poste">
            {!canComputeSalaries && !canMarkSalaryAsPaid
              ? "Vous pouvez consulter les salaires, mais le recalcul et la validation de paiement nécessitent des droits supplémentaires."
              : !canComputeSalaries
                ? "Le recalcul des fiches n'est pas disponible pour votre poste. Les montants affichés restent ceux déjà calculés."
                : "La validation de paiement n'est pas disponible pour votre poste. Les boutons de paiement restent masqués."}
          </ContextualHelp>
        ) : null}

        {!hasSummary ? (
          salarySummaryQuery.isError
            ? <QueryErrorState onRetry={() => void salarySummaryQuery.refetch()} isRetrying={salarySummaryQuery.isFetching} message="Impossible de charger les salaires de ce mois." />
            : <SalaryTableSkeleton />
        ) : !hasAnyTeacher ? (
          <div className={cn("rounded-lg border border-border bg-card", isMonthSwitching && "opacity-60")} data-testid="salaries-no-teacher" aria-busy={isMonthSwitching}>
            <EmptyState
              icon={emptyStateIcons.noTeachers}
              title={`Aucun salaire en ${formatMonthLabel(selectedMonth)}`}
              message="Aucun professeur n’a d’activité de paie sur ce mois. Vérifiez le mois choisi, les profils des professeurs et leur emploi du temps."
              action={hasPermission("teachers.view") ? { label: "Voir les professeurs", onClick: () => navigate("/teachers") } : undefined}
            />
          </div>
        ) : (
        <Tabs
          value={visibleType}
          onValueChange={changeTypeTab}
          className={cn("space-y-6 transition-opacity duration-150", isMonthSwitching && "pointer-events-none opacity-60")}
          aria-busy={isMonthSwitching}
        >
        {showTypeTabs ? <SalaryTypeTabsList vacataire={vacataireSummary} permanent={permanentSummary} /> : null}

        {/* Search et filtres */}
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between" data-tour="salaries-filtre">
          <div className="flex-1">
            <Input
              type="text"
              placeholder="Rechercher un professeur..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="max-w-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
              <SelectTrigger className="w-[140px]" aria-label="Filtrer par statut de paie">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous statuts</SelectItem>
                <SelectItem value="pending">En attente</SelectItem>
                <SelectItem value="paid">Payés</SelectItem>
                <SelectItem value="partial">Partiels</SelectItem>
              </SelectContent>
            </Select>
            {searchQuery || statusFilter !== "all" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery("")
                  setStatusFilter("all")
                }}
              >
                Réinitialiser
              </Button>
            ) : null}
          </div>
        </div>

        <TabsContent value="vacataire" className="mt-0">
        <section className="rounded-lg border border-border bg-card p-4 shadow-sm md:p-6" data-testid="salaries-vacataire-section">
          <div className="mb-4 flex items-center justify-between gap-2" data-tour="salaries-vacataire-section">
            <h2 className="text-lg font-semibold">Salaires vacataires • {formatMonthLabel(selectedMonth)}</h2>
            <Badge variant="default">{vacataireRows.length} vacataire{vacataireRows.length > 1 ? "s" : ""}</Badge>
          </div>

          {vacataireRows.length === 0 ? (
            <EmptyState
              icon={emptyStateIcons.noTeachers}
              title="Aucun salaire vacataire"
              message="Aucune fiche ne correspond. Vérifiez la recherche, le filtre de statut ou le mois sélectionné."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="salaries-vacataire-table">
                <TableHeader>
                  <TableRow>
                    {canMarkSalaryAsPaid && bulkSelectableIds.length > 0 ? (
                      <TableHead className="w-10">
                        <Checkbox
                          checked={bulkSelection.isAllSelected(bulkSelectableIds)}
                          onCheckedChange={() => selectingVacataires(() => bulkSelection.toggleAll(bulkSelectableIds))}
                          aria-label="Tout sélectionner"
                        />
                      </TableHead>
                    ) : null}
                    <TableHead>Professeur</TableHead>
                    <TableHead>Progression</TableHead>
                    <TableHead data-tour="salaries-total-col">Total (hors HAV)</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right" data-tour="salaries-actions-col">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedVacataireRows.map((row) => {
                    const status = toSalaryRowStatus(row.status)
                    if (!status) {
                      return null
                    }
                    const isSelectable =
                      canMarkSalaryAsPaid &&
                      !!row.salaryRecordId &&
                      row.hoursDone > 0 &&
                      (row.totalFcfa ?? 0) > 0 &&
                      row.status !== "paid" &&
                      row.status !== "nothing_to_pay"

                    const checkboxCell =
                      canMarkSalaryAsPaid && bulkSelectableIds.length > 0 ? (
                        <TableCell className="w-10">
                          {isSelectable ? (
                            <Checkbox
                              checked={bulkSelection.isSelected(row.salaryRecordId!)}
                              onCheckedChange={() => selectingVacataires(() => bulkSelection.toggleSelection(row.salaryRecordId!))}
                              aria-label={`Sélectionner ${withMatricule(row.teacherName, row.teacherMatricule)}`}
                            />
                          ) : null}
                        </TableCell>
                      ) : undefined

                    return (
                      <SalaryRow
                        key={row.teacherId}
                        dataTestIdPrefix="salary-vacataire"
                        leadingCell={checkboxCell}
                        teacher={{
                          id: row.teacherId,
                          name: row.teacherName,
                          matricule: row.teacherMatricule,
                          type: row.teacherType,
                        }}
                        periodSummary={{
                          hoursDone: row.hoursDone,
                          hoursPlanned: row.hoursPlanned,
                          amountFcfa: row.totalFcfa ?? 0,
                          status,
                          isPartiallyPaid: row.isPartiallyPaid,
                          statusLabel: row.isPartiallyPaid ? "Payé partiellement" : undefined,
                          statusClassName: row.isPartiallyPaid ? "border-amber-200 bg-amber-50 text-amber-900" : undefined,
                          canMarkPaid:
                            canMarkSalaryAsPaid &&
                            Boolean(row.salaryRecordId) &&
                            row.hoursDone > 0 &&
                            (row.totalFcfa ?? 0) > 0,
                        }}
                        onMarkPaid={() => openMarkPaidDialog(row)}
                        onDetails={() => void openDetailsDialog(row)}
                        onHistory={() => void openHistoryDialog(row)}
                      />
                    )
                  })}
                </TableBody>
              </Table>
              <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Page {vacataireCurrentPage}/{vacataireTotalPages} • {vacataireRows.length} ligne{vacataireRows.length > 1 ? "s" : ""}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setVacatairePage((value) => Math.max(1, value - 1))}
                    disabled={vacataireCurrentPage <= 1}
                  >
                    Précédent
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setVacatairePage((value) => Math.min(vacataireTotalPages, value + 1))}
                    disabled={vacataireCurrentPage >= vacataireTotalPages}
                  >
                    Suivant
                  </Button>
                </div>
              </div>
            </div>
          )}
        </section>
        </TabsContent>

        <TabsContent value="permanent" className="mt-0">
        <section className="rounded-lg border border-border bg-card p-4 shadow-sm md:p-6">
          <div className="mb-4 flex items-center justify-between gap-2" data-tour="salaries-fixed-section">
            <h2 className="text-lg font-semibold">Salaires fixes • {formatMonthLabel(selectedMonth)}</h2>
            <Badge variant="default">{permanentRows.length} permanent{permanentRows.length > 1 ? "s" : ""}</Badge>
          </div>

          {permanentRows.length === 0 ? (
            <ContextualHelp title="Aucun salaire fixe">
              Aucun professeur permanent n&apos;est rattaché à ce mois. Si ce résultat est inattendu, vérifiez les profils professeurs et le mois sélectionné.
            </ContextualHelp>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="salaries-fixed-table">
                <TableHeader>
                  <TableRow>
                    {canMarkSalaryAsPaid && bulkSelectablePermanentIds.length > 0 ? (
                      <TableHead className="w-10">
                        <Checkbox
                          checked={bulkPermanentSelection.isAllSelected(bulkSelectablePermanentIds)}
                          onCheckedChange={() => selectingPermanents(() => bulkPermanentSelection.toggleAll(bulkSelectablePermanentIds))}
                          aria-label="Tout sélectionner (permanents)"
                        />
                      </TableHead>
                    ) : null}
                    <TableHead>Professeur</TableHead>
                    <TableHead>Progression</TableHead>
                    <TableHead>Montant mensuel</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedPermanentRows.map((row) => {
                    const isPermanentSelectable =
                      canMarkSalaryAsPaid &&
                      !!row.salaryRecordId &&
                      (row.totalFcfa ?? 0) > 0 &&
                      row.status !== "paid" &&
                      row.status !== "nothing_to_pay"
                    return (
                    <TableRow key={row.teacherId}>
                      {canMarkSalaryAsPaid && bulkSelectablePermanentIds.length > 0 ? (
                        <TableCell className="w-10">
                          {isPermanentSelectable ? (
                            <Checkbox
                              checked={bulkPermanentSelection.isSelected(row.salaryRecordId!)}
                              onCheckedChange={() => selectingPermanents(() => bulkPermanentSelection.toggleSelection(row.salaryRecordId!))}
                              aria-label={`Sélectionner ${withMatricule(row.teacherName, row.teacherMatricule)}`}
                            />
                          ) : null}
                        </TableCell>
                      ) : null}
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9 border border-border/60">
                            <AvatarFallback
                              className="text-xs font-semibold text-slate-700 dark:text-slate-700"
                              style={{ backgroundColor: getAvatarColor(row.teacherName) }}
                            >
                              {getInitials(row.teacherName)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{row.teacherName}</p>
                            {row.teacherMatricule ? <p className="truncate text-xs text-muted-foreground">{row.teacherMatricule}</p> : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-normal">
                        {formatDecimalHours(row.hoursDone)} / {formatDecimalHours(row.hoursPlanned)}
                      </TableCell>
                      <TableCell className="font-semibold">{formatFcfa(row.totalFcfa ?? 0)}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn("text-xs font-medium", getStatusBadgeClass(row.status, row.isPartiallyPaid))}
                        >
                          {toDisplayedStatus(row, null)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {canMarkSalaryAsPaid &&
                        (row.status === "pending" ||
                        (row.status === "paid" && row.isPartiallyPaid)) ? (
                          <Button
                            type="button"
                            size="sm"
                            className="mr-2"
                            onClick={() => void openMarkPaidDialog(row)}
                            disabled={!isOnline}
                            title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
                          >
                            Marquer payé
                          </Button>
                        ) : null}
                        <OfflineGuard>
                          <Button type="button"  className="mr-2" size="sm" variant="outline" onClick={() => void openDetailsDialog(row)}>
                            Détails
                          </Button>
                        </OfflineGuard>
                        <OfflineGuard>
                          <Button type="button" size="sm" variant="outline" onClick={() => void openHistoryDialog(row)}>
                            Historique
                          </Button>
                        </OfflineGuard>
                      </TableCell>
                    </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Page {fixedCurrentPage}/{fixedTotalPages} • {permanentRows.length} ligne(s)
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setFixedPage((value) => Math.max(1, value - 1))}
                    disabled={fixedCurrentPage <= 1}
                  >
                    Précédent
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setFixedPage((value) => Math.min(fixedTotalPages, value + 1))}
                    disabled={fixedCurrentPage >= fixedTotalPages}
                  >
                    Suivant
                  </Button>
                </div>
              </div>
            </div>
          )}
        </section>
        </TabsContent>
        </Tabs>
        )}
      </div>

      <SalaryDetailsDialog
        open={detailsDialogOpen}
        onOpenChange={setDetailsDialogOpen}
        row={detailsRow}
        details={detailsMutation.data ?? null}
        isLoading={detailsMutation.isPending}
        isError={detailsMutation.isError}
        onRetry={() => {
          if (detailsRow) void openDetailsDialog(detailsRow)
        }}
        monthLabel={formatMonthLabel(selectedMonth)}
        canMarkPaid={canMarkSalaryAsPaid}
        canExport={canExportSalaries}
        isExporting={exportBulkMutation.isPending}
        onExport={() => {
          if (!detailsRow) return
          exportBulkMutation.mutate({ periodFrom: selectedMonth, periodTo: selectedMonth, teacherId: detailsRow.teacherId })
        }}
        onValidatePayment={() => {
          if (!detailsRow || !canMarkSalaryAsPaid) return
          const target = detailsRow
          setDetailsDialogOpen(false)
          void openMarkPaidDialog(target)
        }}
      />

      <Dialog open={historyDialogOpen} onOpenChange={setHistoryDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Historique des paiements</DialogTitle>
            <DialogDescription>
              {historyTeacherRow ? withMatricule(historyTeacherRow.teacherName, historyTeacherRow.teacherMatricule) : ""}
            </DialogDescription>
          </DialogHeader>

          {historyTeacherRow?.teacherType === "vacataire" ? (
            <div className="space-y-2">
              <label htmlFor="history-month" className="text-sm font-medium">
                Mois affiché
              </label>
              <Select value={historySelectedMonth} onValueChange={setHistorySelectedMonth}>
                <SelectTrigger id="history-month">
                  <SelectValue placeholder="Sélectionner un mois" />
                </SelectTrigger>
                <SelectContent>
                  {historyMonthOptions.map((month) => (
                    <SelectItem key={month} value={month}>
                      {formatMonthLabel(month)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {paymentHistoryMutation.isPending ? (
            <SalaryTableSkeleton />
          ) : paymentHistoryMutation.data ? (
            <div className="max-h-96 overflow-y-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mois</TableHead>
                    <TableHead>Montant</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Paiement</TableHead>
                    <TableHead>Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedHistoryItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-sm text-muted-foreground">
                        Aucun historique de paiement trouvé.
                      </TableCell>
                    </TableRow>
                  ) : (
                    displayedHistoryItems.map((item) => (
                      <TableRow key={item.paymentId}>
                        <TableCell>{formatMonthLabel(item.month)}</TableCell>
                        <TableCell className="font-semibold">{formatFcfa(item.amountFcfa)}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs font-medium",
                              item.status === "paid"
                                ? "border-green-200 bg-green-50 text-green-700"
                                : item.status === "disputed"
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : "border-slate-200 bg-slate-50 text-slate-700"
                            )}
                          >
                            {item.status === "paid"
                              ? "Payé"
                              : item.status === "disputed"
                                ? "Litige"
                                : item.status === "nothing_to_pay"
                                    ? "Rien à payer"
                                    : "En attente"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.paidAt ? new Date(item.paidAt).toLocaleString("fr-FR") : "Non payé"}
                          {item.paidByName ? ` • ${item.paidByName}${item.paidByRole ? ` (${item.paidByRole})` : ""}` : ""}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {(item.hoursPaid !== null ? `${formatDecimalHours(item.hoursPaid)} • ` : "") + (item.notes ?? "-")}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune donnée disponible.</p>
          )}
          {paymentHistoryMutation.data && canExportSalaries ? (
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!historyTeacherRow) {
                    return
                  }
                  const schoolYear = getSchoolYearBounds(selectedMonth)
                  exportPaymentHistoryMutation.mutate({
                    teacherId: historyTeacherRow.teacherId,
                    periodFrom: schoolYear.start,
                    periodTo: schoolYear.end,
                  })
                }}
                disabled={exportPaymentHistoryMutation.isPending}
              >
                {exportPaymentHistoryMutation.isPending
                  ? "Génération du PDF..."
                  : "Exporter l'historique en PDF (année scolaire)"}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={computeDialogOpen} onOpenChange={setComputeDialogOpen} key={`compute-${selectedMonth}`}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer le calcul</DialogTitle>
            <DialogDescription>
              Cette action va recalculer tous les salaires du mois sélectionné ({formatMonthLabel(selectedMonth)}).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setComputeDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => void runCompute()}
              disabled={computeMutation.isPending}
              data-testid="salaries-compute-confirm-button"
            >
              Confirmer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MarkPaidDialog
        key={selectedSalaryRow?.salaryRecordId ?? "mark-paid-none"}
        open={payDialogOpen && selectedSalaryRow?.teacherType === "vacataire"}
        onOpenChange={(open) => {
          if (!open) closePayDialog()
        }}
        row={selectedSalaryRow}
        details={payDialogDetails}
        isLoading={payDialogDetailsLoading}
        isError={payDialogDetailsError}
        onRetry={() => {
          if (selectedSalaryRow) void loadPayDialogDetails(selectedSalaryRow.teacherId, payTargetMonth)
        }}
        monthLabel={formatMonthLabel(payTargetMonth)}
        isSubmitting={markPaidMutation.isPending}
        canOpenValidations={canViewValidations}
        onConfirm={async ({ hoursToPay, notes }) => {
          // Vacataire : salaryRecordId est garanti non-null (openMarkPaidDialog l'assure via le fallback compute).
          if (!selectedSalaryRow?.salaryRecordId) return
          await runMarkPaid({
            recordId: selectedSalaryRow.salaryRecordId,
            notes,
            hoursToPay,
          })
        }}
      />

      <Dialog
        open={payDialogOpen && selectedSalaryRow?.teacherType === "permanent"}
        onOpenChange={(open) => {
          if (!open) closePayDialog()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Marquer comme payé</DialogTitle>
            <DialogDescription>
              {selectedSalaryRow
                ? `Confirmer le paiement de ${withMatricule(selectedSalaryRow.teacherName, selectedSalaryRow.teacherMatricule)} pour ${formatMonthLabel(payTargetMonth)} (${formatFcfa(payDialogDetails?.summary.amountRemainingToPayNow ?? selectedSalaryRow.totalFcfa ?? 0)}).`
                : "Confirmer le paiement de ce salaire."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <label htmlFor="pay-target-month" className="text-sm font-medium">
                Mois à payer
              </label>
              <Select
                value={payTargetMonth}
                onValueChange={(value) => {
                  setPayTargetMonth(value)
                  if (selectedSalaryRow) {
                    void loadPayDialogDetails(selectedSalaryRow.teacherId, value)
                  }
                }}
              >
                  <SelectTrigger id="pay-target-month">
                    <SelectValue placeholder="Sélectionner un mois" />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map((option) => (
                      <SelectItem key={option} value={option}>
                        {formatMonthLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
            </div>
            <div className="rounded-lg border border-border bg-muted/10 p-3 text-sm">
              {payDialogDetailsLoading ? (
                <p className="text-xs text-muted-foreground">Chargement des informations de paiement...</p>
              ) : payDialogDetails?.payment.paidAt ? (
                <div className="space-y-1">
                  <p>
                    Montant TOTAL :{" "}
                    <span className="font-semibold">{formatFcfa(payDialogDetails.summary.currentEarnedAmount ?? 0)}</span>
                  </p>
                  <p>
                    Montant payé:{" "}
                    <span className="font-semibold">
                      {formatFcfa(payDialogDetails.summary.amountAlreadyPaid ?? 0)}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Date dernier paiment: {new Date(payDialogDetails.payment.paidAt).toLocaleString("fr-FR")}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Aucun paiement précédent enregistré sur cette période.</p>
              )}
            </div>
            {payDialogDetails ? (
              <HoursAwaitingNotice
                teacherType="permanent"
                sessions={payDialogDetails.summary.sessionsAwaitingDecision}
                hours={payDialogDetails.summary.hoursAwaitingDecision}
                canOpenValidations={canViewValidations}
              />
            ) : null}
            {payDialogDetails?.summary.status === "paid" ? (
              <p className="text-xs text-danger-strong">
                Ce mois est déjà payé. Le système bloque les doublons de paiement mensuel.
              </p>
            ) : null}

            <label htmlFor="salary-notes" className="text-sm font-medium">
              Notes (optionnel)
            </label>
            <Input
              id="salary-notes"
              placeholder="Ex: Virement effectué le 5 du mois"
              value={paymentNotes}
              onChange={(event) => setPaymentNotes(event.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => closePayDialog()}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!selectedSalaryRow) return
                // Déclenche la mutation qui encapsule compute → getSummary → markPaid
                computeAndMarkPaidMutation.mutate({
                  teacherId: selectedSalaryRow.teacherId,
                  month: payTargetMonth,
                  notes: paymentNotes,
                })
              }}
              disabled={
                // Le permanent passe par computeAndMarkPaidMutation qui reste
                // online-only (compute + GET intermédiaire pour récupérer le
                // salaryRecordId, impossible offline).
                computeAndMarkPaidMutation.isPending ||
                !selectedSalaryRow ||
                !isOnline ||
                (payDialogDetails?.summary.status === "paid" && !payDialogDetails?.summary.isPartiallyPaid)
              }
              title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
            >
              {computeAndMarkPaidMutation.isPending ? "En cours…" : "Confirmer le paiement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canExportSalaries ? (
      <Dialog open={bulkExportDialogOpen} onOpenChange={setBulkExportDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exporter le bilan</DialogTitle>
            <DialogDescription>
              Choisissez un professeur (ou tous) et la période à exporter.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="bulk-export-target" className="text-sm font-medium">
                Pour
              </label>
              <Select value={bulkExportTarget} onValueChange={setBulkExportTarget}>
                <SelectTrigger id="bulk-export-target">
                  <SelectValue placeholder="Tous les professeurs" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les professeurs</SelectItem>
                  {teacherOptions.map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>
                      {teacher.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="bulk-period-from" className="text-sm font-medium">
                  Période de
                </label>
                <Input
                  id="bulk-period-from"
                  type="month"
                  value={bulkPeriodFrom}
                  onChange={(event) => setBulkPeriodFrom(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="bulk-period-to" className="text-sm font-medium">
                  à
                </label>
                <Input
                  id="bulk-period-to"
                  type="month"
                  value={bulkPeriodTo}
                  onChange={(event) => setBulkPeriodTo(event.target.value)}
                />
              </div>
            </div>

            <div className="flex min-h-12 items-center gap-3">
              <Checkbox id="bulk-chief-box" checked={bulkChiefBox} onCheckedChange={(checked) => setBulkChiefBox(checked === true)} />
              <label htmlFor="bulk-chief-box" className="cursor-pointer text-sm font-medium">
                Ajouter le visa du chef de l’établissement
              </label>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkExportDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (bulkPeriodFrom.length !== 7 || bulkPeriodTo.length !== 7 || bulkPeriodFrom > bulkPeriodTo) {
                  toast({
                    title: "Période invalide",
                    description: "Sélectionnez une période valide avant de générer le bilan.",
                    variant: "destructive",
                  })
                  return
                }

                const teacherId = bulkExportTarget === "all" ? undefined : bulkExportTarget
                exportBulkMutation.mutate({
                  periodFrom: bulkPeriodFrom,
                  periodTo: bulkPeriodTo,
                  teacherId,
                  includeChiefBox: bulkChiefBox,
                })
              }}
              disabled={
                exportBulkMutation.isPending ||
                !isOnline ||
                bulkPeriodFrom.length !== 7 ||
                bulkPeriodTo.length !== 7 ||
                bulkPeriodFrom > bulkPeriodTo
              }
              title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
            >
              Générer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      ) : null}

      {/* Barre flottante de paiement groupé */}
      {bulkSelection.selectedCount > 0 ? (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 md:left-[calc(50%+8rem)]">
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-background px-5 py-3 shadow-2xl ring-1 ring-black/5">
            <span className="text-sm font-medium text-foreground">
              {bulkSelection.selectedCount} sélectionné{bulkSelection.selectedCount > 1 ? "s" : ""}
            </span>
            <div className="h-4 w-px bg-border" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => bulkSelection.clearSelection()}
            >
              Annuler
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => setBulkPayDialogOpen(true)}
              disabled={!isOnline}
              title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
            >
              Marquer payés ({bulkSelection.selectedCount} vacataire{bulkSelection.selectedCount > 1 ? "s" : ""})
            </Button>
          </div>
        </div>
      ) : null}

      {/* Dialog confirmation paiement groupé */}
      <Dialog open={bulkPayDialogOpen} onOpenChange={setBulkPayDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmer le paiement groupé</DialogTitle>
            <DialogDescription>
              {bulkSelection.selectedCount} vacataire{bulkSelection.selectedCount > 1 ? "s" : ""} vont être marqué
              {bulkSelection.selectedCount > 1 ? "s" : ""} comme payé{bulkSelection.selectedCount > 1 ? "s" : ""} pour{" "}
              <strong>{formatMonthLabel(selectedMonth)}</strong>. Les heures restantes à payer seront automatiquement soldées.
            </DialogDescription>
          </DialogHeader>
          {canViewValidations && (validationCountQuery.data?.total ?? 0) > 0 ? (
            <div role="status" className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                {validationCountQuery.data?.total ?? 0} présence(s) attendent encore une validation d'heures dans l'école. Ces heures ne sont pas dans
                les montants soldés ici : validées plus tard, elles deviendront un complément à payer.
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkPayDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              className="bg-green-600 text-white hover:bg-green-700"
              disabled={bulkMarkPaidMutation.isPending}
              onClick={() => {
                const items = bulkSelectableRows
                  .filter((row) => row.salaryRecordId && bulkSelection.isSelected(row.salaryRecordId))
                  .map((row) => {
                    const rate = row.hourlyRate ?? 1
                    const hoursAlreadyPaid = Math.round((row.amountAlreadyPaid / rate) * 100) / 100
                    const hoursToPay = Math.max(0.01, Math.round((row.hoursDone - hoursAlreadyPaid) * 100) / 100)
                    return { recordId: row.salaryRecordId!, hoursToPay }
                  })
                bulkMarkPaidMutation.mutate(items)
              }}
            >
              {bulkMarkPaidMutation.isPending ? "En cours…" : "Confirmer le paiement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Barre flottante de paiement groupé - permanents */}
      {bulkPermanentSelection.selectedCount > 0 ? (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 md:left-[calc(50%+8rem)]">
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-background px-5 py-3 shadow-2xl ring-1 ring-black/5">
            <span className="text-sm font-medium text-foreground">
              {bulkPermanentSelection.selectedCount} permanent{bulkPermanentSelection.selectedCount > 1 ? "s" : ""} sélectionné{bulkPermanentSelection.selectedCount > 1 ? "s" : ""}
            </span>
            <div className="h-4 w-px bg-border" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => bulkPermanentSelection.clearSelection()}
            >
              Annuler
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => setBulkPermanentPayDialogOpen(true)}
              disabled={!isOnline}
              title={!isOnline ? OFFLINE_ACTION_TITLE : undefined}
            >
              Marquer payés ({bulkPermanentSelection.selectedCount} permanent{bulkPermanentSelection.selectedCount > 1 ? "s" : ""})
            </Button>
          </div>
        </div>
      ) : null}

      {/* Dialog confirmation paiement groupé - permanents */}
      <Dialog open={bulkPermanentPayDialogOpen} onOpenChange={setBulkPermanentPayDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmer le paiement groupé (permanents)</DialogTitle>
            <DialogDescription>
              {bulkPermanentSelection.selectedCount} permanent{bulkPermanentSelection.selectedCount > 1 ? "s" : ""} vont être marqué
              {bulkPermanentSelection.selectedCount > 1 ? "s" : ""} comme payé{bulkPermanentSelection.selectedCount > 1 ? "s" : ""} pour{" "}
              <strong>{formatMonthLabel(selectedMonth)}</strong>. Le montant mensuel fixe sera enregistré comme payé.
              Les validations d'heures en attente ne changent pas ces montants : elles n'influencent que l'assiduité.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkPermanentPayDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              className="bg-green-600 text-white hover:bg-green-700"
              disabled={bulkMarkPermanentPaidMutation.isPending}
              onClick={() => {
                const items = bulkSelectablePermanentRows
                  .filter((row) => row.salaryRecordId && bulkPermanentSelection.isSelected(row.salaryRecordId))
                  .map((row) => ({
                    recordId: row.salaryRecordId!,
                    hoursToPay: row.hoursPlanned > 0 ? row.hoursPlanned : 1,
                  }))
                bulkMarkPermanentPaidMutation.mutate(items)
              }}
            >
              {bulkMarkPermanentPaidMutation.isPending ? "En cours…" : "Confirmer le paiement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
