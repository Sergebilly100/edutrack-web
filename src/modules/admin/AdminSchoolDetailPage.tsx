import { isCivilDate } from "@/shared/lib/date-validation"
import { addDaysIso, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { useEffect, useState } from "react"
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import axios from "axios"
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Coins,
  KeyRound,
  Pencil,
  Plus,
  Save,
  Send,
  TrendingUp,
  Users,
  X,
} from "lucide-react"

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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/use-toast"
import {
  setMidYearFlag,
  addSchoolPayment,
  getSchoolSmsFeatureStats,
  getSchoolCommissionPayments,
  getSchoolBillingYear,
  getSchoolBillingYears,
  getSchoolDetails,
  getSchoolUsers,
  getSchoolYearStatus,
  openSchoolYear,
  recordSchoolCommissionReceived,
  resetTenantSmsTemplate,
  sendSchoolPaymentReminder,
  syncSchoolSmsCommission,
  updateSchoolDirector,
  updateSchoolPlan,
  type SchoolDetailsResponse,
  type TenantStatus,
  type TeachingType,
  updateSchoolConfig,
  updateSchoolSmsFeatureConfig,
} from "@/modules/admin/admin.api"
import { OfflineDisabledFieldset, OfflineIndicator, QueryErrorState, Spinner, StatCard } from "@/shared/components"
import { MidyearImportPanel } from "./components/MidyearImportPanel"
import SchoolPlanFields from "./components/SchoolPlanFields"
import SchoolBillingYearPanel from "./components/SchoolBillingYearPanel"
import {
  draftToSchoolPlanPayload,
  planToDraft,
  validateSchoolPlanDraft,
  EMPTY_SCHOOL_PLAN_DRAFT,
  type SchoolPlanDraft,
} from "./school-plan-draft"
import { BILLING_CYCLE_LABELS, BILLING_CYCLE_PER, SMS_MODE_DESCRIPTIONS, planLabel } from "@/shared/lib/school-plan"
import { studentLabelsFor } from "@/shared/hooks/useStudentLabel"
import { useAuthStore } from "@/shared/store/auth.store"
import { generateId } from "@/shared/utils/generateId"

import {
  STATUS_OPTIONS,
  TEACHING_OPTIONS,
  credentialLabel,
  formatDate,
  formatDateTime,
  formatFcfa,
  toBarWidthClass,
  type AdminSchoolDetailLocationState,
  type CreatedDirectorCredentials,
} from "./admin-school-detail.helpers"
import { formatIvorianPhone, normalizeIvorianPhone, PHONE_CI_REGEX, PHONE_INVALID_MESSAGE } from "@/shared/utils/phone"
import { PhoneInput } from "@/shared/components/PhoneInput"

const SCHOOL_YEAR_REGEX = /^\d{2}\/\d{4} - \d{2}\/\d{4}$/

const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

// Retourne le mois précédent au format YYYY-MM
const prevMonth = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number)
  if (m === 1) return `${y - 1}-12`
  return `${y}-${String(m - 1).padStart(2, "0")}`
}

// Retourne le mois suivant au format YYYY-MM
const nextMonth = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number)
  if (m === 12) return `${y + 1}-01`
  return `${y}-${String(m + 1).padStart(2, "0")}`
}

const monthStartIso = (ym: string): string => `${ym}-01`

const monthEndIso = (ym: string): string => {
  const [year, month] = ym.split("-").map(Number)
  if (!year || !month) return ""
  return new Date(year, month, 0).toISOString().slice(0, 10)
}

const monthLabel = (ym: string): string => {
  const [year, month] = ym.split("-").map(Number)
  if (!year || !month) return ym
  return new Date(year, month - 1, 1).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })
}

const PAYMENT_METHODS = [
  { value: "cash", label: "Espèces" },
  { value: "momo_mtn", label: "MTN MoMo" },
  { value: "momo_orange", label: "Orange Money" },
  { value: "bank_transfer", label: "Virement bancaire" },
] as const

const PAYMENT_PROVIDERS = [
  { value: "manual", label: "Manuel" },
  { value: "mtn_momo", label: "MTN MoMo" },
  { value: "orange_money", label: "Orange Money" },
] as const

export default function AdminSchoolDetailPage() {
  const user = useAuthStore((state) => state.user)
  const [nowMs] = useState(() => Date.now())
  const { tenantId } = useParams<{ tenantId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const locationState = (location.state as AdminSchoolDetailLocationState | null) ?? null
  const createdDirectorCredentials = locationState?.createdDirectorCredentials
  const tabFromQuery = new URLSearchParams(location.search).get("tab")
  const [activeTab, setActiveTab] = useState<string>(
    tabFromQuery === "sms-revenus" ? "sms-revenus"
      : tabFromQuery === "abonnement" ? "abonnement"
      : ["imports", "teacher-data", "import-midyear"].includes(tabFromQuery ?? "") ? "imports" : "config"
  )

  // ── Queries ──────────────────────────────────────────────────────────────
  const schoolQuery = useQuery({
    queryKey: ["admin", "school-detail", tenantId],
    queryFn: () => getSchoolDetails(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })
  const schoolUsersQuery = useQuery({
    queryKey: ["admin", "school-users", tenantId],
    queryFn: () => getSchoolUsers(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })
  // Facturation par année scolaire (onglet Facturation) : calendrier, totaux et versements
  // calculés côté serveur. L'année par défaut (active) sert aussi au bandeau d'en-tête et au
  // formulaire de paiement ; une autre année choisie est en lecture seule.
  const billingYearsQuery = useQuery({
    queryKey: ["admin", "school-billing-years", tenantId],
    queryFn: () => getSchoolBillingYears(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })
  const currentBillingQuery = useQuery({
    queryKey: ["admin", "school-billing", tenantId, "default"],
    queryFn: () => getSchoolBillingYear(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })
  const [billingYearKey, setBillingYearKey] = useState<string | null>(null)
  const selectedBillingKey = billingYearKey && billingYearKey !== billingYearsQuery.data?.defaultKey ? billingYearKey : null
  const selectedBillingQuery = useQuery({
    queryKey: ["admin", "school-billing", tenantId, selectedBillingKey],
    queryFn: () => getSchoolBillingYear(tenantId as string, selectedBillingKey as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin" && selectedBillingKey !== null,
  })
  const billingView = selectedBillingKey ? selectedBillingQuery : currentBillingQuery
  const smsFeatureStatsQuery = useQuery({
    queryKey: ["admin", "school-sms-feature-stats", tenantId],
    queryFn: () => getSchoolSmsFeatureStats(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })
  const schoolYearQuery = useQuery({
    queryKey: ["admin", "school-year-status", tenantId],
    queryFn: () => getSchoolYearStatus(tenantId as string),
    enabled: Boolean(tenantId) && user?.role === "super_admin",
  })

  // ── États locaux ─────────────────────────────────────────────────────────
  const [config, setConfig] = useState({
    name: "",
    status: "trial" as TenantStatus,
    city: "",
    address: "",
    teachingType: "secondaire" as TeachingType,
    directorTitle: "Directeur",
    activeSchoolYear: "",
    maxSmsPerMonth: 0,
    canEditSmsTemplate: false,
    canExportData: true,
    midYearOnboarding: false,
  })

  const [payment, setPayment] = useState({
    date: new Date().toISOString().slice(0, 10),
    amount: "",
    provider: "manual" as "manual" | "mtn_momo" | "orange_money",
    reference: "",
    periodFrom: "",
    periodTo: "",
  })

  const midYearMutation = useMutation({
    mutationFn: (enabled: boolean) => setMidYearFlag(tenantId as string, enabled),
    onSuccess: async (_response, enabled) => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      setConfig((current) => ({ ...current, midYearOnboarding: enabled }))
      setActiveTab("imports")
      toast({
        title: enabled ? "Reprise en cours d’année activée" : "Reprise en cours d’année désactivée",
      })
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de modifier l’accès à la reprise. Réessayez.", variant: "destructive" }),
  })

  // Plan de l'école (onglet Facturation) : brouillon de modification, validé à l'envoi.
  const [planDraft, setPlanDraft] = useState<SchoolPlanDraft>(EMPTY_SCHOOL_PLAN_DRAFT)
  const [isPlanEditing, setIsPlanEditing] = useState(false)
  const [planSubmitted, setPlanSubmitted] = useState(false)
  const [isDirectorEditing, setIsDirectorEditing] = useState(false)
  const [directorDraft, setDirectorDraft] = useState({
    name: "",
    phone: "",
    email: "",
  })

  const [smsConfigDraft, setSmsConfigDraft] = useState({
    smsCapPerStudent: "60",
    useRealHours: false,
    geoCheckEnabled: false,
  })

  // Navigation mois pour les revenus SMS
  const [revenueMonth, setRevenueMonth] = useState(() => new Date().toISOString().slice(0, 7))
  // Mois déplié dans la liste des reversements (vide = aucun déplié)
  const [reversementMonth, setReversementMonth] = useState("")

  // Dialogs
  const [reversementOpen, setReversementOpen] = useState(false)

  // Ouverture d'une nouvelle année scolaire (super admin)
  const [openYearForm, setOpenYearForm] = useState({
    label: "",
    startDate: "",
    endDate: "",
    reviewDate: "",
    periodType: "trimester" as "trimester" | "semester",
  })
  const [yearDateMessage, setYearDateMessage] = useState<string | null>(null)
  const changeYearDate = (field: "startDate" | "endDate" | "reviewDate", value: string) => {
      const next = { ...openYearForm, [field]: value }
      let message: string | null = null
      if (next.startDate && next.endDate && next.startDate >= next.endDate) {
        const cleared = field === "startDate" ? "endDate" : "startDate"
        next[cleared] = ""
        message = cleared === "endDate" ? "La fin précédente était avant le nouveau début. Elle a été effacée." : "Le début précédent était après la nouvelle fin. Il a été effacé."
      }
      if (next.reviewDate && next.endDate && next.reviewDate >= next.endDate) {
        next.reviewDate = ""
        message = "Le début de revue précédent était après la nouvelle fin. Il a été effacé."
      }
      setYearDateMessage(message)
      setOpenYearForm(next)
  }
  const [confirmOpenYearOpen, setConfirmOpenYearOpen] = useState(false)
  const [reversementPeriodMonth, setReversementPeriodMonth] = useState("")
  const [reversementAmount, setReversementAmount] = useState("")
  const [reversementMethod, setReversementMethod] = useState<"cash" | "momo_mtn" | "momo_orange" | "bank_transfer">("cash")
  const [reversementNotes, setReversementNotes] = useState("")

  // Détail des opérations pour le mois déplié (audit_financial_events)
  const commissionPaymentsQuery = useQuery({
    queryKey: ["admin", "school-sms-feature-payments", tenantId, reversementMonth],
    queryFn: () => getSchoolCommissionPayments(tenantId as string, reversementMonth),
    enabled: Boolean(tenantId) && reversementMonth !== "",
  })

  // ── Effects ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!schoolQuery.data) return
    const metadata = schoolQuery.data.metadata
    setConfig({
      name: metadata.name,
      status: metadata.status,
      city: metadata.city ?? "",
      address: metadata.address ?? "",
      teachingType: metadata.teachingType ?? "secondaire",
      directorTitle: metadata.directorTitle ?? "Directeur",
      activeSchoolYear: metadata.activeSchoolYear ?? "",
      maxSmsPerMonth: metadata.maxSmsPerMonth,
      canEditSmsTemplate: metadata.canEditSmsTemplate,
      canExportData: metadata.canExportData,
      midYearOnboarding: metadata.midYearOnboarding ?? false,
    })
    if (!isPlanEditing) setPlanDraft(planToDraft(schoolQuery.data.plan))
  }, [isPlanEditing, schoolQuery.data])

  useEffect(() => {
    if (!smsFeatureStatsQuery.data) return
    setSmsConfigDraft({
      smsCapPerStudent: String(smsFeatureStatsQuery.data.config.sms_cap_per_student),
      useRealHours: smsFeatureStatsQuery.data.config.use_real_hours,
      geoCheckEnabled: smsFeatureStatsQuery.data.config.geo_check_enabled,
    })
  }, [smsFeatureStatsQuery.data])

  useEffect(() => {
    const director = schoolUsersQuery.data?.director
    if (!director || isDirectorEditing) return
    setDirectorDraft({
      name: director.name,
      phone: normalizeIvorianPhone(director.phone ?? ""),
      email: director.email ?? "",
    })
  }, [isDirectorEditing, schoolUsersQuery.data?.director])

  // ── Mutations ─────────────────────────────────────────────────────────────
  const updateMutation = useMutation({
    mutationFn: () =>
      updateSchoolConfig(tenantId as string, {
        name: config.name.trim() || undefined,
        status: config.status,
        city: config.city,
        ...(config.address.trim() ? { address: config.address.trim() } : {}),
        teaching_type: config.teachingType,
        director_title: config.directorTitle,
        active_school_year: config.activeSchoolYear.trim() || undefined,
        max_sms_per_month: config.maxSmsPerMonth,
        can_edit_sms_template: config.canEditSmsTemplate,
        can_export_data: config.canExportData,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "schools"] })
      toast({ title: "Configuration mise à jour" })
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de mettre à jour la configuration", variant: "destructive" })
    },
  })

  const addPaymentMutation = useMutation({
    mutationFn: () =>
      addSchoolPayment(tenantId as string, {
        date: payment.date,
        amount_fcfa: Number(payment.amount),
        provider: payment.provider,
        reference: payment.reference || undefined,
        period_from: monthStartIso(payment.periodFrom),
        period_to: monthEndIso(payment.periodTo),
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-billing", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "revenue", "summary"] })
      setPayment((prev) => ({ ...prev, amount: "", reference: "", periodFrom: "", periodTo: "" }))
      if (result.replayed) {
        toast({ title: "Paiement déjà enregistré", description: "Ce versement existait déjà : rien n’a été ajouté." })
      } else if (result.warning) {
        toast({
          title: "Paiement enregistré",
          description: `${formatFcfa(result.warning.surplusFcfa)} dépassent la période choisie : ce surplus est reporté sur les mois suivants.`,
        })
      } else {
        toast({ title: "Paiement enregistré" })
      }
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible d'enregistrer le paiement", variant: "destructive" })
    },
  })

  const updatePlanMutation = useMutation({
    mutationFn: (draft: SchoolPlanDraft) => updateSchoolPlan(tenantId as string, draftToSchoolPlanPayload(draft)),
    onSuccess: async () => {
      setIsPlanEditing(false)
      setPlanSubmitted(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "school-billing", tenantId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "school-sms-feature-stats", tenantId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "schools"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "metrics"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "revenue", "summary"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "sms-feature", "global-stats"] }),
      ])
      toast({ title: "Plan de l’école mis à jour" })
    },
    onError: (error) => {
      toast({
        title: "Erreur",
        description: error instanceof Error && error.message ? error.message : "Impossible de mettre à jour le plan.",
        variant: "destructive",
        duration: 6000,
      })
    },
  })

  const planErrors = validateSchoolPlanDraft(planDraft)
  const submitPlan = () => {
    setPlanSubmitted(true)
    if (Object.keys(planErrors).length === 0) updatePlanMutation.mutate(planDraft)
  }

  const updateDirectorMutation = useMutation({
    mutationFn: () => {
      const director = schoolUsersQuery.data?.director
      if (!director) {
        throw new Error("Aucun responsable école à modifier.")
      }

      return updateSchoolDirector(tenantId as string, director.id, {
        name: directorDraft.name.trim(),
        phone: directorDraft.phone.trim() || null,
        email: directorDraft.email.trim() || null,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-users", tenantId] })
      setIsDirectorEditing(false)
      toast({ title: "Responsable école mis à jour" })
    },
    onError: (error) => {
      const description =
        error instanceof Error && error.message.length > 0
          ? error.message
          : "Impossible de mettre à jour le responsable école."
      toast({ title: "Erreur", description, variant: "destructive" })
    },
  })

  const paymentReminderMutation = useMutation({
    mutationFn: () => sendSchoolPaymentReminder(tenantId as string),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      toast(
        schoolQuery.data?.plan.smsMode === "disabled"
          ? { title: "Relance envoyée par e-mail", description: "Les SMS sont désactivés par le plan de l’école." }
          : { title: "Relance paiement envoyée (SMS et e-mail)" }
      )
    },
    onError: (error) => {
      const description =
        error instanceof Error && error.message.length > 0
          ? error.message
          : "Impossible d'envoyer la relance paiement."
      toast({ title: "Erreur", description, variant: "destructive" })
    },
  })

  const forceSmsTemplateResyncMutation = useMutation({
    mutationFn: async () => {
      await Promise.all([
        resetTenantSmsTemplate(tenantId as string, "student_absent_parent"),
        resetTenantSmsTemplate(tenantId as string, "payment_reminder"),
      ])
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "sms", "templates"] })
      toast({ title: "Templates resynchronisés", description: "L'école utilise de nouveau la version globale." })
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de forcer la resynchronisation.", variant: "destructive" })
    },
  })

  const updateSmsFeatureConfigMutation = useMutation({
    mutationFn: (payload: {
      sms_cap_per_student?: number
      useRealHours?: boolean
      geoCheckEnabled?: boolean
    }) => updateSchoolSmsFeatureConfig(tenantId as string, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-sms-feature-stats", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "sms-feature", "global-stats"] })
      toast({ title: "Configuration SMS mise à jour" })
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de mettre à jour la configuration SMS.", variant: "destructive" })
    },
  })

  const syncSmsCommissionMutation = useMutation({
    mutationFn: () => syncSchoolSmsCommission(tenantId as string),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-sms-feature-stats", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "sms-feature", "global-stats"] })
      toast({ title: "Calculs commission synchronisés" })
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de synchroniser les calculs.", variant: "destructive" })
    },
  })

  const recordReversementMutation = useMutation({
    mutationFn: (payload: {
      period_month: string
      amount_fcfa: number
      payment_method?: "cash" | "momo_mtn" | "momo_orange" | "bank_transfer"
      notes?: string
      idempotency_key: string
    }) => recordSchoolCommissionReceived(tenantId as string, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-sms-feature-stats", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-sms-feature-payments", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "sms-feature", "global-stats"] })
      closeReversementDialog()
      toast({ title: "Reversement enregistré" })
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible d'enregistrer ce reversement.", variant: "destructive" })
    },
  })

  // ── Helpers ───────────────────────────────────────────────────────────────
  const isYearFormValid =
    openYearForm.label.trim().length > 0 &&
    isCivilDate(openYearForm.startDate) &&
    isCivilDate(openYearForm.endDate) &&
    (openYearForm.reviewDate === "" || isCivilDate(openYearForm.reviewDate)) &&
    openYearForm.startDate < openYearForm.endDate &&
    (openYearForm.reviewDate === "" || openYearForm.reviewDate < openYearForm.endDate)

  const openYearMutation = useMutation({
    mutationFn: () =>
      openSchoolYear(tenantId as string, {
        label: openYearForm.label.trim(),
        start_date: openYearForm.startDate,
        end_date: openYearForm.endDate,
        period_type: openYearForm.periodType,
        ...(openYearForm.reviewDate ? { end_of_year_review_start_date: openYearForm.reviewDate } : {}),
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-year-status", tenantId] })
      await queryClient.invalidateQueries({ queryKey: ["admin", "school-detail", tenantId] })
      setConfirmOpenYearOpen(false)
      setOpenYearForm({ label: "", startDate: "", endDate: "", reviewDate: "", periodType: "trimester" })
      toast({
        title: `Année ${result.label} ouverte`,
        description:
          result.closedPreviousLabel
            ? `L'année ${result.closedPreviousLabel} est passée à "closed".`
            : "Aucune année active précédente.",
      })
    },
    onError: (error) => {
      setConfirmOpenYearOpen(false)
      const description =
        error instanceof Error && error.message.length > 0
          ? error.message
          : "Impossible d'ouvrir la nouvelle année scolaire."
      toast({ title: "Erreur", description, variant: "destructive" })
    },
  })

  const openReversementDialog = (prefillMonth?: string) => {
    setReversementPeriodMonth(prefillMonth ?? reversementMonth)
    setReversementAmount("")
    setReversementMethod("cash")
    setReversementNotes("")
    setReversementOpen(true)
  }

  const closeReversementDialog = () => {
    setReversementOpen(false)
    setReversementPeriodMonth("")
    setReversementAmount("")
    setReversementMethod("cash")
    setReversementNotes("")
  }

  const submitReversement = () => {
    const amount = Number(reversementAmount)
    if (!reversementPeriodMonth || !Number.isFinite(amount) || amount <= 0) return
    recordReversementMutation.mutate({
      period_month: reversementPeriodMonth,
      amount_fcfa: amount,
      payment_method: reversementMethod,
      notes: reversementNotes.trim() || undefined,
      idempotency_key: generateId(),
    })
  }

  // ── Guards ────────────────────────────────────────────────────────────────
  if (!user) return <Navigate to="/" replace />

  if (user.role !== "super_admin") {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive">
          <AlertDescription>Cette page est réservée au super admin.</AlertDescription>
        </Alert>
      </div>
    )
  }

  // ── Données dérivées ──────────────────────────────────────────────────────
  const school: SchoolDetailsResponse | undefined = schoolQuery.data
  const trimmedSchoolYear = config.activeSchoolYear.trim()
  const isConfigValid =
    config.name.trim().length >= 2 &&
    (trimmedSchoolYear === "" || SCHOOL_YEAR_REGEX.test(trimmedSchoolYear))

  // Un versement constate un paiement déjà reçu : jamais daté dans le futur (règle serveur PAYMENT_DATE_IN_FUTURE).
  const paymentToday = todayInBusinessTimezone()
  const paymentDateIssue = !payment.date ? null
    : !isCivilDate(payment.date) ? "Indiquez une date de paiement réelle."
      : payment.date > paymentToday ? "La date du paiement ne peut pas être dans le futur."
        : null
  const canSubmitPayment =
    Number(payment.amount) > 0 &&
    isCivilDate(payment.date) &&
    !paymentDateIssue &&
    payment.periodFrom.length > 0 &&
    payment.periodTo.length > 0 &&
    payment.periodFrom <= payment.periodTo

  const directorPhone = directorDraft.phone.trim()
  const directorEmail = directorDraft.email.trim()
  const isDirectorFormValid =
    directorDraft.name.trim().length >= 2 &&
    (directorPhone.length === 0 || PHONE_CI_REGEX.test(directorPhone)) &&
    (directorEmail.length > 0 || directorPhone.length > 0)

  // ── Facturation de l'année par défaut (serveur, règle unique du montant dû) ──
  const currentBilling = currentBillingQuery.data
  const overdueCount = currentBilling?.totals.overdueMonths ?? 0
  const isPaymentOverdue = overdueCount > 0
  const remainingMonthOptions = (currentBilling?.months ?? [])
    .filter((m) => !m.isFuture && m.status !== "paid" && m.status !== "no-due")
    .map((m) => m.month)
  const paymentEndOptions = payment.periodFrom
    ? remainingMonthOptions.filter((ym) => ym >= payment.periodFrom)
    : remainingMonthOptions
  // Équivalent mensuel du plan actuel (aide à la saisie du montant).
  const effectiveMrr = school?.plan.monthlyEquivalentFcfa ?? 0
  const billingYears = billingYearsQuery.data?.years ?? []
  const shownBillingYear = billingView.data?.year
  const isBillingReadOnly = shownBillingYear?.isReadOnly ?? false
  const todayIso = new Date().toISOString().slice(0, 10)

  const activeUsersRatePct =
    school && school.usageStats.nbUsers > 0
      ? Math.min(100, Math.max(0, Math.round((school.usageStats.activeUsers7d / school.usageStats.nbUsers) * 100)))
      : 0
  const studentsPerTeacher =
    school && school.usageStats.teachersCount > 0
      ? Number((school.usageStats.studentsCount / school.usageStats.teachersCount).toFixed(1))
      : 0
  const dataQualityAlerts = school
    ? [
        school.usageStats.activeUsers7d > school.usageStats.nbUsers
          ? "Incohérence: actifs 7j > utilisateurs totaux."
          : null,
        // Reste dû de la période (mois, trimestre…) comparé au montant négocié de cette période.
        school.usageStats.remainingCurrentPeriodFcfa > school.usageStats.amountPerPeriodFcfa
          ? "Incohérence: reste à verser > montant attendu."
          : null,
      ].filter((item): item is string => item !== null)
    : []

  // Historique SMS - données dérivées
  const currentMonthData = smsFeatureStatsQuery.data?.current_month
  const historyData = smsFeatureStatsQuery.data?.history ?? []
  const currentYM = new Date().toISOString().slice(0, 7)

  // Mois en retard = mois passés avec commission_remaining_fcfa > 0
  const overdueMonths = historyData.filter(
    (row) => row.month < currentYM && row.commission_remaining_fcfa > 0
  )
  // Historique filtré : ne montrer que les mois avec activité réelle (évite le bruit des mois à 0)
  const historyWithActivity = historyData.filter(
    (row) => row.total_collected_fcfa > 0 || row.commission_paid_fcfa > 0 || row.commission_remaining_fcfa > 0
  )

  const isCurrentMonthInHeader = revenueMonth === currentYM
  const revenueRowForMonth = historyData.find((row) => row.month === revenueMonth)
  const revenueDisplayData = isCurrentMonthInHeader ? currentMonthData : revenueRowForMonth

  const isNextMonthDisabled = revenueMonth >= currentYM

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
      <OfflineIndicator />

      {/* En-tête */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <Button variant="ghost" size="sm" className="gap-2 px-0" onClick={() => navigate("/admin/schools")}>
            <ArrowLeft className="h-4 w-4" />
            Retour
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">{school?.metadata.name ?? "Détail école"}</h1>
          <p className="text-sm text-muted-foreground">{school?.metadata.subdomain}.edutrack.ci</p>
        </div>
        {school ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isPaymentOverdue && (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangle className="h-3 w-3" />
                {overdueCount} mois non soldé{overdueCount > 1 ? "s" : ""}
              </Badge>
            )}
            {overdueMonths.length > 0 && (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangle className="h-3 w-3" />
                {overdueMonths.length} reversement{overdueMonths.length > 1 ? "s" : ""} en retard
              </Badge>
            )}
            <Badge variant="outline">{planLabel(school.plan.smsMode)}</Badge>
            <Badge>{school.metadata.status}</Badge>
          </div>
        ) : null}
      </div>

      <OfflineDisabledFieldset>
        {schoolQuery.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Impossible de charger cette école.</AlertDescription>
          </Alert>
        ) : null}

        {school ? (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList className="flex h-auto flex-wrap  min-h-12">
              <TabsTrigger value="config" className="min-h-12">Configuration</TabsTrigger>
              <TabsTrigger value="users"  className="min-h-12">Utilisateurs</TabsTrigger>
              <TabsTrigger value="school-year" className="min-h-12">Cycle scolaire</TabsTrigger>
              <TabsTrigger value="imports" className="min-h-12">Imports de l’école</TabsTrigger>
              <TabsTrigger value="abonnement" className="min-h-12">Facturation</TabsTrigger>
              <TabsTrigger value="sms-revenus" className="min-h-12">
                SMS
                {overdueMonths.length > 0 && (
                  <span className="ml-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-xs text-destructive-foreground">
                    {overdueMonths.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="stats" className="min-h-12">Statistiques</TabsTrigger>
            </TabsList>

            {/* ══════════════════════════════════════════════════
                ONGLET 1 - CONFIGURATION
            ══════════════════════════════════════════════════ */}
            <TabsContent value="config" className="space-y-5">
              
              <div className="grid gap-3 md:grid-cols-2">
                {/* Identité & statut commercial */}
                <Card className="shadow-sm">
                  <CardHeader className="space-y-1 mb-4">
                    <CardTitle>Identité & statut</CardTitle>
                    <CardDescription>Informations de l&apos;établissement et statut commercial. Le plan se règle dans l&apos;onglet Facturation.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Nom de l&apos;établissement</Label>
                      <Input value={config.name} onChange={(e) => setConfig((p) => ({ ...p, name: e.target.value }))} />
                    </div>
                    <div className="space-y-2">
                      <Label>Ville</Label>
                      <Input value={config.city} onChange={(e) => setConfig((p) => ({ ...p, city: e.target.value }))} />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label>Adresse</Label>
                      <Input value={config.address} onChange={(e) => setConfig((p) => ({ ...p, address: e.target.value }))} />
                    </div>
                    <div className="space-y-2">
                      <Label>Année scolaire active</Label>
                      <Input
                        placeholder="09/2025 - 06/2026"
                        value={config.activeSchoolYear}
                        onChange={(e) => setConfig((p) => ({ ...p, activeSchoolYear: e.target.value }))}
                      />
                      {config.activeSchoolYear.trim() && !SCHOOL_YEAR_REGEX.test(config.activeSchoolYear.trim()) ? (
                        <p className="text-xs text-destructive">Format attendu : MM/YYYY - MM/YYYY</p>
                      ) : null}
                    </div>
                    <div className="space-y-2">
                      <Label>Type d&apos;établissement</Label>
                      <Select value={config.teachingType} onValueChange={(v) => setConfig((p) => ({ ...p, teachingType: v as TeachingType }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{TEACHING_OPTIONS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">{`Terme affiché dans l’école : « ${studentLabelsFor(config.teachingType).plural} ».`}</p>
                    </div>
                    <div className="space-y-2">
                      <Label>Titre responsable</Label>
                      <Input value={config.directorTitle} onChange={(e) => setConfig((p) => ({ ...p, directorTitle: e.target.value }))} />
                    </div>

                    <div className="md:col-span-2">
                      <Separator className="my-1" />
                    </div>

                    <div className="space-y-2">
                      <Label>Plan</Label>
                      <div className="flex min-h-10 flex-wrap items-center gap-2">
                        <Badge variant="outline">{planLabel(school.plan.smsMode)}</Badge>
                        <Button type="button" variant="link" className="h-auto px-0" onClick={() => setActiveTab("abonnement")}>
                          Modifier dans Facturation
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Statut</Label>
                      <Select value={config.status} onValueChange={(v) => setConfig((p) => ({ ...p, status: v as TenantStatus }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{STATUS_OPTIONS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>

                <div  className="flex flex-col gap-4">
                  {/* Limites & quotas */}
                  <Card className="shadow-sm">
                    <CardHeader className="space-y-1 mb-4 border-none">
                      <CardTitle>Limites & quotas</CardTitle>
                      <CardDescription>
                        Professeurs et staff autorisés par le plan de l&apos;école (onglet Facturation) : ce quota bloque
                        la création et la réactivation de comptes.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {/* Jauges : professeurs vs quota profs, staff vs quota admin */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {([
                          {
                            label: "Professeurs",
                            hint: "Plan de l’école",
                            current: schoolUsersQuery.data?.teachers.filter((u) => u.isActive).length ?? school.usageStats.teachersCount,
                            max: school.plan.maxTeachers,
                          },
                          {
                            label: "Staff admin",
                            hint: "Plan de l’école",
                            current: schoolUsersQuery.data?.staff.filter((u) => u.isActive).length ?? 0,
                            max: school.plan.maxStaff,
                          },
                        ] as const).map(({ label, hint, current, max }) => {
                          const pct = max > 0 ? Math.round((current / max) * 100) : 0
                          const isAtLimit = current >= max
                          const isNearLimit = pct >= 80 && !isAtLimit
                          return (
                            <div
                              key={label}
                              className={`rounded-lg border p-3 text-sm ${isAtLimit ? "border-destructive bg-destructive/5" : isNearLimit ? "border-amber-300 bg-amber-50" : "bg-muted/30"}`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="text-xs text-muted-foreground/60">{hint}</p>
                              </div>
                              <p className={`font-semibold ${isAtLimit ? "text-destructive" : ""}`}>
                                {current} / {max}
                                {isAtLimit && <span className="ml-2 text-xs font-normal">⚠ Limite atteinte</span>}
                                {isNearLimit && <span className="ml-2 text-xs font-normal text-amber-900">Proche de la limite</span>}
                              </p>
                              <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${isAtLimit ? "bg-destructive" : isNearLimit ? "bg-amber-400" : "bg-primary"}`}
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Champs d'édition alignés sur les jauges */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>Seuil d&apos;alerte SMS / mois</Label>
                          <Input
                            type="number" min={0} max={200000}
                            value={config.maxSmsPerMonth}
                            onChange={(e) => setConfig((p) => ({ ...p, maxSmsPerMonth: clampInt(e.target.value, 0, 200000, p.maxSmsPerMonth) }))}
                          />
                          <p className="text-xs text-muted-foreground">
                            0 = pas de seuil. Simple alerte : aucun SMS n&apos;est bloqué quand le seuil est dépassé.
                          </p>
                        </div>
                        <div className="flex items-start gap-3 pt-6">
                          <Checkbox
                            id="can-export-data"
                            checked={config.canExportData}
                            onCheckedChange={(checked) => setConfig((p) => ({ ...p, canExportData: Boolean(checked) }))}
                          />
                          <div>
                            <Label htmlFor="can-export-data">Export des données autorisé</Label>
                            <p className="text-xs text-muted-foreground">
                              L&apos;école peut exporter élèves, profs, notes, etc.
                            </p>
                          </div>
                        </div>
                      </div>

                    </CardContent>
                  </Card>

                  {/* Permissions SMS templates */}
                  <Card className="shadow-sm">
                    <CardHeader className="space-y-1 mb-4 border-none">
                      <CardTitle>Permissions SMS</CardTitle>
                      <CardDescription>
                        Contrôle de la personnalisation des templates SMS côté établissement.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="can-edit-template"
                          checked={config.canEditSmsTemplate}
                          onCheckedChange={(checked) => setConfig((p) => ({ ...p, canEditSmsTemplate: Boolean(checked) }))}
                        />
                        <Label htmlFor="can-edit-template">Autoriser la personnalisation des templates SMS</Label>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Les templates globaux (absence élève, relance paiement) sont définis dans{" "}
                        <strong>SMS &amp; Notifs</strong>. Cette option autorise uniquement la personnalisation locale de
                        l&apos;école.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => forceSmsTemplateResyncMutation.mutate()}
                          disabled={forceSmsTemplateResyncMutation.isPending}
                        >
                          {forceSmsTemplateResyncMutation.isPending ? "Resynchronisation..." : "Forcer resynchronisation templates"}
                        </Button>
                        <Button type="button" variant="ghost" className="px-2" onClick={() => navigate("/admin/sms")}>
                          Ouvrir Revenus SMS →
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>

              {/* Bouton global de sauvegarde config */}
              <div className="flex justify-end">
                <Button
                  onClick={() => updateMutation.mutate()}
                  disabled={updateMutation.isPending || !isConfigValid}
                  className="min-w-40"
                >
                  {updateMutation.isPending ? "Enregistrement..." : "Enregistrer la configuration"}
                </Button>
              </div>
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                ONGLET 2 - UTILISATEURS
            ══════════════════════════════════════════════════ */}
            <TabsContent value="users" className="space-y-4">
              {schoolUsersQuery.isLoading ? (
                <div className="grid gap-4 md:grid-cols-3">
                  <Skeleton className="h-24 rounded-lg" />
                  <Skeleton className="h-24 rounded-lg" />
                  <Skeleton className="h-24 rounded-lg" />
                </div>
              ) : null}

              {createdDirectorCredentials ? (
                <Alert>
                  <AlertDescription className="space-y-1 text-sm">
                    <p className="font-medium text-foreground">Accès responsable créé</p>
                    <p>Nom: <strong>{createdDirectorCredentials.name}</strong></p>
                    <p>Téléphone: <strong>{formatIvorianPhone(createdDirectorCredentials.phone)}</strong></p>
                    <p>Email: <strong>{createdDirectorCredentials.email ?? "-"}</strong></p>
                    <p>Mot de passe: <strong>{createdDirectorCredentials.password}</strong></p>
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-4 md:grid-cols-3">
                <Card className="shadow-sm">
                  <CardHeader className="pb-2 border-none">
                    <CardDescription>Responsable école</CardDescription>
                    <CardTitle>{schoolUsersQuery.data?.director?.name ?? "-"}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    {credentialLabel(schoolUsersQuery.data?.director?.phone ?? null, schoolUsersQuery.data?.director?.email ?? null)}
                  </CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardHeader className="pb-2  border-none">
                    <CardDescription>Staff admin</CardDescription>
                    <CardTitle>{schoolUsersQuery.data?.staff.length ?? 0}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">Comptes secrétariat / administratif</CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardHeader className="pb-2 border-none">
                    <CardDescription>Professeurs</CardDescription>
                    <CardTitle>{schoolUsersQuery.data?.teachers.length ?? 0}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">Comptes enseignants</CardContent>
                </Card>
              </div>
              <div className="grid gap-4 md:grid-cols-[1fr_2fr]"> 
                <Card className="shadow-sm">
                  <CardHeader className="pb-4 border-none">
                    <div className="flex items-center justify-between gap-3">
                      <CardTitle className="flex items-center gap-2">
                        <KeyRound className="h-4 w-4" />
                        Responsable école
                      </CardTitle>
                      {schoolUsersQuery.data?.director && !isDirectorEditing ? (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          className="gap-2"
                          onClick={() => setIsDirectorEditing(true)}
                        >
                          <Pencil className="h-4 w-4" />
                          Modifier
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    {!schoolUsersQuery.data?.director ? (
                      <p className="text-muted-foreground">Aucun responsable école trouvé.</p>
                    ) : isDirectorEditing ? (
                      <div className="space-y-4">
                        <div className="grid gap-4 md:grid-cols-3">
                          <div className="space-y-2">
                            <Label htmlFor="director-name">Nom complet</Label>
                            <Input
                              id="director-name"
                              value={directorDraft.name}
                              onChange={(event) => setDirectorDraft((prev) => ({ ...prev, name: event.target.value }))}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="director-phone">Téléphone</Label>
                            <PhoneInput
                              id="director-phone"
                              value={directorDraft.phone}
                              onValueChange={(phone) => setDirectorDraft((prev) => ({ ...prev, phone }))}
                            />
                            {directorPhone.length > 0 && !PHONE_CI_REGEX.test(directorPhone) ? (
                              <p className="text-xs text-destructive">{PHONE_INVALID_MESSAGE}</p>
                            ) : null}
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="director-email">Email</Label>
                            <Input
                              id="director-email"
                              type="email"
                              value={directorDraft.email}
                              onChange={(event) => setDirectorDraft((prev) => ({ ...prev, email: event.target.value }))}
                              placeholder="responsable@ecole.ci"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            className="gap-2"
                            disabled={updateDirectorMutation.isPending || !isDirectorFormValid}
                            onClick={() => updateDirectorMutation.mutate()}
                          >
                            <Save className="h-4 w-4" />
                            {updateDirectorMutation.isPending ? "Enregistrement..." : "Enregistrer"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="gap-2"
                            disabled={updateDirectorMutation.isPending}
                            onClick={() => {
                              const director = schoolUsersQuery.data?.director
                              setDirectorDraft({
                                name: director?.name ?? "",
                                phone: normalizeIvorianPhone(director?.phone ?? ""),
                                email: director?.email ?? "",
                              })
                              setIsDirectorEditing(false)
                            }}
                          >
                            <X className="h-4 w-4" />
                            Annuler
                          </Button>
                          {!isDirectorFormValid ? (
                            <p className="text-xs text-muted-foreground">Nom et au moins un contact valide sont requis.</p>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p>Nom: <strong>{schoolUsersQuery.data.director.name}</strong></p>
                        <p>Téléphone: <strong>{formatIvorianPhone(schoolUsersQuery.data.director.phone) || "-"}</strong></p>
                        <p>Email: <strong>{schoolUsersQuery.data.director.email ?? "-"}</strong></p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="shadow-sm">
                  <CardHeader className="pb-4 border-none">
                    <CardTitle>Staff administratif</CardTitle>
                    <CardDescription>Comptes secrétariat avec identifiants de connexion.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Nom</TableHead>
                            <TableHead>Rôle</TableHead>
                            <TableHead>Postes</TableHead>
                            <TableHead>Identifiant</TableHead>
                            <TableHead>Dernière connexion</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(schoolUsersQuery.data?.staff ?? []).map((item) => (
                            <TableRow key={item.id}>
                              <TableCell>{item.name}</TableCell>
                              <TableCell>{item.role}</TableCell>
                              <TableCell>{item.positions.length > 0 ? item.positions.join(", ") : "-"}</TableCell>
                              <TableCell>{credentialLabel(item.phone, item.email)}</TableCell>
                              <TableCell>{formatDateTime(item.lastLoginAt)}</TableCell>
                            </TableRow>
                          ))}
                          {!schoolUsersQuery.isLoading && (schoolUsersQuery.data?.staff ?? []).length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="text-sm text-muted-foreground">Aucun utilisateur staff.</TableCell>
                            </TableRow>
                          ) : null}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card className="shadow-sm">
                <CardHeader className="pb-4 border-none">
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    Professeurs
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nom</TableHead>
                          <TableHead>Username</TableHead>
                          <TableHead>Téléphone</TableHead>
                          <TableHead>Dernière connexion</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(schoolUsersQuery.data?.teachers ?? []).map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>{item.name}</TableCell>
                            <TableCell>{item.username ?? "-"}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatIvorianPhone(item.phone) || "-"}</TableCell>
                            <TableCell>{formatDateTime(item.lastLoginAt)}</TableCell>
                          </TableRow>
                        ))}
                        {!schoolUsersQuery.isLoading && (schoolUsersQuery.data?.teachers ?? []).length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-sm text-muted-foreground">Aucun professeur.</TableCell>
                          </TableRow>
                        ) : null}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                ONGLET 3bis - ANNÉE SCOLAIRE (action super admin)
            ══════════════════════════════════════════════════ */}
            <TabsContent value="school-year" className="space-y-5">

              <div className="grid gap-3 md:grid-cols-[2fr_1fr] md:items-start">
                <Card className="shadow-sm">
                  <CardHeader className="space-y-1 mb-4 ">
                    <CardTitle className="flex items-center gap-2">
                      <CalendarClock className="h-4 w-4" />
                      Année scolaire active
                    </CardTitle>
                    <CardDescription>
                      Vous êtes en mesure de basculer l&apos;école sur une nouvelle année. Le responsable école
                      configure la revue de fin d&apos;année et les décisions de passage, mais ne peut pas ouvrir
                      une nouvelle année.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {schoolYearQuery.isLoading ? (
                      <Skeleton className="h-16 w-full rounded-lg" />
                    ) : schoolYearQuery.isError ? (
                      <Alert variant="destructive">
                        <AlertDescription>Impossible de charger l&apos;année scolaire.</AlertDescription>
                      </Alert>
                    ) : schoolYearQuery.data?.hasActiveYear ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-40 space-y-1">
                          <p className="text-xs text-muted-foreground">Libellé</p>
                          <p className="font-semibold">{schoolYearQuery.data.activeYear?.label}</p>
                        </div>
                        <div className="min-w-40 space-y-1">
                          <p className="text-xs text-muted-foreground">Période</p>
                          <p className="text-sm">
                            {formatDate(schoolYearQuery.data.activeYear?.startDate ?? "")} →{" "}
                            {formatDate(schoolYearQuery.data.activeYear?.endDate ?? "")}
                          </p>
                        </div>
                        {schoolYearQuery.data.activeYear?.endOfYearReviewStartDate ? (
                          <div className="min-w-40 space-y-1">
                            <p className="text-xs text-muted-foreground">Revue de fin d&apos;année</p>
                            <p className="text-sm">{formatDate(schoolYearQuery.data.activeYear.endOfYearReviewStartDate)}</p>
                          </div>
                        ) : null}
                        <div className="min-w-40 space-y-1">
                          <p className="text-xs text-muted-foreground">Cycle d&apos;évaluation</p>
                          <p className="text-sm">{schoolYearQuery.data.activeYear?.gradingPeriodType === "semester" ? "2 semestres" : "3 trimestres"}</p>
                        </div>
                        <Badge
                          variant="outline"
                          className={
                            schoolYearQuery.data.isEndOfYearWindowOpen
                              ? "border-green-200 bg-green-50 text-green-700"
                              : "border-slate-200 bg-slate-50 text-slate-700"
                          }
                        >
                          {schoolYearQuery.data.isEndOfYearWindowOpen
                            ? "Fenêtre de fin d'année ouverte"
                            : "Fenêtre de fin d'année fermée"}
                        </Badge>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">Aucune année scolaire active pour cette école.</p>
                    )}
                  </CardContent>
                </Card>

                <Card className="shadow-sm">
                  <CardHeader>
                    <CardTitle>Ouvrir la nouvelle année scolaire</CardTitle>
                    <CardDescription>
                      Action à fort impact : la nouvelle année devient active et l&apos;année active actuelle passe
                      définitivement au statut &laquo;&nbsp;closé&nbsp;&raquo;.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 mt-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="open-year-label">Libellé</Label>
                        <Input
                          id="open-year-label"
                          placeholder="2026-2027"
                          maxLength={25}
                          value={openYearForm.label}
                          onChange={(e) => setOpenYearForm((p) => ({ ...p, label: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="open-year-start">Date de début</Label>
                        <Input
                          id="open-year-start"
                          type="date"
                          value={openYearForm.startDate}
                          max={isCivilDate(openYearForm.endDate) ? addDaysIso(openYearForm.endDate, -1) : undefined}
                          onChange={(e) => changeYearDate("startDate", e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="open-year-end">Date de fin</Label>
                        <Input
                          id="open-year-end"
                          type="date"
                          value={openYearForm.endDate}
                          min={isCivilDate(openYearForm.startDate) ? addDaysIso(openYearForm.startDate, 1) : undefined}
                          onChange={(e) => changeYearDate("endDate", e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="open-year-period-type">Cycle d&apos;évaluation</Label>
                        <Select value={openYearForm.periodType} onValueChange={(value: "trimester" | "semester") => setOpenYearForm((p) => ({ ...p, periodType: value }))}>
                          <SelectTrigger id="open-year-period-type" className="min-h-10"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="trimester">Trimestres (3 périodes)</SelectItem>
                            <SelectItem value="semester">Semestres (2 périodes)</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">Les périodes sont créées automatiquement. Le passage à la suivante dépend de la génération complète des bulletins, pas d&apos;une date.</p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="open-year-review">Début revue de fin d&apos;année</Label>
                        <Input
                          id="open-year-review"
                          type="date"
                          value={openYearForm.reviewDate}
                          max={isCivilDate(openYearForm.endDate) ? addDaysIso(openYearForm.endDate, -1) : undefined}
                          onChange={(e) => changeYearDate("reviewDate", e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">Vide = 30 jours avant la date de fin.</p>
                      </div>
                    </div>
                    {yearDateMessage ? <p role="alert" className="text-sm text-destructive">{yearDateMessage}</p> : null}
                    {!isYearFormValid ? (
                      <p className="text-xs text-muted-foreground">
                        Libellé requis, début strictement antérieure à la fin, revue avant la fin si renseignée.
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      disabled={!isYearFormValid || openYearMutation.isPending}
                      onClick={() => setConfirmOpenYearOpen(true)}
                    >
                      {openYearMutation.isPending ? "Ouverture..." : "Ouvrir la nouvelle année scolaire"}
                    </Button>
                  </CardContent>
                </Card>
              </div>


              <AlertDialog open={confirmOpenYearOpen} onOpenChange={setConfirmOpenYearOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Confirmer l&apos;ouverture de l&apos;année ?</AlertDialogTitle>
                    <AlertDialogDescription>
                      L&apos;année {openYearForm.label || "saisie"} deviendra active immédiatement.
                      {schoolYearQuery.data?.activeYear
                        ? ` L'année ${schoolYearQuery.data.activeYear.label} passera à "closed" et ne pourra plus être utilisée pour les pointages.`
                        : ""}{" "}
                      Cette opération est difficilement réversible.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => openYearMutation.mutate()}
                      disabled={openYearMutation.isPending}
                    >
                      {openYearMutation.isPending ? "Ouverture..." : "Confirmer l'ouverture"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </TabsContent>

            <TabsContent value="imports" className="space-y-6">
              <Card className="shadow-sm">
                <CardHeader>
                  <CardTitle>Accès à la reprise</CardTitle>
                  <CardDescription>
                    Activez la reprise en cours d’année pour importer les niveaux, matières, salles,
                    classes, élèves et paiements de cette école. Les affectations professeurs restent disponibles.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center gap-3">
                  <Checkbox
                    id="midyear-onboarding"
                    checked={config.midYearOnboarding}
                    disabled={midYearMutation.isPending}
                    onCheckedChange={(checked) => midYearMutation.mutate(checked === true)}
                  />
                  <div className="space-y-1">
                    <Label htmlFor="midyear-onboarding" className="flex min-h-12 items-center">
                      Activer la reprise en cours d’année
                    </Label>
                    {midYearMutation.isPending ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner size="sm" />Mise à jour en cours…</p> : null}
                  </div>
                </CardContent>
              </Card>
              <MidyearImportPanel
                key={`${tenantId}-${config.midYearOnboarding ? "recovery" : "assignments"}`}
                tenantId={tenantId as string}
                schoolName={school.metadata.name}
                teachersOnly={!config.midYearOnboarding}
              />
            </TabsContent>

            <TabsContent value="abonnement" className="space-y-5">
              {/* Année scolaire affichée : l'année active par défaut, les autres en lecture seule. */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1.5">
                  <Label htmlFor="billing-school-year">Année scolaire</Label>
                  {billingYearsQuery.isLoading ? (
                    <Skeleton className="h-12 w-full sm:w-64" />
                  ) : billingYears.length > 0 ? (
                    <Select
                      value={shownBillingYear?.key ?? billingYearsQuery.data?.defaultKey ?? undefined}
                      onValueChange={(value) => setBillingYearKey(value)}
                    >
                      <SelectTrigger id="billing-school-year" className="min-h-12 w-full sm:w-64" aria-label="Année scolaire">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {billingYears.map((year) => (
                          <SelectItem key={year.key} value={year.key}>
                            {year.label}{year.isDefault ? " (en cours)" : year.status === "closed" ? " (clôturée)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                </div>
                {billingYearsQuery.data?.source === "platform" ? (
                  <p className="text-xs text-muted-foreground sm:max-w-sm sm:text-right">
                    Aucune année scolaire ouverte pour cette école : années de la plateforme, du 1er septembre au 31 août.
                  </p>
                ) : null}
              </div>
              {billingYearsQuery.isError ? (
                <QueryErrorState
                  message="Impossible de charger les années scolaires de l'école."
                  onRetry={() => void billingYearsQuery.refetch()}
                  isRetrying={billingYearsQuery.isFetching}
                />
              ) : null}

              {isBillingReadOnly && shownBillingYear ? (
                <Alert>
                  <AlertDescription>
                    <strong>
                      {shownBillingYear.startDate > todayIso ? "Année à venir, lecture seule." : "Année clôturée, lecture seule."}
                    </strong>{" "}
                    Le calendrier est recalculé avec le plan en vigueur à l&apos;époque. Pour enregistrer un paiement, modifier le
                    plan ou relancer l&apos;école, revenez à l&apos;année en cours.
                  </AlertDescription>
                </Alert>
              ) : null}

              {!isBillingReadOnly && overdueCount > 0 ? (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    <strong>{overdueCount} mois non soldé{overdueCount > 1 ? "s" : ""}</strong> - {formatFcfa(currentBilling?.totals.remainingToDateFcfa ?? 0)} restent dus
                    sur les mensualités échues. Voir le calendrier ci-dessous.
                  </AlertDescription>
                </Alert>
              ) : null}

              {!isBillingReadOnly ? (() => {
                const stats = school.usageStats
                const plan = school.plan
                return (
                  <>
                {/* A - Plan personnalisé de l'école (montant négocié, quotas, SMS) */}
                <Card className="shadow-sm">
                  <CardHeader className="pb-4 border-none">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <CardTitle className="text-base">Plan de l&apos;école</CardTitle>
                        <CardDescription>{SMS_MODE_DESCRIPTIONS[plan.smsMode]}</CardDescription>
                      </div>
                      {!isPlanEditing ? (
                        <Button type="button" variant="outline" className="min-h-10 gap-2" onClick={() => setIsPlanEditing(true)}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Modifier le plan
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                        <p className="text-xs text-muted-foreground">Plan</p>
                        <p className="font-semibold">{planLabel(plan.smsMode)}</p>
                        {plan.smsMode === "subscription" ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Commission : {plan.commissionPct} %{plan.commissionPct === 0 ? " (aucun reversement)" : ""}
                          </p>
                        ) : null}
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                        <p className="text-xs text-muted-foreground">Montant négocié</p>
                        <p className="font-semibold">{formatFcfa(plan.amountFcfa)} {BILLING_CYCLE_PER[plan.billingCycle]}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {BILLING_CYCLE_LABELS[plan.billingCycle]} · {formatFcfa(plan.monthlyEquivalentFcfa)} / mois
                        </p>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                        <p className="text-xs text-muted-foreground">Utilisateurs autorisés</p>
                        <p className="font-semibold">{plan.maxTeachers} professeurs · {plan.maxStaff} staff</p>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                        <p className="text-xs text-muted-foreground">Période en cours</p>
                        <p className="font-semibold">{formatDate(stats.currentPeriodStart)} → {formatDate(stats.currentPeriodEnd)}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Reste dû : {formatFcfa(stats.remainingCurrentPeriodFcfa)} sur {formatFcfa(stats.amountPerPeriodFcfa)}
                        </p>
                      </div>
                    </div>

                    {isPlanEditing ? (
                      <div className="space-y-4 rounded-lg border border-dashed p-4">
                        <SchoolPlanFields
                          value={planDraft}
                          onChange={setPlanDraft}
                          errors={planSubmitted ? planErrors : {}}
                          currentTeachers={schoolUsersQuery.data?.teachers.filter((u) => u.isActive).length}
                          currentStaff={schoolUsersQuery.data?.staff.filter((u) => u.isActive).length}
                          disabled={updatePlanMutation.isPending}
                        />
                        {planDraft.billingCycle !== plan.billingCycle ? (
                          <p className="text-xs text-amber-700">
                            Changer de périodicité recale la fin de la période en cours sur la nouvelle durée.
                          </p>
                        ) : null}
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-12"
                            disabled={updatePlanMutation.isPending}
                            onClick={() => {
                              setIsPlanEditing(false)
                              setPlanSubmitted(false)
                              setPlanDraft(planToDraft(plan))
                            }}
                          >
                            Annuler
                          </Button>
                          <Button type="button" className="min-h-12 gap-2" disabled={updatePlanMutation.isPending} onClick={submitPlan}>
                            {updatePlanMutation.isPending ? <Spinner size="sm" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                            {updatePlanMutation.isPending ? "Enregistrement..." : "Enregistrer le plan"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
                  </>
                )
              })() : null}

              <SchoolBillingYearPanel
                data={billingView.data}
                isLoading={billingView.isLoading || billingYearsQuery.isLoading}
                isError={billingView.isError}
                isRetrying={billingView.isFetching}
                onRetry={() => void billingView.refetch()}
              />

              {!isBillingReadOnly ? (
                <div className="grid gap-3 md:grid-cols-2 md:items-start">
                {/* C - Enregistrer un paiement */}
                <Card className="shadow-sm">
                  <CardHeader className="pb-4">
                    <CardTitle className="text-base">Enregistrer un paiement</CardTitle>
                    <CardDescription>
                      La période couverte est obligatoire et se saisit en mois. Le montant couvre les mois
                      entiers dans l'ordre ; un mois partiellement couvert reste non soldé.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 mt-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Date de paiement</Label>
                        <Input type="date" value={payment.date} max={paymentToday} aria-invalid={Boolean(paymentDateIssue)}
                          onChange={(e) => setPayment((p) => ({ ...p, date: e.target.value }))} />
                        {paymentDateIssue ? <p role="alert" className="text-sm text-destructive">{paymentDateIssue}</p> : null}
                      </div>
                      <div className="space-y-2">
                        <Label>
                          Montant (FCFA)
                          {effectiveMrr > 0 && (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              Équivalent mensuel : {formatFcfa(effectiveMrr)}
                            </span>
                          )}
                        </Label>
                        <Input type="number" min={1}
                          placeholder={effectiveMrr > 0 ? String(effectiveMrr) : "Ex: 50 000"}
                          value={payment.amount}
                          onChange={(e) => setPayment((p) => ({ ...p, amount: e.target.value }))} />
                      </div>
                      <div className="space-y-2">
                        <Label>Moyen de paiement</Label>
                        <Select value={payment.provider}
                          onValueChange={(v) => setPayment((p) => ({ ...p, provider: v as typeof payment.provider }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {PAYMENT_PROVIDERS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Référence transaction</Label>
                        <Input placeholder="Optionnel" value={payment.reference}
                          onChange={(e) => setPayment((p) => ({ ...p, reference: e.target.value }))} />
                      </div>
                      <div className="space-y-2">
                        <Label>Mois couvert - début <span className="text-destructive">*</span></Label>
                        {remainingMonthOptions.length > 0 ? (
                          <Select value={payment.periodFrom}
                            onValueChange={(value) => setPayment((p) => ({
                              ...p,
                              periodFrom: value,
                              periodTo: value > p.periodTo ? "" : p.periodTo,
                            }))}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {remainingMonthOptions.map((ym) => (
                                <SelectItem key={ym} value={ym}>{monthLabel(ym)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="rounded-md border border-muted/50 bg-muted/10 p-3 text-sm text-muted-foreground">
                            Aucun mois restant à solder.
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label>Mois couvert - fin <span className="text-destructive">*</span></Label>
                        {payment.periodFrom && paymentEndOptions.length > 0 ? (
                          <Select value={payment.periodTo}
                            onValueChange={(value) => setPayment((p) => ({ ...p, periodTo: value }))}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {paymentEndOptions.map((ym) => (
                                <SelectItem key={ym} value={ym}>{monthLabel(ym)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="rounded-md border border-muted/50 bg-muted/10 p-3 text-sm text-muted-foreground">
                            Sélectionnez d'abord un mois de début valide.
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button onClick={() => addPaymentMutation.mutate()}
                        disabled={addPaymentMutation.isPending || !canSubmitPayment}>
                        {addPaymentMutation.isPending ? "Enregistrement..." : "Enregistrer le paiement"}
                      </Button>
                      {!canSubmitPayment && !paymentDateIssue && Number(payment.amount) > 0 && payment.date.length > 0 && (
                        <p className="text-xs text-muted-foreground">Renseignez la période couverte pour valider.</p>
                      )}
                      {effectiveMrr > 0 && Number(payment.amount) > 0 && Number(payment.amount) < effectiveMrr ? (
                        <p className="text-xs text-amber-700">
                          Montant inférieur à une mensualité : le mois restera partiellement couvert, donc non soldé.
                        </p>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>


                {/* E - Relance SMS */}
                <Card className="shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      {school.plan.smsMode === "disabled" ? "Relance paiement par e-mail" : "Relance paiement (SMS et e-mail)"}
                    </CardTitle>
                    <CardDescription>
                      {school.plan.smsMode === "disabled"
                        ? "Envoie un e-mail au responsable école (SMS non inclus dans le plan). Disponible dès qu’au moins un mois est impayé."
                        : "Envoie un SMS et un e-mail au responsable école. Disponible dès qu’au moins un mois est impayé."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 mt-4">
                    <div className="grid gap-2 text-sm md:grid-cols-2">
                      <p>
                        État:{" "}
                        <strong className={overdueCount > 0 ? "text-destructive" : "text-green-700"}>
                          {overdueCount > 0
                            ? `${overdueCount} mois impayé${overdueCount > 1 ? "s" : ""} - ${formatFcfa(currentBilling?.totals.remainingToDateFcfa ?? 0)}`
                            : "À jour"}
                        </strong>
                      </p>
                      <p>Dernière relance: <strong>{formatDateTime(school.usageStats.lastPaymentReminderAt)}</strong></p>
                    </div>
                    <Button
                      type="button"
                      variant={overdueCount > 0 ? "destructive" : "outline"}
                      className="gap-2"
                      onClick={() => paymentReminderMutation.mutate()}
                      disabled={overdueCount === 0 || paymentReminderMutation.isPending}
                    >
                      <Send className="h-4 w-4" />
                      {paymentReminderMutation.isPending ? "Envoi..." : "Envoyer relance SMS"}
                    </Button>
                    {overdueCount === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Le bouton se déverrouille dès qu&apos;un mois passé est non couvert.
                      </p>
                    )}
                  </CardContent>
                </Card>
                </div>
              ) : null}
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                ONGLET 4 - SMS & REVENUS
            ══════════════════════════════════════════════════ */}
            <TabsContent value="sms-revenus" className="space-y-6">

              {/* ── Section A : Paramètres SMS ── */}
              <div>
                <h2 className="mb-1 text-base font-semibold">Paramètres SMS</h2>
                <p className="mb-3 text-xs text-muted-foreground">
                  Ces paramètres contrôlent le comportement du module SMS pour cet établissement.
                </p>
              </div> 

              <div className="grid gap-4 sm:grid-cols-3 sm:items-start">

                {/* Mode SMS : défini par le plan de l'école (onglet Facturation). */}
                <Card className="shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Plan SMS de l&apos;école</CardTitle>
                    <CardDescription>{SMS_MODE_DESCRIPTIONS[school.plan.smsMode]}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center mt-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{planLabel(school.plan.smsMode)}</p>
                      {school.plan.smsMode === "subscription" ? (
                        <p className="text-xs text-muted-foreground">
                          Commission négociée : {school.plan.commissionPct} %
                          {school.plan.commissionPct === 0 ? " · aucun reversement" : ""}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">Le portail parent reste ouvert à tous les parents liés à un élève.</p>
                      )}
                    </div>
                    <Button type="button" variant="outline" className="min-h-10 w-full sm:w-auto" onClick={() => { setActiveTab("abonnement"); setBillingYearKey(null); setIsPlanEditing(true) }}>
                      Modifier le plan
                    </Button>
                  </CardContent>
                </Card>

                {school.plan.smsMode === "subscription" ? (
                  <Card className="shadow-sm">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm">Plafond des alertes des abonnements</CardTitle>
                      <CardDescription>Nombre maximal d&apos;alertes SMS par enfant abonné et par mois.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 md:max-w-sm mt-4">
                      <Label htmlFor="sms-cap-per-student">Plafond SMS / élève / mois</Label>
                      <Input
                        id="sms-cap-per-student"
                        type="number" min={0}
                        value={smsConfigDraft.smsCapPerStudent}
                        onChange={(e) => setSmsConfigDraft((p) => ({ ...p, smsCapPerStudent: e.target.value }))}
                      />
                      <Button
                        type="button" variant="outline" className="min-h-12"
                        disabled={updateSmsFeatureConfigMutation.isPending}
                        onClick={() => updateSmsFeatureConfigMutation.mutate({ sms_cap_per_student: Number(smsConfigDraft.smsCapPerStudent) })}
                      >
                        {updateSmsFeatureConfigMutation.isPending ? "Enregistrement..." : "Sauvegarder"}
                      </Button>
                    </CardContent>
                  </Card>
                ) : null}

                {/* Options pointage : heures réelles / GPS */}
                <Card className="shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Paramètres de pointage</CardTitle>
                    <CardDescription>Options avancées de calcul des présences et des salaires.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 mt-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                        <div className="space-y-1">
                          <p className="text-sm font-medium">Calcul sur heures réelles</p>
                          <p className="text-xs text-muted-foreground">
                            Salaires calculés sur les minutes réellement effectuées (fallback planning si données absentes).
                          </p>
                        </div>
                        <Checkbox
                          id="use-real-hours"
                          checked={smsConfigDraft.useRealHours}
                          onCheckedChange={(checked) => setSmsConfigDraft((p) => ({ ...p, useRealHours: Boolean(checked) }))}
                        />
                      </div>
                      <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                        <div className="space-y-1">
                          <p className="text-sm font-medium">Vérification GPS des pointages</p>
                          <p className="text-xs text-muted-foreground">
                            Contrôle que le pointage a lieu dans le périmètre des coordonnées de la salle.
                          </p>
                        </div>
                        <Checkbox
                          id="geo-check-enabled"
                          checked={smsConfigDraft.geoCheckEnabled}
                          onCheckedChange={(checked) => setSmsConfigDraft((p) => ({ ...p, geoCheckEnabled: Boolean(checked) }))}
                        />
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={updateSmsFeatureConfigMutation.isPending}
                      onClick={() => updateSmsFeatureConfigMutation.mutate({
                        useRealHours: smsConfigDraft.useRealHours,
                        geoCheckEnabled: smsConfigDraft.geoCheckEnabled,
                      })}
                    >
                      Sauvegarder
                    </Button>
                  </CardContent>
                </Card>
              </div>

              {/* Revenus : plan Medium, ou ancienne école en plan Medium qui doit encore un reversement. */}
              {school.plan.smsMode === "subscription" || overdueMonths.length > 0 ? (
                <>
                  <Separator />

                  {/* ── Section B : Revenus par mois ── */}
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-base font-semibold">Revenus abonnements SMS</h2>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Mois précédent"
                          onClick={() => setRevenueMonth(prevMonth(revenueMonth))}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="min-w-24 text-center text-sm font-medium">{revenueMonth}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Mois suivant"
                          onClick={() => setRevenueMonth(nextMonth(revenueMonth))}
                          disabled={isNextMonthDisabled}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <StatCard
                        title="Souscriptions actives"
                        value={revenueDisplayData?.subscriptions_active ?? 0}
                        icon={<Users className="h-4 w-4" />}
                      />
                      <StatCard
                        title="Encaissé"
                        value={formatFcfa(revenueDisplayData?.total_collected_fcfa ?? 0)}
                        icon={<TrendingUp className="h-4 w-4" />}
                      />
                      {/* Reste à reverser : seule valeur actionnable. Commission due = info secondaire. */}
                      <div className={`rounded-lg border p-4 shadow-sm ${
                        (revenueDisplayData?.commission_remaining_fcfa ?? 0) > 0
                          ? "border-amber-300 bg-amber-50"
                          : (revenueDisplayData?.commission_due_fcfa ?? 0) > 0
                            ? "border-green-200 bg-green-50"
                            : ""
                      }`}>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Coins className="h-4 w-4 shrink-0" />
                          <span>Commission</span>
                        </div>
                        <p className={`mt-1 text-xl font-bold ${
                          (revenueDisplayData?.commission_remaining_fcfa ?? 0) > 0
                            ? "text-amber-900"
                            : "text-green-700"
                        }`}>
                          {(revenueDisplayData?.commission_remaining_fcfa ?? 0) > 0
                            ? formatFcfa(revenueDisplayData!.commission_remaining_fcfa)
                            : (revenueDisplayData?.commission_due_fcfa ?? 0) > 0
                              ? "Soldée ✓"
                              : "–"}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {(revenueDisplayData?.commission_remaining_fcfa ?? 0) > 0
                            ? `Reste à reverser sur ${formatFcfa(revenueDisplayData!.commission_due_fcfa)} dus`
                            : (revenueDisplayData?.commission_due_fcfa ?? 0) > 0
                              ? `${formatFcfa(revenueDisplayData!.commission_due_fcfa)} dus - intégralement reversés`
                              : "Aucune commission ce mois"}
                        </p>
                      </div>
                    </div>

                    {/* Historique par mois - seulement les mois avec activité */}
                    {historyWithActivity.length > 0 ? (
                      <div className="mt-4 overflow-x-auto rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Mois</TableHead>
                              <TableHead>Souscriptions</TableHead>
                              <TableHead>Encaissé école</TableHead>
                              <TableHead>Commission due</TableHead>
                              <TableHead>Commission reversée</TableHead>
                              <TableHead>Reste à reverser</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {historyWithActivity.map((row) => {
                              const isOverdue = row.month < currentYM && row.commission_remaining_fcfa > 0
                              return (
                                <TableRow key={row.month} className={isOverdue ? "bg-destructive/5" : ""}>
                                  <TableCell className="font-medium">
                                    <div className="flex items-center gap-2">
                                      {row.month}
                                      {isOverdue && (
                                        <Badge variant="destructive" className="text-xs px-1 py-0">
                                          En retard
                                        </Badge>
                                      )}
                                    </div>
                                  </TableCell>
                                  <TableCell>{row.subscriptions_active}</TableCell>
                                  <TableCell>{formatFcfa(row.total_collected_fcfa)}</TableCell>
                                  <TableCell>{formatFcfa(row.commission_due_fcfa)}</TableCell>
                                  <TableCell>{formatFcfa(row.commission_paid_fcfa)}</TableCell>
                                  <TableCell className={isOverdue ? "font-semibold text-destructive" : ""}>
                                    {formatFcfa(row.commission_remaining_fcfa)}
                                  </TableCell>
                                </TableRow>
                              )
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-muted-foreground">Aucun mois avec activité d&apos;abonnements.</p>
                    )}

                    <div className="mt-3 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => syncSmsCommissionMutation.mutate()}
                        disabled={syncSmsCommissionMutation.isPending}
                      >
                        {syncSmsCommissionMutation.isPending ? "Synchronisation..." : "Synchroniser les calculs"}
                      </Button>
                    </div>
                  </div>

                  <Separator />

                  {/* ── Section C : Reversements ── */}
                  <div>
                    <div className="mb-1">
                      <h2 className="text-base font-semibold">Reversements de commission</h2>
                      <p className="text-xs text-muted-foreground">
                        Montants reversés par l&apos;école à IvoirEdu, mois par mois.
                        Seuls les mois avec activité (collecte ou reversement non-nul) apparaissent.
                      </p>
                    </div>

                    {/* Alertes mois en retard */}
                    {overdueMonths.length > 0 && (
                      <Alert variant="destructive" className="mb-3 mt-3">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription>
                          <strong>{overdueMonths.length} mois en retard :</strong>{" "}
                          {overdueMonths.map((m) => (
                            <Button variant="link"
                              key={m.month}
                              type="button"
                              className="mx-1 underline h-auto p-0 align-baseline font-normal text-inherit hover:translate-y-0"
                              onClick={() => setReversementMonth(m.month)}
                            >
                              {m.month} ({formatFcfa(m.commission_remaining_fcfa)} restants)
                            </Button>
                          ))}
                        </AlertDescription>
                      </Alert>
                    )}

                    {/* Vue consolidée par mois avec détail opérations */}
                    <div className="mt-3 space-y-3">
                      {historyWithActivity.length === 0 && !smsFeatureStatsQuery.isLoading && (
                        <p className="text-sm text-muted-foreground">Aucune activité SMS enregistrée.</p>
                      )}
                      {historyWithActivity.map((row) => {
                        const isOverdue = row.month < currentYM && row.commission_remaining_fcfa > 0
                        const isPaid = row.commission_remaining_fcfa === 0 && row.commission_paid_fcfa > 0
                        const auditItems = reversementMonth === row.month ? (commissionPaymentsQuery.data ?? []) : null

                        return (
                          <div
                            key={row.month}
                            className={`rounded-lg border ${isOverdue ? "border-destructive/40 bg-destructive/5" : "bg-muted/20"}`}
                          >
                            {/* Ligne récapitulative du mois */}
                            <div
                              className="flex cursor-pointer flex-wrap items-center gap-4 p-3"
                              onClick={() => setReversementMonth(reversementMonth === row.month ? "" : row.month)}
                            >
                              <span className="min-w-16 font-medium">{row.month}</span>
                              <span className="text-sm text-muted-foreground">
                                Collecté : <span className="font-medium text-foreground">{formatFcfa(row.total_collected_fcfa)}</span>
                              </span>
                              <span className="text-sm text-muted-foreground">
                                Commission due : <span className="font-medium text-foreground">{formatFcfa(row.commission_due_fcfa)}</span>
                              </span>
                              <span className="text-sm text-muted-foreground">
                                Reversé : <span className="font-medium text-foreground">{formatFcfa(row.commission_paid_fcfa)}</span>
                              </span>
                              {isOverdue && (
                                <Badge variant="destructive" className="ml-auto">
                                  Retard - {formatFcfa(row.commission_remaining_fcfa)} restant
                                </Badge>
                              )}
                              {isPaid && (
                                <Badge variant="outline" className="ml-auto border-green-300 text-green-700">
                                  Soldé
                                </Badge>
                              )}
                              {!isOverdue && !isPaid && row.commission_remaining_fcfa > 0 && (
                                <Badge variant="secondary" className="ml-auto">
                                  {formatFcfa(row.commission_remaining_fcfa)} restant
                                </Badge>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gap-1"
                                onClick={(e) => { e.stopPropagation(); openReversementDialog(row.month) }}
                              >
                                <Plus className="h-3 w-3" />
                                Enregistrer
                              </Button>
                            </div>

                            {/* Détail des opérations (dépliable) */}
                            {reversementMonth === row.month && (
                              <div className="border-t px-3 pb-3 pt-2">
                                {commissionPaymentsQuery.isLoading ? (
                                  <p className="text-xs text-muted-foreground">Chargement…</p>
                                ) : (auditItems ?? []).length === 0 ? (
                                  <p className="text-xs text-muted-foreground">
                                    Aucune opération trouvée pour ce mois - utilisez le bouton
                                    &quot;Enregistrer&quot; pour en saisir une.
                                  </p>
                                ) : (
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="text-muted-foreground">
                                        <th className="pb-1 text-left font-normal">Date saisie</th>
                                        <th className="pb-1 text-left font-normal">Montant</th>
                                        <th className="pb-1 text-left font-normal">Moyen</th>
                                        <th className="pb-1 text-left font-normal">Notes</th>
                                        <th className="w-8" />
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(auditItems ?? []).map((item) => (
                                        <tr key={item.id} className="border-t">
                                          <td className="py-1">{new Date(item.created_at).toLocaleString("fr-FR")}</td>
                                          <td className="py-1 font-medium">{formatFcfa(item.amount_fcfa)}</td>
                                          <td className="py-1">{item.payment_method ?? "-"}</td>
                                          <td className="py-1">{item.notes ?? "-"}</td>
                                          <td className="py-1">
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant="ghost"
                                              className="h-6 w-6 p-0"
                                              title="Ajouter un versement complémentaire"
                                              onClick={() => openReversementDialog(item.period_month)}
                                            >
                                              <Plus className="h-3 w-3" />
                                            </Button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* Bouton global si aucune activité ou pour un mois non-listé */}
                    <div className="mt-3 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        className="gap-2"
                        onClick={() => openReversementDialog(currentYM)}
                      >
                        <Plus className="h-4 w-4" />
                        Saisir un reversement hors-liste
                      </Button>
                    </div>
                  </div>
                </>
              ) : null}
            </TabsContent>

            {/* ══════════════════════════════════════════════════
                ONGLET 5 - STATISTIQUES
            ══════════════════════════════════════════════════ */}
            <TabsContent value="stats" className="space-y-4">
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="shadow-sm"><CardHeader className="pb-2"><CardDescription>Utilisateurs actifs 7j</CardDescription><CardTitle>{school.usageStats.activeUsers7d}</CardTitle></CardHeader></Card>
                <Card className="shadow-sm"><CardHeader className="pb-2"><CardDescription>Professeurs</CardDescription><CardTitle>{school.usageStats.teachersCount}</CardTitle></CardHeader></Card>
                <Card className="shadow-sm"><CardHeader className="pb-2"><CardDescription>Élèves</CardDescription><CardTitle>{school.usageStats.studentsCount}</CardTitle></CardHeader></Card>
                <Card className="shadow-sm"><CardHeader className="pb-2"><CardDescription>Pointages 30j</CardDescription><CardTitle>{school.usageStats.attendanceRecords30d}</CardTitle></CardHeader></Card>
              </section>
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Card className="shadow-sm">
                  <CardHeader className="pb-2">
                    <CardDescription>Taux d&apos;activation 7j</CardDescription>
                    <CardTitle>{activeUsersRatePct}%</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground mt-4">
                    {school.usageStats.activeUsers7d} actifs / {school.usageStats.nbUsers} utilisateurs
                  </CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardHeader className="pb-2">
                    <CardDescription>Élèves / professeur</CardDescription>
                    <CardTitle>{studentsPerTeacher}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground mt-4">
                    Ratio calculé sur les effectifs actuels.
                  </CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardHeader className="pb-2">
                    <CardDescription>Total utilisateurs</CardDescription>
                    <CardTitle>{school.usageStats.nbUsers}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground mt-4">
                    Dernière connexion: {formatDateTime(school.usageStats.lastConnection)}
                  </CardContent>
                </Card>
              </section>
              <Card className="shadow-sm">
                <CardHeader>
                  <CardTitle>Activité 30 jours (connexions)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 mt-4">
                  {(school.connectionHistory30d ?? []).length > 0 ? (
                    school.connectionHistory30d.map((row) => {
                      const max = Math.max(...school.connectionHistory30d.map((item) => item.uniqueUsers), 1)
                      const widthPct = Math.round((row.uniqueUsers / max) * 100)
                      return (
                        <div key={row.date} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">{row.date}</span>
                            <span className="font-medium">{row.uniqueUsers}</span>
                          </div>
                          <div className="h-2 rounded bg-muted">
                            <div className={`h-2 rounded bg-primary ${toBarWidthClass(widthPct)}`} />
                          </div>
                        </div>
                      )
                    })
                  ) : (
                    <p className="text-sm text-muted-foreground">Aucune connexion enregistrée sur 30 jours.</p>
                  )}
                </CardContent>
              </Card>
              {dataQualityAlerts.length > 0 ? (
                <Alert variant="destructive">
                  <AlertDescription>{dataQualityAlerts.join(" ")}</AlertDescription>
                </Alert>
              ) : null}
            </TabsContent>
          </Tabs>
        ) : null}

        {schoolUsersQuery.isError || currentBillingQuery.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Certaines données n&apos;ont pas pu être chargées.</AlertDescription>
          </Alert>
        ) : null}
      </OfflineDisabledFieldset>

      {/* ── Dialog activation/désactivation feature SMS ── */}
      {/* ── Dialog enregistrement reversement ── */}
      <AlertDialog open={reversementOpen} onOpenChange={(open) => { if (!open) closeReversementDialog() }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enregistrer un reversement</AlertDialogTitle>
            <AlertDialogDescription>
              Commission reçue de l&apos;école pour la période <strong>{reversementPeriodMonth || "-"}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Période (YYYY-MM)</Label>
              <Input
                value={reversementPeriodMonth}
                onChange={(e) => setReversementPeriodMonth(e.target.value)}
                placeholder="2026-05"
              />
            </div>
            <div className="space-y-1">
              <Label>Montant (FCFA)</Label>
              <Input
                value={reversementAmount}
                onChange={(e) => setReversementAmount(e.target.value.replace(/\D/g, ""))}
                placeholder="Ex: 12 500"
                inputMode="numeric"
              />
            </div>
            <div className="space-y-1">
              <Label>Moyen de versement</Label>
              <Select value={reversementMethod} onValueChange={(v) => setReversementMethod(v as typeof reversementMethod)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Notes (optionnel)</Label>
              <Input value={reversementNotes} onChange={(e) => setReversementNotes(e.target.value)} />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={closeReversementDialog}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={submitReversement}
              disabled={
                recordReversementMutation.isPending ||
                !reversementPeriodMonth ||
                !reversementAmount ||
                Number(reversementAmount) <= 0
              }
            >
              {recordReversementMutation.isPending ? "Enregistrement..." : "Enregistrer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
