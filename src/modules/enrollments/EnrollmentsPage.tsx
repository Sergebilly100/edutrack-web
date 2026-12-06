import { formatInitials, formatPersonName } from "@/shared/utils/person-name"
import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { busyZoneClass } from "@/shared/components/BusyZone";
import {
  FileCheck2,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import {
  listClasses,
  listLevels,
  listSchoolYears,
} from "@/modules/academic/academic.api";
import { EmptyState } from "@/shared/components/EmptyState";
import { AcademicContextFilters } from "@/shared/components/AcademicContextFilters";
import { DependentSelect } from "@/shared/components/DependentSelect";
import { FilterBar } from "@/shared/components/FilterBar";
import { ResetFiltersButton } from "@/shared/components/ResetFiltersButton";
import { PageLayout } from "@/shared/components/PageLayout";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { usePermissions } from "@/shared/hooks/usePermissions";
import { useTourGuide } from "@/shared/hooks/useTourGuide";
import { TourGuide } from "@/shared/components/TourGuide";
import { enrollmentsTourSteps } from "@/shared/lib/tour-steps";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { getStudentById } from "@/modules/students/students.api";
import { useEndOfYearReviewStatus } from "@/modules/class-decisions/useEndOfYearReviewStatus";
import {
  createEnrollment,
  listHistoricalReEnrollmentYears,
  listEnrollments,
  listReEnrollmentCandidates,
  listRequiredDocumentTypes,
  normalizeEnrollmentsListResponse,
  type Enrollment,
  type ReEnrollmentCandidate,
} from "./enrollments.api";
import { enrollmentStatusLabel } from "./enrollments.helpers";
import { NewOverrideModal, NewScheduleModal } from "@/modules/finance/components/AgreementDialogs";
import { WaiveClosedYearDebtDialog } from "@/modules/finance/components/WaiveClosedYearDebtDialog";
import { useAuthStore } from "@/shared/store/auth.store";
import { apiErrorStatus, userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel";
import { adaptStudentWording } from "@/shared/utils/student-label";

/** « dossier_incomplete » : statut « dossier à compléter » ou pièces obligatoires manquantes (filtre côté serveur). */
type DossierStatusFilter = Enrollment["status"] | "dossier_incomplete" | "all";
const DOSSIER_STATUS_OPTIONS: ReadonlyArray<{ value: Exclude<DossierStatusFilter, "all">; label: string }> = [
  { value: "pending_cashier", label: enrollmentStatusLabel.pending_cashier },
  { value: "dossier_incomplete", label: "Dossier à compléter" },
  { value: "confirmed", label: enrollmentStatusLabel.confirmed },
  { value: "blocked_unpaid", label: enrollmentStatusLabel.blocked_unpaid },
];

const statusClassName: Record<Enrollment["status"], string> = {
  pending_cashier: "border-blue-200 bg-blue-50 text-blue-500",
  pending_dossier: "border-amber-200 bg-amber-50 text-amber-800",
  confirmed: "border-green-200 bg-green-50 text-green-800",
  blocked_unpaid: "border-red-200 bg-red-50 text-red-800",
};

const decisionLabel: Record<
  NonNullable<ReEnrollmentCandidate["finalDecision"]>,
  string
> = {
  promoted: "Admis(e)",
  repeat: "Redouble",
  expelled: "Exclu(e)",
};

const campaignStatusLabels = {
  decision_pending: "Décision en attente",
  ready: "Prêt à réinscrire",
  awaiting_cashier: "Dossier créé / en attente de caisse",
  awaiting_documents: "Dossier à compléter",
  blocked_unpaid: "Bloqué par impayé",
  re_enrolled: "Réinscrit",
  excluded: "Exclu",
  financial_unavailable: "Solde indisponible",
  all: "Tous les élèves",
} as const;
type CampaignStatus = keyof typeof campaignStatusLabels;
const campaignStatusClassName: Record<CampaignStatus, string> = {
  decision_pending: "border-amber-200 bg-amber-50 text-amber-800",
  ready: "border-blue-200 bg-blue-50 text-blue-700",
  awaiting_cashier: "border-blue-200 bg-blue-50 text-blue-700",
  awaiting_documents: "border-amber-200 bg-amber-50 text-amber-800",
  blocked_unpaid: "border-red-200 bg-red-50 text-red-800",
  re_enrolled: "border-green-200 bg-green-50 text-green-800",
  excluded: "border-slate-200 bg-slate-50 text-slate-700",
  financial_unavailable: "border-amber-200 bg-amber-50 text-amber-800",
  all: "border-border bg-background text-foreground",
};

function EnrollmentDocumentBadge({ enrollment }: { enrollment: Enrollment }) {
  const label =
    enrollment.documentStatus === "complete"
      ? "Complet"
      : enrollment.documentStatus === "incomplete"
        ? "Incomplet"
        : "";
  const className =
    enrollment.documentStatus === "complete"
      ? "border-green-200 bg-green-50 text-green-700"
      : enrollment.documentStatus === "incomplete"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "text-muted-foreground";
  return (
    <Badge variant="outline" className={className}>
      {label}
    </Badge>
  );
}

type DossierSort = "date" | "student" | "class" | "status";
const studentName = (enrollment: Enrollment) => formatPersonName({ lastName: enrollment.studentLastName, firstName: enrollment.studentFirstName });
const studentInitials = (enrollment: Enrollment) => formatInitials({ lastName: enrollment.studentLastName, firstName: enrollment.studentFirstName });
const enrollmentDateFormatter = new Intl.DateTimeFormat("fr-CI", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Africa/Abidjan",
});

function EnrollmentDate({ value }: { value: string }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? <span aria-label="Date d’inscription indisponible">—</span>
    : <time dateTime={value}>{enrollmentDateFormatter.format(date)}</time>;
}

export default function EnrollmentsPage() {
  const studentLabels = useStudentLabels()
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedTab = searchParams.get("tab") === "re-enrollment" ? "re-enrollment" : "dossiers";
  const { hasPermission } = usePermissions();
  const isDirector = useAuthStore((state) => state.user?.role) === "director";
  const tour = useTourGuide("enrollments", hasPermission("enrollments.view"));
  const canReEnroll = hasPermission("enrollments.create");
  const canEditDraft =
    hasPermission("enrollments.edit") && hasPermission("students.edit");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  // Remise ou échéancier accordé depuis la ligne d'une inscription en attente de caisse.
  const [agreementTarget, setAgreementTarget] = useState<{ kind: "override" | "schedule"; enrollment: Enrollment } | null>(null);
  const [dossierLevelId, setDossierLevelId] = useState("");
  const [dossierClassId, setDossierClassId] = useState("");
  const [dossierStatus, setDossierStatus] = useState<DossierStatusFilter>("all");
  // Par défaut : date d'inscription décroissante (les plus récents d'abord), ordre stable fourni par l'API.
  const [dossierSort, setDossierSort] = useState<DossierSort>("date");
  const [dossierSortDescending, setDossierSortDescending] = useState(true);
  const dossierSearch = searchParams.get("search") ?? "";
  const debouncedDossierSearch = useDebounce(dossierSearch.trim(), 250);
  const updateDossierSearch = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value.trim()) next.set("search", value);
    else next.delete("search");
    setSearchParams(next, { replace: true });
    setPage(1);
  };
  const [candidatePage, setCandidatePage] = useState(1);
  const [campaignStatus, setCampaignStatus] = useState<CampaignStatus>("all");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [recentYearChoice, setRecentYearChoice] = useState("");
  const [recentLevelId, setRecentLevelId] = useState("");
  const [recentClassId, setRecentClassId] = useState("");
  const [classSelections, setClassSelections] = useState<
    Record<string, string>
  >({});
  // Redoublant choisi par l’utilisateur pour chaque réinscription ; « Non » par défaut, jamais déduit.
  const [repeatingSelections, setRepeatingSelections] = useState<
    Record<string, "true" | "false">
  >({});
  const yearsQuery = useQuery({
    queryKey: ["academic", "school-years", "re-enrollment"],
    queryFn: listSchoolYears,
  });
  const historicalSourceYearsQuery = useQuery({
    queryKey: ["enrollments", "re-enrollment", "historical-source-years"],
    queryFn: listHistoricalReEnrollmentYears,
    enabled: selectedTab === "re-enrollment",
  });
  const activeYears = (yearsQuery.data ?? []).filter((year) => year.status === "active");
  const activeYearId = activeYears.length === 1 ? activeYears[0].id : "";
  const selectedYear = activeYears.length === 1 ? activeYears[0] : null;
  const reviewStatusQuery = useEndOfYearReviewStatus();
  // L'onglet Dossiers affiche toujours l'année active ; les années passées se consultent via l'historique des élèves.
  const dossierYearId = activeYearId;
  const closedOriginYears = (yearsQuery.data ?? []).filter((year) => year.status === "closed" && (!selectedYear || year.endDate < selectedYear.startDate))
    .sort((left, right) => right.endDate.localeCompare(left.endDate));
  const historicalOriginYears = (historicalSourceYearsQuery.data ?? []).map((label) => ({
    id: `historical:${label}`,
    label: `${label} (import historique)`,
    status: "closed" as const,
  }));
  // Année d'origine : uniquement une année TERMINÉE (jamais l'année active) ; par défaut la plus récente. Règle aussi vérifiée par l'API.
  const originYears = [...closedOriginYears, ...historicalOriginYears];
  const recentYearId = originYears.some((year) => year.id === recentYearChoice)
    ? recentYearChoice : closedOriginYears[0]?.id || historicalOriginYears[0]?.id || "";
  const originYear = originYears.find((year) => year.id === recentYearId);
  const isHistoricalSourceYear = recentYearId.startsWith("historical:");
  const historicalSourceYearLabel = isHistoricalSourceYear ? recentYearId.slice("historical:".length) : undefined;
  const originSchoolYear = (yearsQuery.data ?? []).find((year) => year.id === recentYearId);
  const followingYear = (yearsQuery.data ?? []).filter((year) => !isHistoricalSourceYear && originSchoolYear && year.startDate > originSchoolYear.endDate)
    .sort((left, right) => left.startDate.localeCompare(right.startDate) || Number(right.status === "active") - Number(left.status === "active"))[0];
  const targetYear = isHistoricalSourceYear
    ? selectedYear
    : selectedYear && originYear?.status === "closed" && followingYear?.id === selectedYear.id ? selectedYear : null;
  const targetLabel = (isHistoricalSourceYear ? selectedYear?.label : followingYear?.label) ?? (originYear?.label.match(/^(\d{4})-(\d{4})$/)
    ? `${Number(originYear.label.slice(0, 4)) + 1}-${Number(originYear.label.slice(5)) + 1}`
    : "suivante");
  const enrollmentsQuery = useQuery({
    queryKey: [
      "enrollments",
      "list",
      "normalized-v2",
      page,
      dossierYearId,
      dossierLevelId,
      dossierClassId,
      dossierStatus,
      debouncedDossierSearch,
    ],
    queryFn: () =>
      listEnrollments({
        page,
        limit: 20,
        schoolYearId: dossierYearId || undefined,
        levelId: dossierLevelId || undefined,
        classId: dossierClassId || undefined,
        status: dossierStatus === "all" || dossierStatus === "dossier_incomplete" ? undefined : dossierStatus,
        documents: dossierStatus === "dossier_incomplete" ? "incomplete" : undefined,
        ...(debouncedDossierSearch ? { search: debouncedDossierSearch } : {}),
      }),
    select: (data) => normalizeEnrollmentsListResponse(data, page, 20),
    enabled: yearsQuery.isSuccess && Boolean(dossierYearId),
    // Changement de page, de filtre ou de recherche : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData,
  });
  const dossierCountsQuery = useQuery({
    queryKey: ["enrollments", "year-counts", dossierYearId],
    queryFn: async () => {
      const [all, newRegistrations, reRegistrations] = await Promise.all([
        listEnrollments({ schoolYearId: dossierYearId || undefined, page: 1, limit: 1 }),
        listEnrollments({ schoolYearId: dossierYearId || undefined, type: "new_registration", page: 1, limit: 1 }),
        listEnrollments({ schoolYearId: dossierYearId || undefined, type: "re_registration", page: 1, limit: 1 }),
      ]);
      return { total: all.pagination.total, newRegistrations: newRegistrations.pagination.total, reRegistrations: reRegistrations.pagination.total };
    },
    enabled: yearsQuery.isSuccess && Boolean(dossierYearId),
  });
  const requiredDocumentsQuery = useQuery({
    queryKey: ["enrollments", "required-document-types"],
    queryFn: () => listRequiredDocumentTypes(),
  });
  const documentsConfigured = requiredDocumentsQuery.data?.some((document) => document.isActive) === true;
  const levelsQuery = useQuery({
    queryKey: ["academic", "levels", "enrollment-filters"],
    queryFn: listLevels,
  });
  const dossierClassesQuery = useQuery({
    queryKey: ["academic", "classes", "enrollment-filters", dossierYearId],
    queryFn: () => listClasses(dossierYearId),
    enabled: Boolean(dossierYearId),
  });
  const classesQuery = useQuery({
    queryKey: ["academic", "classes", "re-enrollment", targetYear?.id],
    queryFn: () => listClasses(targetYear!.id),
    enabled: Boolean(targetYear),
  });
  const recentClassesQuery = useQuery({
    queryKey: ["academic", "classes", "re-enrollment-filters", recentYearId],
    queryFn: () => listClasses(recentYearId),
    enabled: Boolean(recentYearId) && !isHistoricalSourceYear,
  });
  const campaignTargetYearId = isHistoricalSourceYear ? activeYearId : followingYear?.id;
  const candidatesQuery = useQuery({
    queryKey: [
      "enrollments",
      "re-enrollment",
      "candidates",
      campaignTargetYearId,
      campaignStatus,
      recentYearId,
      recentLevelId,
      recentClassId,
      candidateSearch,
      candidatePage,
    ],
    queryFn: () =>
      listReEnrollmentCandidates({
        schoolYearId: campaignTargetYearId,
        campaignStatus,
        sourceSchoolYearId: isHistoricalSourceYear ? undefined : recentYearId || undefined,
        sourceSchoolYearLabel: historicalSourceYearLabel,
        levelId: isHistoricalSourceYear ? undefined : recentLevelId || undefined,
        classId: isHistoricalSourceYear ? undefined : recentClassId || undefined,
        search: candidateSearch || undefined,
        page: candidatePage,
        limit: 20,
      }),
    enabled: selectedTab === "re-enrollment" && Boolean(recentYearId),
    placeholderData: keepPreviousData,
  });
  // Vrai tant que les candidats affichés sont ceux des anciens filtres : aucune réinscription ne les vise.
  const isCandidatesSwitching = candidatesQuery.isPlaceholderData;
  const isDossiersSwitching = enrollmentsQuery.isPlaceholderData;
  const candidates = candidatesQuery.data?.candidates ?? [];
  const campaignTargetLabel = candidatesQuery.data?.targetSchoolYear?.label ?? targetLabel;
  const campaignCounts = candidatesQuery.data?.counts;
  const expectedCount = campaignCounts ? campaignCounts.all - campaignCounts.excluded : 0;
  const campaignPercentage = expectedCount ? Math.round((campaignCounts?.reEnrolled ?? 0) / expectedCount * 100) : 0;
  const campaignCounters: Array<{ status: CampaignStatus; count: number }> = [
    { status: "all", count: campaignCounts?.all ?? 0 },
    { status: "decision_pending", count: campaignCounts?.decisionPending ?? 0 },
    { status: "ready", count: campaignCounts?.ready ?? 0 },
    { status: "awaiting_cashier", count: campaignCounts?.awaitingCashier ?? 0 },
    { status: "awaiting_documents", count: campaignCounts?.awaitingDocuments ?? 0 },
    { status: "blocked_unpaid", count: campaignCounts?.blockedUnpaid ?? 0 },
    { status: "re_enrolled", count: campaignCounts?.reEnrolled ?? 0 },
    { status: "excluded", count: campaignCounts?.excluded ?? 0 },
    { status: "financial_unavailable", count: campaignCounts?.financialUnavailable ?? 0 },
  ];
  // Seuls les états qui concernent au moins un élève sont proposés : un filtre à 0 n’aide pas à décider.
  const visibleCampaignCounters = campaignCounters.filter(({ status, count }) =>
    status === "all" || count > 0 || status === campaignStatus,
  );
  const candidatesForbidden = apiErrorStatus(candidatesQuery.error) === 403;
  const dossierFilterClasses = (dossierClassesQuery.data?.classes ?? []).filter(
    (item) => !dossierLevelId || item.level.id === dossierLevelId,
  );
  const recentFilterClasses = (recentClassesQuery.data?.classes ?? []).filter(
    (item) => !recentLevelId || item.level.id === recentLevelId,
  );
  const reEnrollmentMutation = useMutation({
    mutationFn: ({
      studentId,
      classId,
      sourceSchoolYearLabel,
      isRepeating,
    }: {
      studentId: string;
      classId: string;
      sourceSchoolYearLabel?: string;
      isRepeating: boolean;
    }) =>
      createEnrollment({
        studentId,
        classId,
        schoolYearId: activeYearId,
        type: "re_registration",
        isRepeating,
        ...(sourceSchoolYearLabel ? { sourceSchoolYearLabel } : {}),
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["enrollments"] });
      toast({
        title:
          result.enrollment.status === "blocked_unpaid"
            ? "Réinscription bloquée"
            : "Réinscription créée",
        description:
          result.enrollment.status === "blocked_unpaid"
            ? "Le parent doit régulariser les impayés avant de poursuivre."
            : "Le dossier peut maintenant être transmis à la caisse.",
      });
    },
    onError: (error) =>
      toast({
        title: "Réinscription impossible",
        description:
          userMessageOf(error, "Vérifiez la décision finale et la classe choisie, puis réessayez."),
        variant: "destructive",
      }),
  });
  const enrollmentRows = Array.isArray(enrollmentsQuery.data?.enrollments)
    ? enrollmentsQuery.data.enrollments
    : [];
  const matriculeQueries = useQueries({
    queries: enrollmentRows.map((enrollment) => ({
      queryKey: ["students", "enrollment-matricule", enrollment.studentId],
      queryFn: () => getStudentById(enrollment.studentId),
      enabled: selectedTab === "dossiers" && hasPermission("students.view"),
      staleTime: 5 * 60_000,
    })),
  });
  const matriculesByStudentId = new Map(enrollmentRows.map((enrollment, index) => [enrollment.studentId, matriculeQueries[index]?.data?.matricule]));
  const namedEnrollments = useMemo(
    () => enrollmentRows.map((enrollment) => {
      const yearStatus = yearsQuery.data?.find((year) => year.id === enrollment.schoolYearId)?.status;
      return { enrollment, isActiveYear: yearStatus === "active", yearStatus };
    }),
    [enrollmentRows, yearsQuery.data],
  );
  const sortedEnrollments = useMemo(() => dossierSort === "date"
    // L'API renvoie déjà date d'inscription décroissante puis création puis identifiant : on garde cet ordre tel quel.
    ? (dossierSortDescending ? [...namedEnrollments] : [...namedEnrollments].reverse())
    : [...namedEnrollments].sort((left, right) => {
    const a = left.enrollment;
    const b = right.enrollment;
    const value = dossierSort === "student"
      ? studentName(a).localeCompare(studentName(b), "fr")
      : dossierSort === "class"
        ? a.className.localeCompare(b.className, "fr")
        : enrollmentStatusLabel[a.status].localeCompare(enrollmentStatusLabel[b.status], "fr");
    return (dossierSortDescending ? -1 : 1) * (value || a.id.localeCompare(b.id));
  }), [namedEnrollments, dossierSort, dossierSortDescending]);
  const toggleDossierSort = (sort: DossierSort) => {
    setDossierSortDescending((current) => dossierSort === sort ? !current : sort === "date");
    setDossierSort(sort);
  };
  const dossierHref = (enrollment: Enrollment, isActiveYear: boolean) => {
    const returnTo = encodeURIComponent(`/enrollments${searchParams.toString() ? `?${searchParams.toString()}` : ""}`);
    if (isActiveYear) {
      return enrollment.status === "confirmed" && hasPermission("students.view")
        ? `/students/${enrollment.studentId}?returnTo=${returnTo}`
        : `/enrollments/students/${enrollment.studentId}/documents`;
    }
    return hasPermission("students.view")
      ? `/students/${enrollment.studentId}/history?year=${enrollment.schoolYearId}&returnTo=${returnTo}`
      : null;
  };
  const dossierActions = (enrollment: Enrollment, isActiveYear: boolean) => {
    const canEdit = isActiveYear && canEditDraft && enrollment.status !== "confirmed";
    const canPay = isActiveYear && hasPermission("enrollments.confirm_payment") && enrollment.status !== "confirmed" && enrollment.status !== "blocked_unpaid";
    const canViewHistory = hasPermission("students.view");
    const awaitingCashier = isActiveYear && (enrollment.status === "pending_cashier" || enrollment.status === "pending_dossier");
    const canGrantDiscount = awaitingCashier && hasPermission("tuition.grant_discount");
    const canNegotiateSchedule = awaitingCashier && hasPermission("tuition.manage_student_schedule");
    return <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="min-h-12 min-w-12" aria-label={`Actions pour ${studentName(enrollment)}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}><MoreHorizontal className="h-5 w-5" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        {isActiveYear ? <DropdownMenuItem asChild><Link to={`/enrollments/students/${enrollment.studentId}/documents`}>Documents du dossier</Link></DropdownMenuItem> : null}
        {canEdit ? <DropdownMenuItem asChild><Link to={`/enrollments/${enrollment.id}/edit`}>Modifier</Link></DropdownMenuItem> : null}
        {canPay ? <DropdownMenuItem asChild><Link to={`/enrollments/${enrollment.id}/payment`} state={{ returnTo: `/enrollments${searchParams.toString() ? `?${searchParams.toString()}` : ""}` }}>Caisse</Link></DropdownMenuItem> : null}
        {canGrantDiscount ? <DropdownMenuItem className="min-h-12" onSelect={() => setAgreementTarget({ kind: "override", enrollment })}>Accorder une remise</DropdownMenuItem> : null}
        {canNegotiateSchedule ? <DropdownMenuItem className="min-h-12" onSelect={() => setAgreementTarget({ kind: "schedule", enrollment })}>Négocier un échéancier</DropdownMenuItem> : null}
        {canViewHistory ? <DropdownMenuItem asChild><Link to={`/students/${enrollment.studentId}/history?year=${enrollment.schoolYearId}`}>Historique scolaire</Link></DropdownMenuItem> : null}
        {!isActiveYear && !canViewHistory ? <DropdownMenuItem disabled>Aucune action disponible</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>;
  };
  const updateRecentYear = (yearId: string) => {
    setRecentYearChoice(yearId);
    setRecentLevelId("");
    setRecentClassId("");
    setCandidateSearch("");
    setCandidatePage(1);
  };
  if (!hasPermission("enrollments.view")) {
    return <PageLayout title="Inscriptions"><Alert variant="destructive"><AlertDescription>Vous n’avez pas accès aux inscriptions et aux candidats à la réinscription.</AlertDescription></Alert></PageLayout>;
  }
  return (
    <>
    <TourGuide steps={enrollmentsTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
    <PageLayout
      title="Inscriptions"
      subtitle={selectedTab === "re-enrollment" ? `Suivez les ${studentLabels.pluralLower} à traiter et ceux déjà réinscrits.` : selectedYear ? `Dossiers de l’année scolaire ${selectedYear.label}.` : "Consultez les inscriptions de l’année en cours."}
      actions={
        hasPermission("enrollments.create") ? (
          <Button asChild data-tour="enrollments-new-btn">
            <Link to="/enrollments/new">
              <Plus className="mr-2 h-4 w-4" />
              Nouvelle inscription
            </Link>
          </Button>
        ) : undefined
      }
    >
      <Tabs value={selectedTab} onValueChange={(value) => {
        const next = new URLSearchParams(searchParams);
        if (value === "re-enrollment") next.set("tab", "re-enrollment");
        else next.delete("tab");
        setSearchParams(next, { replace: true });
      }} className="space-y-5">
        <TabsList className="grid h-auto w-full grid-cols-2 rounded-lg sm:w-[420px]" data-tour="enrollments-tabs">
          <TabsTrigger value="dossiers" className="min-h-12">Dossiers</TabsTrigger>
          <TabsTrigger value="re-enrollment" className="min-h-12">Réinscriptions</TabsTrigger>
        </TabsList>
        <TabsContent value="dossiers" className="space-y-4">
          {yearsQuery.isSuccess && activeYears.length === 0 ? <Alert><AlertDescription>
            Aucune année scolaire active : les dossiers d’inscription de l’année en cours s’afficheront dès qu’IvoirEdu aura ouvert l’année. Les dossiers des années passées se consultent depuis l’historique des {studentLabels.pluralLower}.
          </AlertDescription></Alert> : null}
          {yearsQuery.isSuccess && activeYears.length > 1 ? <Alert variant="destructive"><AlertDescription>
            Plusieurs années scolaires sont actives : corrigez ce conflit pour afficher les dossiers d’inscription.
          </AlertDescription></Alert> : null}
          {dossierCountsQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-3" role="status" aria-label="Chargement de la synthèse">
            {[0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-lg bg-muted" />)}
          </div> : null}
          {dossierCountsQuery.isError ? <QueryErrorState message="Impossible de charger la synthèse des inscriptions." onRetry={() => void dossierCountsQuery.refetch()} isRetrying={dossierCountsQuery.isFetching} /> : null}
          {dossierCountsQuery.data ? <div className="grid gap-3 sm:grid-cols-3" aria-label="Synthèse des inscriptions" data-tour="enrollments-summary">
            {[
              { label: "Total inscrits", count: dossierCountsQuery.data.total },
              { label: "Nouvelles inscriptions", count: dossierCountsQuery.data.newRegistrations },
              { label: "Réinscriptions", count: dossierCountsQuery.data.reRegistrations },
            ].map(({ label, count }) => <Card key={label} className="p-4">
              <p className="text-3xl font-semibold">{count}</p><p className="text-sm text-muted-foreground">{label}</p>
            </Card>)}
          </div> : null}
          {requiredDocumentsQuery.isError ? <QueryErrorState message="Impossible de vérifier la configuration des documents requis." onRetry={() => void requiredDocumentsQuery.refetch()} isRetrying={requiredDocumentsQuery.isFetching} /> : null}
          {requiredDocumentsQuery.isSuccess && !documentsConfigured ? <Alert className="border-amber-200 bg-amber-50 text-amber-800">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>Les documents requis ne sont pas configurés.</span>
              <Button asChild variant="outline" className="min-h-10 text-foreground"><Link to="/settings?tab=scolarite">Configurer</Link></Button>
            </AlertDescription>
          </Alert> : null}
          <div className="space-y-4 rounded-lg border bg-card p-4" data-tour="enrollments-filters">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {selectedYear
                ? <p className="text-sm font-medium" aria-label={`Année scolaire affichée : ${selectedYear.label}`}>Année scolaire : {selectedYear.label}</p>
                : <p className="text-sm text-muted-foreground">Aucune année scolaire active</p>}
              {hasPermission("students.view")
                ? <Button asChild variant="link" className="min-h-10 px-0"><Link to="/students/history">Dossiers des années passées</Link></Button>
                : null}
            </div>
            <FilterBar className="lg:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="enrollment-dossier-search">{studentLabels.singular}, nom ou matricule</Label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="enrollment-dossier-search" type="search" maxLength={100} className="min-h-10 pl-10" placeholder="Ex. Koné Aya ou MAT-42" value={dossierSearch} onChange={(event) => updateDossierSearch(event.target.value)} />
              </div>
            </div>
            <DependentSelect id="dossier-level-filter" label="Niveau" value={dossierLevelId}
              options={(levelsQuery.data ?? []).map((level) => ({ id: level.id, label: level.name }))}
              dependsOn={{ field: "year", value: dossierYearId }} allLabel="Tous les niveaux"
              onValueChange={(value) => { setDossierLevelId(value); setDossierClassId(""); updateDossierSearch(""); setPage(1) }} />
            <DependentSelect id="dossier-class-filter" label="Classe" value={dossierClassId}
              options={dossierFilterClasses.map((item) => ({ id: item.id, label: item.name }))}
              dependsOn={{ field: "year", value: dossierYearId }}
              allLabel="Toutes les classes" loading={dossierClassesQuery.isFetching}
              onValueChange={(value) => { setDossierClassId(value); updateDossierSearch(""); setPage(1) }} />
            <div className="space-y-2">
              <Label htmlFor="dossier-status-filter">Statut</Label>
              <Select value={dossierStatus} onValueChange={(value) => { setDossierStatus(value as DossierStatusFilter); setPage(1) }}>
                <SelectTrigger id="dossier-status-filter" className="min-h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  {DOSSIER_STATUS_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            </FilterBar>
            <ResetFiltersButton active={Boolean(dossierLevelId || dossierClassId || dossierStatus !== "all" || dossierSearch)}
              onReset={() => { setDossierLevelId(""); setDossierClassId(""); setDossierStatus("all"); updateDossierSearch(""); setPage(1) }} />
          </div>
          {enrollmentsQuery.isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-24 animate-pulse rounded-lg bg-muted"
                />
              ))}
            </div>
          ) : null}
          {enrollmentsQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>
                Impossible de charger les dossiers d’inscription.
              </AlertDescription>
            </Alert>
          ) : null}
          {!enrollmentsQuery.isLoading &&
          !enrollmentsQuery.isError &&
          namedEnrollments.length === 0 ? (
            <EmptyState
              title="Aucun dossier d’inscription"
              description={dossierSearch || dossierLevelId || dossierClassId || dossierStatus !== "all" ? "Aucune inscription ne correspond à la recherche ou aux filtres. Essayez un autre nom, matricule ou statut." : "Créez une nouvelle inscription ou ouvrez Réinscriptions."}
              icon={FileCheck2}
            />
          ) : null}
          {sortedEnrollments.length > 0 ? (
            <div className={`space-y-3 md:hidden ${busyZoneClass(isDossiersSwitching)}`} aria-busy={isDossiersSwitching}>
              {sortedEnrollments.map(({ enrollment, isActiveYear }) => {
                const href = dossierHref(enrollment, isActiveYear);
                // Audit F-T12-15 : plus de carte « lien » contenant le bouton d'actions (élément interactif
                // imbriqué). Le nom est un vrai lien étiré sur toute la carte ; les actions passent au-dessus.
                return <article key={enrollment.id}
                  className="relative space-y-3 rounded-lg border bg-card p-4 focus-within:ring-2 focus-within:ring-ring">
                  <div className="flex items-center gap-3">
                    <Avatar><AvatarFallback className="bg-blue-50 text-blue-700">{studentInitials(enrollment)}</AvatarFallback></Avatar>
                    <div className="min-w-0"><p className="font-medium">{href ? (
                      <Link to={href} aria-label={`Ouvrir le dossier de ${studentName(enrollment)}`}
                        className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none">{studentName(enrollment)}</Link>
                    ) : studentName(enrollment)}</p>
                      {matriculesByStudentId.get(enrollment.studentId) !== undefined ? <p className="text-xs text-muted-foreground">{matriculesByStudentId.get(enrollment.studentId) ?? "Sans matricule"}</p> : null}
                      <p className="text-sm text-muted-foreground">{enrollment.className}</p>
                      <p className="text-xs text-muted-foreground">Inscrit le <EnrollmentDate value={enrollment.enrolledAt} /></p></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{enrollment.type === "re_registration" ? "Réinscription" : "Nouvelle"}</Badge>
                    {enrollment.isRepeating ? <Badge variant="outline">Redoublant</Badge> : null}
                    <Badge className={`border ${statusClassName[enrollment.status]}`}>{enrollmentStatusLabel[enrollment.status]}</Badge>
                    {documentsConfigured && enrollment.documentStatus !== "not_configured" ? <EnrollmentDocumentBadge enrollment={enrollment} /> : null}
                    <div className="relative z-10 ml-auto">{dossierActions(enrollment, isActiveYear)}</div>
                  </div>
                </article>;
              })}
            </div>
          ) : null}
          {sortedEnrollments.length > 0 ? (
            <div className={`hidden overflow-x-auto rounded-lg border bg-card md:block ${busyZoneClass(isDossiersSwitching)}`} aria-busy={isDossiersSwitching}>
              <Table className="min-w-[60rem]">
                <TableHeader><TableRow>
                  <TableHead aria-sort={dossierSort === "student" ? dossierSortDescending ? "descending" : "ascending" : "none"}>
                    <Button variant="ghost" onClick={() => toggleDossierSort("student")} className="min-h-12 px-0">{studentLabels.singular}</Button>
                  </TableHead>
                  <TableHead aria-sort={dossierSort === "class" ? dossierSortDescending ? "descending" : "ascending" : "none"}>
                    <Button variant="ghost" onClick={() => toggleDossierSort("class")} className="min-h-12 px-0">Classe visée</Button>
                  </TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead aria-sort={dossierSort === "date" ? dossierSortDescending ? "descending" : "ascending" : "none"}>
                    <Button variant="ghost" onClick={() => toggleDossierSort("date")} className="min-h-12 px-0">Date d’inscription</Button>
                  </TableHead>
                  <TableHead aria-sort={dossierSort === "status" ? dossierSortDescending ? "descending" : "ascending" : "none"}>
                    <Button variant="ghost" onClick={() => toggleDossierSort("status")} className="min-h-12 px-0">Statut</Button>
                  </TableHead>
                  {documentsConfigured ? <TableHead>Dossier</TableHead> : null}
                  <TableHead><span className="sr-only">Actions</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {sortedEnrollments.map(({ enrollment, isActiveYear }) => {
                    const href = dossierHref(enrollment, isActiveYear);
                    return <TableRow key={enrollment.id} tabIndex={href ? 0 : undefined}
                      aria-label={href ? `Ouvrir le dossier de ${studentName(enrollment)}` : undefined}
                      onClick={() => { if (href) navigate(href) }}
                      onKeyDown={(event) => { if (href && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); navigate(href) } }}
                      className={href ? "cursor-pointer hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : undefined}>
                      <TableCell><div className="flex items-center gap-3">
                        <Avatar><AvatarFallback className="bg-blue-50 text-blue-700">{studentInitials(enrollment)}</AvatarFallback></Avatar>
                        <div><span className="block font-medium">{studentName(enrollment)}</span>
                          {matriculesByStudentId.get(enrollment.studentId) !== undefined ? <span className="block text-xs text-muted-foreground">{matriculesByStudentId.get(enrollment.studentId) ?? "Sans matricule"}</span> : null}
                        </div>
                      </div></TableCell>
                      <TableCell><span className="block">{enrollment.className}</span>
                      </TableCell>
                      <TableCell><Badge variant="outline">{enrollment.type === "re_registration" ? "Réinscription" : "Nouvelle"}</Badge></TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums"><EnrollmentDate value={enrollment.enrolledAt} /></TableCell>
                      <TableCell><Badge className={`border ${statusClassName[enrollment.status]}`}>{enrollmentStatusLabel[enrollment.status]}</Badge></TableCell>
                      {documentsConfigured ? <TableCell>{enrollment.documentStatus !== "not_configured" ? <EnrollmentDocumentBadge enrollment={enrollment} /> : null}</TableCell> : null}
                      <TableCell>{dossierActions(enrollment, isActiveYear)}</TableCell>
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </div>
          ) : null}
          {enrollmentsQuery.data &&
          !enrollmentsQuery.isLoading && !enrollmentsQuery.isError ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {enrollmentsQuery.data.pagination.page} sur{" "}
                {enrollmentsQuery.data.pagination.totalPages},{" "}
                {enrollmentsQuery.data.pagination.total} dossiers · tri sur la page affichée
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={page === 1 || enrollmentsQuery.isFetching}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Précédent
                </Button>
                <Button
                  variant="outline"
                  disabled={
                    page >= enrollmentsQuery.data.pagination.totalPages ||
                    enrollmentsQuery.isFetching
                  }
                  onClick={() => setPage((current) => current + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>
        <TabsContent value="re-enrollment" className="space-y-5">
          {yearsQuery.isLoading ? <p role="status" className="text-sm text-muted-foreground">Chargement de la campagne…</p> : null}
          {yearsQuery.isError ? <QueryErrorState message="Impossible de charger les années scolaires." onRetry={() => void yearsQuery.refetch()} isRetrying={yearsQuery.isFetching} /> : null}
          {historicalSourceYearsQuery.isError ? <QueryErrorState message="Impossible de charger les années des imports historiques." onRetry={() => void historicalSourceYearsQuery.refetch()} isRetrying={historicalSourceYearsQuery.isFetching} /> : null}
          {levelsQuery.isError ? <QueryErrorState message="Impossible de charger les niveaux scolaires." onRetry={() => void levelsQuery.refetch()} isRetrying={levelsQuery.isFetching} /> : null}
          {classesQuery.isError ? <QueryErrorState message="Impossible de charger les classes de l’année de campagne." onRetry={() => void classesQuery.refetch()} isRetrying={classesQuery.isFetching} /> : null}
          {recentClassesQuery.isError ? <QueryErrorState message="Impossible de charger les classes récentes." onRetry={() => void recentClassesQuery.refetch()} isRetrying={recentClassesQuery.isFetching} /> : null}
          {yearsQuery.isSuccess && activeYears.length === 0 ? <Alert><AlertDescription>Aucune année scolaire active. La campagne s’ouvrira quand l’année suivante sera créée par IvoirEdu.</AlertDescription></Alert> : null}
          {yearsQuery.isSuccess && activeYears.length > 1 ? <Alert variant="destructive"><AlertDescription>Plusieurs années scolaires sont actives. Corrigez ce conflit avant de lancer la campagne.</AlertDescription></Alert> : null}
          {yearsQuery.isSuccess && !yearsQuery.isFetching && !historicalSourceYearsQuery.isLoading && originYears.length === 0 ? (
            <div className="space-y-3">
              <EmptyState
                icon={FileCheck2}
                title="Aucune année terminée"
                description={`La réinscription n’est possible qu’une fois une année scolaire terminée (clôturée). Tant que l’année en cours n’est pas terminée, aucun ${studentLabels.singularLower} ne peut être réinscrit.`}
              />
              {reviewStatusQuery.data?.visible && hasPermission("class_decisions.view") ? (
                <p className="text-center text-sm text-muted-foreground">
                  Pour préparer la fin d’année (décisions de passage), ouvrez <Link className="font-medium text-primary underline" to="/end-of-year">Fin d’année</Link>.
                </p>
              ) : null}
            </div>
          ) : null}
          {originYear ? <>
          <div className="space-y-4">
            <div className="space-y-4 rounded-lg border bg-card p-4" data-tour="enrollments-campaign">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">Campagne de réinscription → année scolaire {campaignTargetLabel}</h2>
                  <p className="text-xs text-muted-foreground">Depuis l’année {originYear.label} · chiffres selon les filtres sélectionnés</p>
                </div>
                {campaignCounts ? <p className="text-sm font-semibold tabular-nums">{campaignCounts.reEnrolled} {campaignCounts.reEnrolled === 1 ? "réinscrit" : "réinscrits"} sur {expectedCount} {expectedCount === 1 ? `${studentLabels.singularLower} attendu` : `${studentLabels.pluralLower} attendus`}</p> : null}
              </div>
              {campaignCounts ? <Progress value={campaignPercentage} aria-valuenow={campaignPercentage}
                aria-label="Progression de la campagne de réinscription" /> : null}
              {isHistoricalSourceYear ? <Alert><AlertDescription>
                Les {studentLabels.pluralLower} importés pour {historicalSourceYearLabel} n’ont pas d’impayé antérieur enregistré. Choisissez manuellement leur classe d’accueil. Leur inscription reste soumise au paiement de l’année active.
              </AlertDescription></Alert> : null}
              <div className="flex flex-wrap items-center gap-2 border-t pt-4" role="group" aria-label={`Filtrer les ${studentLabels.pluralLower} de la campagne ${campaignTargetLabel} par état`}>
                {visibleCampaignCounters.map(({ status, count }) => (
                  <Button key={status} type="button" variant="outline" aria-pressed={campaignStatus === status}
                    className={`min-h-8 py-1 max-w-full rounded-2xl whitespace-normal border text-left ${campaignStatusClassName[status]} ${campaignStatus === status ? "ring-1 ring-ring " : ""}`}
                    onClick={() => { setCampaignStatus(status); setCandidatePage(1) }}>
                    {adaptStudentWording(campaignStatusLabels[status], studentLabels)} : {candidatesQuery.isLoading ? "…" : count}
                  </Button>
                ))}
              </div>
            </div>
            {!targetYear ? <Alert><AlertDescription>{candidatesQuery.data?.targetSchoolYear?.status === "closed"
              ? `L’année ${campaignTargetLabel} est clôturée. Cette campagne est consultable en lecture seule.`
              : `La campagne s’ouvrira quand l’année ${campaignTargetLabel} sera ${candidatesQuery.data?.targetSchoolYear?.status === "draft" ? "ouverte" : "créée et ouverte"} par IvoirEdu. Les candidats restent consultables en lecture seule.`}</AlertDescription></Alert> : null}
          </div>
          <div className="space-y-3 rounded-lg border bg-card p-4">
            <FilterBar className="lg:grid-cols-4">
            <AcademicContextFilters compact yearIdPrefix="re-enrollment" years={originYears} yearId={recentYearId}
              showPeriod={false} allowAllYears={false} yearLabel="Année d’origine"
             onYearChange={updateRecentYear} yearDisabled={yearsQuery.isLoading || historicalSourceYearsQuery.isLoading || !originYears.length} />
            {isHistoricalSourceYear ? "" : <>
            <DependentSelect id="recent-level-filter" label="Niveau récent" value={recentLevelId}
              options={(levelsQuery.data ?? []).map((level) => ({ id: level.id, label: level.name }))}
              dependsOn={{ field: "year", value: recentYearId }} allLabel="Tous les niveaux"
              onValueChange={(value) => { setRecentLevelId(value); setRecentClassId(""); setCandidateSearch(""); setCandidatePage(1) }} />
            <DependentSelect id="recent-class-filter" label="Classe récente" value={recentClassId}
              options={recentFilterClasses.map((item) => ({ id: item.id, label: item.name }))}
              dependsOn={{ field: "year", value: recentYearId }}
              allLabel="Toutes les classes" loading={recentClassesQuery.isFetching && Boolean(recentYearId)}
              onValueChange={(value) => { setRecentClassId(value); setCandidateSearch(""); setCandidatePage(1) }} />
            </>}
            <div className="space-y-2">
              <Label htmlFor="candidate-search">{studentLabels.singular}, nom ou matricule</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="candidate-search" aria-label={`Filtrer les ${studentLabels.pluralLower}`} className="min-h-10 pl-9" value={candidateSearch}
                  onChange={(event) => { setCandidateSearch(event.target.value); setCandidatePage(1) }} placeholder="Filtrer par nom ou matricule" />
              </div>
            </div>
            </FilterBar>
            <ResetFiltersButton active={Boolean(recentYearChoice || recentLevelId || recentClassId || candidateSearch || campaignStatus !== "all")}
              onReset={() => { setRecentYearChoice(""); setRecentLevelId(""); setRecentClassId(""); setCandidateSearch(""); setCampaignStatus("all"); setCandidatePage(1) }} />
          </div>
          {candidatesForbidden ? <Alert variant="destructive"><AlertDescription>Vous n’avez pas accès aux candidats à la réinscription.</AlertDescription></Alert> : null}
          {candidatesQuery.isError && !candidatesForbidden ? (
            <QueryErrorState
              message={`Impossible de charger les ${studentLabels.pluralLower}.`}
              onRetry={() => void candidatesQuery.refetch()}
              isRetrying={candidatesQuery.isFetching}
            />
          ) : null}
          {candidatesQuery.isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-24 animate-pulse rounded-lg bg-muted"
                />
              ))}
            </div>
          ) : null}
          {!candidatesQuery.isLoading &&
          !candidatesQuery.isError &&
          candidates.length === 0 ? (
            <EmptyState
              title={`Aucun ${studentLabels.singularLower} pour cet état`}
              description="Modifiez l’état, la recherche ou les filtres. Les années clôturées sont consultables dans Dossiers."
            />
          ) : null}
          {candidates.length > 0 ? (
            <div role="region" aria-label="Tableau des candidats à la réinscription" tabIndex={0} data-tour="enrollments-candidates"
              className={`overflow-x-auto rounded-lg border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${busyZoneClass(isCandidatesSwitching)}`} aria-busy={isCandidatesSwitching}>
              <Table className="min-w-[76rem]">
                <TableHeader><TableRow>
                  <TableHead>{studentLabels.singular}</TableHead>
                  <TableHead>Classe d’origine</TableHead>
                  <TableHead>Décision de fin d’année</TableHead>
                  <TableHead>Classe d’accueil</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {candidates.map((candidate) => {
                    const existing = candidate.enrollment;
                    const eligibleClasses = (classesQuery.data?.classes ?? []).filter((item) => candidate.isHistoricalSource || item.level.id === candidate.nextLevelId);
                    const canOpenDossier = hasPermission("students.view");
                    const dossierHref = candidate.isHistoricalSource
                      ? `/students/${candidate.studentId}?returnTo=${encodeURIComponent("/enrollments?tab=re-enrollment")}`
                      : `/students/${candidate.studentId}/history?year=${candidate.currentSchoolYearId}&returnTo=${encodeURIComponent("/enrollments?tab=re-enrollment")}`;
                    const name = formatPersonName({ lastName: candidate.studentLastName, firstName: candidate.studentFirstName });
                    const isCreating = reEnrollmentMutation.isPending && reEnrollmentMutation.variables?.studentId === candidate.studentId;
                    const canChooseClass = Boolean(canReEnroll && targetYear && candidate.status === "ready"
                      && (candidate.isHistoricalSource || (candidate.finalDecision && candidate.finalDecision !== "expelled")));
                    return <TableRow key={candidate.studentId} tabIndex={canOpenDossier ? 0 : undefined}
                      aria-label={canOpenDossier ? `Ouvrir le dossier de ${name}` : undefined}
                      onClick={() => { if (canOpenDossier) navigate(dossierHref) }}
                      onKeyDown={(event) => { if (canOpenDossier && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); navigate(dossierHref) } }}
                      className={canOpenDossier ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : undefined}>
                      <TableCell><div className="flex items-center gap-3">
                        <Avatar><AvatarFallback className="bg-blue-50 text-blue-700">{formatInitials({ lastName: candidate.studentLastName, firstName: candidate.studentFirstName })}</AvatarFallback></Avatar>
                        <div><span className="block font-medium">{name}</span>
                          <span className="block text-xs text-muted-foreground">{candidate.studentMatricule ?? "Sans matricule"}</span>
                        </div>
                      </div></TableCell>
                      <TableCell>{candidate.currentClassName}<span className="block text-xs text-muted-foreground">{candidate.currentSchoolYearLabel}</span></TableCell>
                      <TableCell>{candidate.finalDecision ? decisionLabel[candidate.finalDecision] : candidate.isHistoricalSource
                        ? <span className="text-muted-foreground" title={`${studentLabels.singular} repris d’un import : aucune décision de fin d’année n’existe dans IvoirEdu`}>Sans objet (import)</span>
                        : candidate.status === "re_enrolled"
                        ? <span className="text-muted-foreground" title="Aucune décision enregistrée pour l’année d’origine">Non renseignée</span>
                        : "Non disponible"}</TableCell>
                      <TableCell onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                        {existing ? existing.className : canChooseClass ? <div className="min-w-44 space-y-1">
                          <Label className="sr-only" htmlFor={`target-class-${candidate.studentId}`}>Classe d’accueil de {name}</Label>
                          <Select value={classSelections[candidate.studentId] ?? ""}
                            onValueChange={(value) => setClassSelections((current) => ({ ...current, [candidate.studentId]: value }))}>
                            <SelectTrigger id={`target-class-${candidate.studentId}`} className="min-h-10">
                              <SelectValue placeholder={classesQuery.isLoading ? "Chargement…" : eligibleClasses.length ? "Choisir la classe" : "Aucune classe disponible"} />
                            </SelectTrigger>
                            <SelectContent>{eligibleClasses.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
                          </Select>
                          <span className="text-xs text-muted-foreground">{candidate.isHistoricalSource ? "Import historique : toutes les classes sont proposées" : candidate.nextLevelName ?? "Niveau à définir"}</span>
                          <Label className="sr-only" htmlFor={`repeating-${candidate.studentId}`}>Redoublant : {name}</Label>
                          <Select value={repeatingSelections[candidate.studentId] ?? "false"}
                            onValueChange={(value) => setRepeatingSelections((current) => ({ ...current, [candidate.studentId]: value as "true" | "false" }))}>
                            <SelectTrigger id={`repeating-${candidate.studentId}`} className="min-h-10" aria-label={`Redoublant : ${name}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="false">Redoublant : Non</SelectItem>
                              <SelectItem value="true">Redoublant : Oui</SelectItem>
                            </SelectContent>
                          </Select>
                          {candidate.finalDecision === "repeat" ? <span className="text-xs text-muted-foreground">Décision de fin d’année : redoublement. À confirmer ci-dessus.</span> : null}
                        </div> : candidate.isHistoricalSource ? (targetYear ? "Classe à choisir à la réinscription" : "Classe à choisir après ouverture") : !candidate.finalDecision ? "À déterminer" : candidate.finalDecision === "expelled" ? "Sans classe d’accueil" : <span>{candidate.nextLevelName ?? "Niveau à définir"}<span className="block text-xs text-muted-foreground">{candidate.status === "blocked_unpaid" ? "Classe à choisir après régularisation" : candidate.status === "financial_unavailable" ? "Classe à choisir après vérification du solde" : candidate.status === "decision_pending" ? "Classe à définir dans Fin d’année" : targetYear ? "Classe à choisir à la réinscription" : "Classe à choisir après ouverture"}</span></span>}
                      </TableCell>
                      <TableCell><Badge variant="outline" className={campaignStatusClassName[candidate.status]}>{adaptStudentWording(campaignStatusLabels[candidate.status], studentLabels)}</Badge></TableCell>
                      <TableCell onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                        {candidate.status === "ready" && targetYear && canReEnroll ? <Button className="min-h-10"
                          disabled={!classSelections[candidate.studentId] || reEnrollmentMutation.isPending || isCandidatesSwitching}
                          onClick={() => !isCandidatesSwitching && reEnrollmentMutation.mutate({
                            studentId: candidate.studentId,
                            classId: classSelections[candidate.studentId]!,
                            isRepeating: repeatingSelections[candidate.studentId] === "true",
                            ...(candidate.isHistoricalSource ? { sourceSchoolYearLabel: candidate.currentSchoolYearLabel } : {}),
                          })}>
                          {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                          {isCreating ? "Création…" : "Réinscrire"}
                        </Button> : <span className="text-sm text-muted-foreground">
                          {candidate.status === "decision_pending" ? <>{candidate.finalDecision
                            ? candidate.sourceSchoolYearStatus === "active" ? "La classe d’accueil doit être définie dans le menu Fin d’année." : "Classe d’accueil manquante pour cette décision; contactez IvoirEdu."
                            : candidate.sourceSchoolYearStatus === "active" ? "La décision de fin d’année doit être validée dans le menu Fin d’année." : "Décision de fin d’année absente pour cette année clôturée ; contactez IvoirEdu."}{candidate.sourceSchoolYearStatus === "active" && reviewStatusQuery.data?.visible && hasPermission("class_decisions.view") ? <> <Link className="font-medium text-primary underline" to="/end-of-year">Ouvrir Fin d’année</Link></> : null}</>
                            : candidate.status === "ready" ? (targetYear ? "Votre poste permet de consulter. La réinscription revient à la personne chargée des inscriptions." : "La réinscription sera possible après l’ouverture de l’année suivante par IvoirEdu.")
                            : candidate.status === "blocked_unpaid" ? <>Impayé de l’année d’origine à régulariser à la caisse.{isDirector && candidate.sourceSchoolYearStatus === "closed" && candidate.currentSchoolYearId ? <span className="mt-2 block"><WaiveClosedYearDebtDialog studentId={candidate.studentId} studentName={formatPersonName({ lastName: candidate.studentLastName, firstName: candidate.studentFirstName })} schoolYearId={candidate.currentSchoolYearId} schoolYearLabel={candidate.currentSchoolYearLabel} /></span> : null}</>
                            : candidate.status === "re_enrolled" ? "Réinscription confirmée."
                            : candidate.status === "awaiting_cashier" ? "Dossier créé, passage en caisse attendu."
                            : candidate.status === "awaiting_documents" ? "Dossier créé, pièces du dossier à compléter."
                            : candidate.status === "financial_unavailable" ? "Solde de l’année d’origine indisponible : vérifiez le plan de scolarité."
                            : `${studentLabels.singular} exclu : réinscription impossible.`}
                        </span>}
                      </TableCell>
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </div>
          ) : null}
          {candidatesQuery.data &&
          candidatesQuery.data.pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {candidatesQuery.data.pagination.page} sur{" "}
                {candidatesQuery.data.pagination.totalPages},{" "}
                {candidatesQuery.data.pagination.total} {studentLabels.pluralLower}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={candidatePage === 1 || candidatesQuery.isFetching}
                  onClick={() =>
                    setCandidatePage((current) => Math.max(1, current - 1))
                  }
                >
                  Précédent
                </Button>
                <Button
                  variant="outline"
                  disabled={
                    candidatePage >=
                      candidatesQuery.data.pagination.totalPages ||
                    candidatesQuery.isFetching
                  }
                  onClick={() => setCandidatePage((current) => current + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          ) : null}
          </> : null}
        </TabsContent>
      </Tabs>
    </PageLayout>
    {agreementTarget?.kind === "override" ? (
      <NewOverrideModal
        schoolYearId={agreementTarget.enrollment.schoolYearId}
        editing={null}
        open
        onChange={(open) => { if (!open) setAgreementTarget(null); }}
        lockedStudent={{ id: agreementTarget.enrollment.studentId, label: `${studentName(agreementTarget.enrollment)} · ${agreementTarget.enrollment.className}`, pendingEnrollment: true }}
      />
    ) : null}
    {agreementTarget?.kind === "schedule" ? (
      <NewScheduleModal
        schoolYearId={agreementTarget.enrollment.schoolYearId}
        editing={null}
        open
        onChange={(open) => { if (!open) setAgreementTarget(null); }}
        lockedStudent={{ id: agreementTarget.enrollment.studentId, label: `${studentName(agreementTarget.enrollment)} · ${agreementTarget.enrollment.className}`, pendingEnrollment: true }}
      />
    ) : null}
    </>
  );
}
