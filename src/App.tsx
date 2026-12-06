import { Suspense, createContext, lazy, useContext, useEffect, useState, type ReactElement } from "react"
import { Link, Navigate, Outlet, Route, Routes, useLocation, useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import axios from "axios"

import { toast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { getSmsFeatureSettings } from "@/modules/subscriptions/subscriptions.api"
import { FINANCE_PATHS, getFinancePathFromLegacyTab } from "@/modules/finance/finance.routes"
import { useEndOfYearReviewStatus } from "@/modules/class-decisions/useEndOfYearReviewStatus"
import { AppShell } from "@/shared/components/layout/AppShell"
import { AideButton } from "@/shared/aide/AideButton"
import { TeacherBandProvider, TeacherBandReserve, TeacherScrollArea } from "@/shared/components/layout/TeacherBand"
import { Skeleton } from "@/components/ui/skeleton"
import { TeacherTopBar } from "@/shared/components/layout/TeacherTopBar"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { getNavItemsByRole, isHrefInNav } from "@/shared/components/layout/nav-items"
import { fetchConductTeacherActions, listTeacherReportCardClaims, TEACHER_CLAIMS_QUERY_KEY } from "@/modules/academic/academic.api"
import { getConductReminderCount } from "@/modules/academic/conduct-navigation"
import { ActionBadge } from "@/shared/components/ActionBadge"
import { LoginRedirect } from "@/shared/components/LoginRedirect"
import { NotFoundPage } from "@/shared/components/NotFoundPage"
import { useAutoSync } from "@/shared/hooks/useAutoSync"
import { useRestoreSession } from "@/shared/hooks/useRestoreSession"
import { whenQueryCacheReady } from "@/shared/api/query-client"
import { isStaffRole, useAuthStore, type AuthRole, type PermissionKey } from "@/shared/store/auth.store"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { BootBoundary } from "@/shared/boot/BootBoundary"
import { PARENT_PRESENTATION_PATH, PARENT_WELCOME_PATH, PRESENTATION_PATH, SCHOOL_READY_PATH, STAFF_WELCOME_PATH, TEACHER_WELCOME_PATH, WELCOME_PATH } from "@/modules/welcome/welcome.paths"
import { ADMIN_LOGIN_PATH, PARENT_LOGIN_PATH } from "@/shared/lib/login-path"
import { isMainPublicDomain } from "@/shared/lib/public-site"
import { SkipLink } from "@/shared/components/SkipLink"

const AdminPage = lazy(() => import("@/modules/admin/AdminPage"))
const AdminAccountPage = lazy(() => import("@/modules/admin/AdminAccountPage"))
const AdminMaintenancePage = lazy(() => import("@/modules/admin/AdminMaintenancePage"))
const AdminRevenuePage = lazy(() => import("@/modules/admin/AdminRevenuePage"))
const AdminSchoolDetailPage = lazy(() => import("@/modules/admin/AdminSchoolDetailPage"))
const AdminRevenuSmsPage = lazy(() => import("@/modules/admin/AdminRevenuSmsPage"))
const AdminSmsPage = lazy(() => import("@/modules/admin/AdminSmsPage"))
const AideCenterPage = lazy(() => import("@/modules/aide/AideCenterPage"))
const AccountPage = lazy(() => import("@/modules/account/AccountPage"))
const FirstLoginPasswordPage = lazy(() => import("@/modules/account/FirstLoginPasswordPage"))
const AttendancePage = lazy(() => import("@/modules/attendance/AttendancePage"))
const DashboardPage = lazy(() => import("@/modules/dashboard/DashboardPage"))
const RiskDetailsPage = lazy(() => import("@/modules/dashboard/RiskDetailsPage"))
const TeacherDashboardPage = lazy(() => import("@/modules/dashboard/TeacherDashboardPage"))
const ImportPage = lazy(() => import("@/modules/import-export/ImportPage"))
const OnboardingWizard = lazy(() => import("@/modules/onboarding/OnboardingWizard"))
const DirectorIntro = lazy(() => import("@/modules/welcome/DirectorIntro"))
const DirectorDiscovery = lazy(() => import("@/modules/welcome/DirectorDiscovery"))
const StaffWelcome = lazy(() => import("@/modules/welcome/StaffWelcome"))
const TeacherWelcome = lazy(() => import("@/modules/welcome/TeacherWelcome"))
const ParentWelcome = lazy(() => import("@/modules/welcome/ParentWelcome"))
const OnboardingFocusLayout = lazy(() => import("@/modules/onboarding/OnboardingFocusLayout"))
const OnboardingFeesPage = lazy(() => import("@/modules/onboarding/OnboardingFeesPage"))
const RoomsPage = lazy(() => import("@/modules/rooms/RoomsPage"))
const SalariesPage = lazy(() => import("@/modules/salaries/SalariesPage"))
const SchedulePage = lazy(() => import("@/modules/schedule/SchedulePage"))
const SettingsPage = lazy(() => import("@/modules/settings/SettingsPage"))
const SubscriptionsPage = lazy(() => import("@/modules/subscriptions/SubscriptionsPage"))
const SubscriptionRevenuePage = lazy(() => import("@/modules/subscriptions/SubscriptionRevenuePage"))
const loadParentLoginPage = () => import("@/modules/parent-portal/ParentLoginPage")
const ParentLoginPage = lazy(loadParentLoginPage)
const ParentPortalLayout = lazy(() => import("@/modules/parent-portal/ParentPortalLayout"))
const ParentFirstLoginPasswordPage = lazy(() => import("@/modules/parent-portal/ParentFirstLoginPasswordPage"))
const ParentDashboardPage = lazy(() => import("@/modules/parent-portal/ParentDashboardPage"))
const ParentGradesPage = lazy(() => import("@/modules/parent-portal/ParentGradesPage"))
const ParentReportCardsPage = lazy(() => import("@/modules/parent-portal/ParentReportCardsPage"))
const ParentSchedulePage = lazy(() => import("@/modules/parent-portal/ParentSchedulePage"))
const ParentAbsenceHistoryPage = lazy(() => import("@/modules/parent-portal/ParentAbsenceHistoryPage"))
const ParentAccountPage = lazy(() => import("@/modules/parent-portal/ParentAccountPage"))
const ParentPaymentsPage = lazy(() => import("@/modules/parent-portal/ParentPaymentsPage"))
const StudentDetailPage = lazy(() => import("@/modules/students/StudentDetailPage"))
const StudentHistoryDirectoryPage = lazy(() => import("@/modules/students/StudentHistoryDirectoryPage"))

function LegacyStudentHistoryRedirect() {
  const { studentId } = useParams<{ studentId: string }>()
  const location = useLocation()
  return <Navigate replace to={`/students/${studentId}/history${location.search}`} />
}
const StudentsPage = lazy(() => import("@/modules/students/StudentsPage"))
const TeacherDetailPage = lazy(() => import("@/modules/teachers/TeacherDetailPage"))
const TeachersPage = lazy(() => import("@/modules/teachers/TeachersPage"))
const SchoolYearsPage = lazy(() => import("@/modules/academic/SchoolYearsPage"))
const LevelsPage = lazy(() => import("@/modules/academic/LevelsPage"))
const ClassesPage = lazy(() => import("@/modules/academic/ClassesPage"))
const SubjectsPage = lazy(() => import("@/modules/academic/SubjectsPage"))
const TeacherNotesWorkspace = lazy(() => import("@/modules/academic/TeacherNotesWorkspace"))
const EvaluationReviewPage = lazy(() => import("@/modules/academic/EvaluationReviewPage"))
const CalculationPage = lazy(() => import("@/modules/academic/CalculationPage"))
const ConductPage = lazy(() => import("@/modules/academic/ConductPage"))
const ConductDecisionWorkspace = lazy(() => import("@/modules/academic/ConductDecisionWorkspace"))
const ReportCardsPage = lazy(() => import("@/modules/academic/ReportCardsPage"))
const ReportCardClaimsPage = lazy(() => import("@/modules/academic/ReportCardClaimsPage"))
const ClassDecisionsPage = lazy(() => import("@/modules/class-decisions/ClassDecisionsPage"))
const EnrollmentsPage = lazy(() => import("@/modules/enrollments/EnrollmentsPage"))
const NewEnrollmentPage = lazy(() => import("@/modules/enrollments/NewEnrollmentPage"))
const EnrollmentDocumentsPage = lazy(() => import("@/modules/enrollments/EnrollmentDocumentsPage"))
const EnrollmentPaymentPage = lazy(() => import("@/modules/enrollments/EnrollmentPaymentPage"))
const FinancePage = lazy(() => import("@/modules/finance/FinancePage"))
const RecoveryPage = lazy(() => import("@/modules/finance/RecoveryPage"))
const ValidationsPage = lazy(() => import("@/modules/validations/ValidationsPage"))
const LessonLogPage = lazy(() => import("@/modules/lesson-log/LessonLogPage"))
const LessonLogSettingsPage = lazy(() => import("@/modules/lesson-log/LessonLogSettingsPage"))
const TeacherLessonLogPage = lazy(() => import("@/modules/lesson-log/TeacherLessonLogPage"))
const TeacherLessonLogEditorPage = lazy(() => import("@/modules/lesson-log/TeacherLessonLogEditorPage"))
const ParentLessonLogPage = lazy(() => import("@/modules/lesson-log/ParentLessonLogPage"))
const loadLoginPage = () => import("./modules/auth/LoginPage")
const loadAdminLoginPage = () => import("./modules/auth/AdminLoginPage")
const LoginPage = lazy(loadLoginPage)
const AdminLoginPage = lazy(loadAdminLoginPage)
const MaintenancePage = lazy(() => import("./modules/auth/MaintenancePage"))
const MarketingHomePage = lazy(() => import("@/modules/marketing/MarketingHomePage"))

function DashboardRoute() {
  const [searchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const setAccessToken = useAuthStore((state) => state.setAccessToken)
  const setUser = useAuthStore((state) => state.setUser)
  const setTenant = useAuthStore((state) => state.setTenant)
  const setPermissions = useAuthStore((state) => state.setPermissions)
  const { refreshPermissions } = usePermissions()

  useEffect(() => {
    const impersonationToken = searchParams.get("impersonation_token")
    if (!impersonationToken) {
      return
    }
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete("impersonation_token")
    const nextQuery = nextParams.toString()
    const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`
    window.history.replaceState(window.history.state, "", nextUrl)

    const applyImpersonationSession = async (): Promise<void> => {
      try {
        setAccessToken(impersonationToken)

        const meResponse = await axios.get<{
          user: {
            id: string
            role: "director" | "staff" | "teacher" | "super_admin"
            name: string
            phone: string | null
            email: string | null
            profilePhotoUrl: string | null
            mustChangePassword?: boolean
            positionNames?: string[]
            primaryPosition?: string | null
          }
          tenant?: {
            id: string
            status: "trial" | "active" | "past_due" | "canceled" | "suspended"
            trialEndsAt: string | null
          } | null
        }>("/auth/me", {
          baseURL: import.meta.env.VITE_API_URL,
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${impersonationToken}`,
          },
        })

        const tokenPayload = (() => {
          try {
            const parts = impersonationToken.split(".")
            const raw = parts[1] ?? ""
            const normalized = raw.replace(/-/g, "+").replace(/_/g, "/")
            return JSON.parse(atob(normalized)) as { schemaName?: string }
          } catch {
            return {}
          }
        })()
        const schemaName = tokenPayload.schemaName ?? "unknown"

        setUser({
          id: meResponse.data.user.id,
          role: meResponse.data.user.role,
          name: meResponse.data.user.name,
          phone: meResponse.data.user.phone,
          email: meResponse.data.user.email,
          profilePhotoUrl: meResponse.data.user.profilePhotoUrl,
          mustChangePassword: Boolean(meResponse.data.user.mustChangePassword),
          positionNames: Array.isArray(meResponse.data.user.positionNames)
            ? meResponse.data.user.positionNames
            : [],
          primaryPosition: meResponse.data.user.primaryPosition ?? null,
          tenantId: schemaName,
          schemaName,
          plan: "standard",
        })
        setTenant(meResponse.data.tenant ?? null)
        await refreshPermissions()
      } catch {
        setPermissions([])
      }
    }

    void applyImpersonationSession()
  }, [searchParams, setAccessToken, setPermissions, setUser])

  if (user?.role === "teacher") {
    return <TeacherDashboardPage />
  }

  // Directeur et staff partagent le même tableau de bord riche : DashboardPage
  // masque/affiche chaque carte et section selon les permissions du staff
  // (le directeur voit tout). Voir les capacités canView* dans DashboardPage.
  return <DashboardPage />
}

/** Accueil du rôle connecté : même destination que RoleRedirect, sous forme d'adresse. */
function homePathFor(role: AuthRole, permissions: PermissionKey[]): string {
  if (role === "super_admin") return "/admin"
  if (isStaffRole(role)) return getNavItemsByRole(role, permissions)[0]?.href ?? "/dashboard"
  return "/dashboard"
}

/** Adresse inconnue : page « introuvable » pour un utilisateur connecté, sinon le parcours habituel (connexion, mot de passe). */
function UnknownRoute() {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  if (!user || user.mustChangePassword) return <RoleRedirect />
  return <NotFoundPage homePath={homePathFor(user.role, permissions)} />
}

function RoleRedirect() {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <Navigate to="/dashboard" replace />
  }

  // c'est un peu redondant avec la route /admin, mais ça garantit que même si un super_admin tape manuellement /dashboard ou /schedule
  //  il sera redirigé vers l'interface admin complète et pas vers une interface limitée par erreur
  if (user.role === "super_admin") {
    return <Navigate to="/admin" replace />
  }

  if (isStaffRole(user.role)) {
    const firstAllowed = getNavItemsByRole(user.role, permissions)[0]?.href
    return <Navigate to={firstAllowed ?? "/dashboard"} replace />
  }

  return <Navigate to="/dashboard" replace />
}

export function LoginRoute() {
  const user = useAuthStore((state) => state.user)
  // Pendant la connexion, la page reste montée jusqu'à ce qu'elle ait choisi sa destination : sinon une
  // redirection par rôle la devancerait (tableau de bord entrevu avant la présentation du directeur).
  const [isSigningIn, setSigningIn] = useState(false)

  if (user && !isSigningIn) {
    return <RoleRedirect />
  }

  return <LoginPage onSigningInChange={setSigningIn} />
}

function HomeRoute() {
  if (isMainPublicDomain()) {
    return <MarketingHomePage />
  }

  return <LoginRoute />
}

function AdminLoginRoute() {
  const user = useAuthStore((state) => state.user)
  if (user?.role === "super_admin") {
    return <Navigate to="/admin" replace />
  }
  return <AdminLoginPage />
}

function ParentLoginRoute() {
  const parentUser = useParentAuthStore((state) => state.user)
  if (parentUser) {
    return <Navigate to={parentUser.mustChangePassword ? "/parent/first-login-password" : "/parent/dashboard"} replace />
  }
  return <ParentLoginPage />
}

/** Vrai à l'intérieur du shell professeur : un écran n'y ajoute jamais un second shell (voir TeacherShellOnce). */
const TeacherShellContext = createContext(false)

/**
 * Habille un écran du shell professeur sauf s'il en est déjà entouré. Les écrans professeur sont posés sous
 * un seul parcours partagé (TeacherSpaceLayout) : le shell (bandeau, cloche, barre de navigation basse) reste
 * monté d'un onglet à l'autre au lieu d'être détruit puis reconstruit à chaque appui sur le menu du bas.
 */
export function TeacherShellOnce({ element }: { element: ReactElement }) {
  return useContext(TeacherShellContext) ? element : <TeacherShell element={element} />
}

/** Parcours partagé des écrans professeur : même instance du shell pour tous les onglets. Les autres rôles passent. */
export function TeacherSpaceLayout() {
  const role = useAuthStore((state) => state.user?.role)
  return role === "teacher" ? <TeacherShell element={<Outlet />} /> : <Outlet />
}

/** Remplace uniquement la zone de contenu pendant le chargement d'un écran : le shell reste affiché. */
function TeacherRouteFallback() {
  return (
    <div role="status" aria-label="Chargement de l'écran" className="space-y-3">
      <TeacherBandReserve />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  )
}

function TeacherShell({ element }: { element: ReactElement }) {
  // Le shell porte le seul défilement de l’espace professeur. La hauteur
  // dynamique suit la zone réellement visible de Chrome Android (barres du
  // navigateur comprises) et évite un second scroll sur le document.
  useEffect(() => {
    const htmlOverflow = document.documentElement.style.overflow
    const bodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = "hidden"
    document.body.style.overflow = "hidden"
    // Habillage de l'espace professeur (tokens de index.css) : posé sur <html> pour atteindre aussi les panneaux en portail.
    document.documentElement.classList.add("teacher-space")

    return () => {
      document.documentElement.style.overflow = htmlOverflow
      document.body.style.overflow = bodyOverflow
      document.documentElement.classList.remove("teacher-space")
    }
  }, [])

  const location = useLocation()
  // Écrans de saisie avec leur propre barre d'action fixe : pas de barre de navigation flottante.
  const isStudentNotesRoute = location.pathname.includes("/academic/students/") || /^\/cahier-de-textes\/[^/]+\/[^/]+/.test(location.pathname)

  return (
    <TeacherShellContext.Provider value>
    <TeacherBandProvider>
      <div className="relative flex h-dvh min-w-0 flex-col overflow-hidden bg-background">
        {/* Panneau d'aide de la page, ouvert par « Aide et support » (menu profil) ou par « ? » : plus de bouton dans les pages. */}
        <SkipLink />
        <AideButton hideTrigger />
        <TeacherTopBar>{!isStudentNotesRoute ? <TeacherNavigation variant="desktop" /> : null}</TeacherTopBar>
        {/* pb-24 : place réservée sous le contenu pour la barre flottante (mobile) ; les barres d'action collantes (bottom-0) se calent au-dessus. */}
        <TeacherScrollArea className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-none ${isStudentNotesRoute ? "" : "pb-24 md:pb-0"}`}>
          <div className="mx-auto w-full min-w-0 max-w-lg px-3 py-3 lg:max-w-4xl lg:py-6">
            <Suspense fallback={<TeacherRouteFallback />}>{element}</Suspense>
          </div>
        </TeacherScrollArea>
        {!isStudentNotesRoute ? <TeacherNavigation variant="mobile" /> : null}
      </div>
    </TeacherBandProvider>
    </TeacherShellContext.Provider>
  )
}

export function TeacherNavigation({ variant }: { variant: "desktop" | "mobile" }) {
  const { pathname } = useLocation()
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  const items = getNavItemsByRole(user?.role, permissions)
  const conductQuery = useQuery({
    queryKey: ["conduct", "teacher-actions"],
    queryFn: fetchConductTeacherActions,
    enabled: user?.role === "teacher",
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: user?.role === "teacher" ? 60_000 : false,
  })
  // Avis à donner + notes finales à arrêter (prof principal décideur) : un seul onglet Conduite.
  const conductCount = conductQuery.isFetchedAfterMount
    ? (conductQuery.data?.teacherActions ?? []).reduce((total, action) => total + action.pendingCount, 0)
      + getConductReminderCount({ decisionScopes: conductQuery.data?.decisionScopes ?? [], decisionActions: [] })
    : 0
  // Réclamations de bulletin confiées au professeur : même onglet Notes, même pastille.
  const claimsQuery = useQuery({
    queryKey: TEACHER_CLAIMS_QUERY_KEY,
    queryFn: listTeacherReportCardClaims,
    enabled: user?.role === "teacher",
    refetchInterval: user?.role === "teacher" ? 60_000 : false,
  })
  const claimCount = claimsQuery.data?.length ?? 0
  const notesCount = conductCount + claimCount
  const conductActionLabel = [
    conductCount ? `${conductCount} action(s) de conduite à faire` : null,
    claimCount ? `${claimCount} correction(s) de note demandée(s)` : null,
  ].filter(Boolean).join(", ")

  const mobileItems = items.filter((item) =>
    item.href === "/dashboard" || item.href === "/attendance" || item.href === "/academic/notes" || item.href === "/account",
  )

  // Tous les écrans de notes (évaluations, moyennes, calcul, conduite) relèvent de l'onglet Notes.
  const isItemActive = (href: string) => (href === "/academic/notes" ? pathname.startsWith("/academic")
    // Le cahier de textes s'ouvre depuis les cours : « Mes cours » reste l'onglet actif.
    : href === "/attendance" && pathname.startsWith("/cahier-de-textes") ? true
    : pathname === href || pathname.startsWith(`${href}/`))

  if (variant === "desktop") {
    return (
      <nav aria-label="Navigation professeur" className="hidden md:block">
        <div className="mx-auto flex min-h-12 max-w-lg gap-1 overflow-x-auto px-3 lg:max-w-4xl">
          {items.map((item) => {
            const Icon = item.icon
            const isActive = isItemActive(item.href)
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors ${
                  isActive ? "border-band-foreground text-band-foreground" : "border-transparent text-band-muted hover:border-white/40 hover:text-band-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
                {item.href === "/academic/notes" ? <ActionBadge count={notesCount} label={conductActionLabel} /> : null}
              </Link>
            )
          })}
        </div>
      </nav>
    )
  }

  return (
    <nav aria-label="Navigation professeur mobile" className="absolute inset-x-4 bottom-[max(env(safe-area-inset-bottom),0.4rem)] z-40 mx-auto max-w-lg rounded-nav bg-card p-2 shadow-nav md:hidden">
      <div className="flex w-full min-w-0 items-center justify-around gap-1">
        {mobileItems.map((item) => {
          const Icon = item.icon
          const isActive = isItemActive(item.href)
          return (
            <Link
              key={item.href}
              to={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-field px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive ? "bg-brand-soft text-brand-strong" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
              {/* Seul l'onglet actif affiche son libellé ; les autres le gardent pour les lecteurs d'écran. */}
              <span className={isActive ? undefined : "sr-only"}>{item.label}</span>
              {item.href === "/academic/notes" ? <ActionBadge count={notesCount} label={conductActionLabel} className="absolute right-0 top-0" /> : null}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function AttendanceRoute() {
  const user = useAuthStore((state) => state.user)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <TeacherShellOnce element={<AttendancePage />} />
  }

  return <AppShell><AttendancePage /></AppShell>
}

function DashboardEntryRoute() {
  const user = useAuthStore((state) => state.user)

  if (!user) return <LoginRedirect />
  if (user.mustChangePassword) return <Navigate to="/account/first-login-password" replace />
  if (user.role === "super_admin") return <Navigate to="/admin" replace />
  if (user.role === "teacher") return <TeacherShellOnce element={<DashboardRoute />} />

  return <AppShell><DashboardRoute /></AppShell>
}

/** Écrans plein écran (assistant de configuration, accueil), réservés à certains rôles. */
function FullScreenRoute({ roles, element }: { roles: AuthRole[]; element: ReactElement }) {
  const user = useAuthStore((state) => state.user)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) return <Navigate to="/account/first-login-password" replace />

  if (!roles.includes(user.role)) return <RoleRedirect />

  return element
}

function DirectorOnlyRoute({ element }: { element: ReactElement }) {
  return <FullScreenRoute roles={["director"]} element={element} />
}

/** « Revoir la présentation » : chacun revoit la sienne. */
function PresentationRoute() {
  const role = useAuthStore((state) => state.user?.role)
  return (
    <FullScreenRoute
      roles={["director", "staff", "teacher"]}
      element={role === "teacher"
        ? <TeacherWelcome key="replay" mode="replay" />
        : isStaffRole(role) ? <StaffWelcome key="replay" mode="replay" /> : <DirectorDiscovery key="replay" mode="replay" />}
    />
  )
}

/** Présentation du parent, plein écran : hors du portail, donc sans son en-tête ni sa navigation. */
function ParentFullScreenRoute({ element }: { element: ReactElement }) {
  const user = useParentAuthStore((state) => state.user)
  if (!user) return <Navigate to="/parent/login" replace />
  if (user.mustChangePassword) return <Navigate to="/parent/first-login-password" replace />
  return element
}

function NonTeacherShellRoute() {
  const user = useAuthStore((state) => state.user)
  const location = useLocation()

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <Navigate to="/attendance" replace />
  }

  if (user.role === "director" && new URLSearchParams(location.search).has("returnTo")) {
    return <OnboardingFocusLayout />
  }

  return <AppShell />
}

/** Écrans réservés au professeur (cahier de textes) : la direction est renvoyée vers son suivi. */
function TeacherLessonLogRoute({ editor = false }: { editor?: boolean }) {
  const user = useAuthStore((state) => state.user)
  if (!user) return <LoginRedirect />
  if (user.mustChangePassword) return <Navigate to="/account/first-login-password" replace />
  if (user.role !== "teacher") return <Navigate to="/academic/cahier-de-textes" replace />
  return <TeacherShellOnce element={editor ? <TeacherLessonLogEditorPage /> : <TeacherLessonLogPage />} />
}

export function TeacherAcademicShellRoute() {
  const user = useAuthStore((state) => state.user)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <TeacherShellOnce element={<Outlet />} />
  }

  return <AppShell />
}

function AccountRoute() {
  const user = useAuthStore((state) => state.user)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <TeacherShellOnce element={<AccountPage />} />
  }

  if (user.role === "super_admin") {
    return <Navigate to="/admin/account" replace />
  }

  return <AppShell><AccountPage /></AppShell>
}

function AideRoute() {
  const user = useAuthStore((state) => state.user)

  if (!user) {
    return <LoginRedirect />
  }

  if (user.mustChangePassword) {
    return <Navigate to="/account/first-login-password" replace />
  }

  if (user.role === "teacher") {
    return <TeacherShellOnce element={<AideCenterPage />} />
  }

  return <AppShell><AideCenterPage /></AppShell>
}

function FirstLoginPasswordRoute() {
  const user = useAuthStore((state) => state.user)
  // Après l'enregistrement du mot de passe, la page reste montée jusqu'à ce qu'elle ait choisi sa
  // destination : sinon une redirection par rôle la devancerait (tableau de bord entrevu avant l'accueil).
  const [arrivedToChangePassword] = useState(() => user?.mustChangePassword === true)

  if (!user) {
    return <LoginRedirect />
  }

  if (!user.mustChangePassword && !arrivedToChangePassword) {
    return <RoleRedirect />
  }

  return <FirstLoginPasswordPage />
}

function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="rounded-lg border bg-card p-6">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Cette section sera branchée dans une tâche dédiée.</p>
    </div>
  )
}

/** /import n'a plus d'entrée de menu : l'accès est réservé à la direction et aux profils détenant une permission d'import. */
const IMPORT_PERMISSIONS: PermissionKey[] = ["import.schedule", "import.students", "import.teachers"]

export function PermissionRoute({
  href,
  element,
  requiredAnyPermissions,
  requiredAllPermissions,
  standalone = false,
}: {
  href: string
  element: ReactElement
  requiredAnyPermissions?: PermissionKey[]
  requiredAllPermissions?: PermissionKey[]
  /** Route sans entrée dans le menu latéral (ex. /import) : l'accès repose sur le rôle et les permissions requises, pas sur le menu. */
  standalone?: boolean
}) {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  const isSubscriptionRoute = href === "/subscriptions" || href === "/subscriptions/revenue"
  const shouldCheckSubscriptionsFeature =
    isSubscriptionRoute && (user?.role === "director" || isStaffRole(user?.role))
  const subscriptionFeatureQuery = useQuery({
    queryKey: ["subscriptions", "feature-settings", "route-guard"],
    queryFn: getSmsFeatureSettings,
    staleTime: 60_000,
    enabled: shouldCheckSubscriptionsFeature,
  })

  if (!user) {
    return <LoginRedirect />
  }

  if (user.role === "super_admin") {
    return element
  }

  const allowed = getNavItemsByRole(user.role, permissions)
  const canAccess = standalone
    ? user.role === "director" || isStaffRole(user.role)
    : isHrefInNav(allowed, href)
  const hasRequiredPermission =
    !isStaffRole(user.role) ||
    !requiredAnyPermissions ||
    requiredAnyPermissions.some((permission) => permissions.includes(permission))
  const hasAllRequiredPermissions =
    !isStaffRole(user.role) ||
    !requiredAllPermissions ||
    requiredAllPermissions.every((permission) => permissions.includes(permission))
  if (canAccess && hasRequiredPermission && hasAllRequiredPermissions) {
    if (shouldCheckSubscriptionsFeature) {
      if (subscriptionFeatureQuery.isLoading) {
        return <SessionLoader />
      }
      if (
        subscriptionFeatureQuery.isSuccess &&
        subscriptionFeatureQuery.data?.monetize_parent_alerts !== true
      ) {
        const fallback = allowed.find((item) => item.href !== "/subscriptions" && item.href !== "/subscriptions/revenue")?.href
        return <Navigate to={fallback ?? "/dashboard"} replace />
      }
    }
    return element
  }

  const fallback = user.role === "teacher" ? "/dashboard" : allowed[0]?.href ?? "/dashboard"
  return <ForbiddenRedirect to={fallback} />
}

/** Adresse non autorisée : retour à une page permise, avec un message (pas de renvoi silencieux). */
function ForbiddenRedirect({ to }: { to: string }) {
  useEffect(() => {
    toast({ title: "Vous n'avez pas accès à cette page", description: "Demandez à la direction de vous donner l'accès si vous en avez besoin." })
  }, [])
  return <Navigate to={to} replace />
}

function RecordsLegacyRoute() {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  if (user?.role === "director" || user?.role === "super_admin" || permissions.includes("students.view")) {
    return <Navigate replace to="/students/history" />
  }
  return <Navigate replace to={permissions.includes("enrollments.view") ? "/enrollments" : "/dashboard"} />
}

function AcademicIndexRoute() {
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)

  if (user?.role === "director" || permissions.includes("school_years.view")) {
    return <Navigate to="/academic/school-years" replace />
  }
  return <Navigate to="/academic/classes" replace />
}

function FinanceLegacyRoute() {
  const [searchParams] = useSearchParams()
  return <Navigate to={getFinancePathFromLegacyTab(searchParams.get("tab"))} replace />
}

function ConductLegacyRoute({ decision = false }: { decision?: boolean }) {
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  if (user?.role === "teacher") {
    params.set("tab", "conduite")
    return <Navigate to={`/academic/notes?${params.toString()}`} replace />
  }
  if (decision) return <Navigate to={`/academic/conduct${location.search}`} replace />
  return <ConductDecisionWorkspace />
}

function FinanceHistoryDetailRoute() {
  const { studentId } = useParams()
  const [searchParams] = useSearchParams()
  if (!studentId) return <Navigate to={FINANCE_PATHS.history} replace />
  return <FinancePage view="history" studentId={studentId} initialSchoolYearId={searchParams.get("schoolYearId") ?? undefined} />
}

function EndOfYearAccessRoute() {
  const statusQuery = useEndOfYearReviewStatus()

  if (statusQuery.isLoading) {
    return <SessionLoader />
  }
  if (statusQuery.data?.visible !== true) {
    return <Navigate to="/dashboard" replace />
  }
  return <ClassDecisionsPage />
}

/**
 * Écran de chargement affiché le temps que useRestoreSession tente de
 * récupérer une session existante. Évite le flash de redirect vers /login
 * sur les utilisateurs déjà connectés.
 */
function SessionLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="text-sm text-muted-foreground">Chargement…</p>
      </div>
    </div>
  )
}

/** Code de la page de connexion visée à l'ouverture, chargé avant de retirer le logo. */
const preloadLoginPage = (loginPath: string): Promise<unknown> => {
  if (loginPath === ADMIN_LOGIN_PATH) return loadAdminLoginPage()
  if (loginPath === PARENT_LOGIN_PATH) return loadParentLoginPage()
  return loadLoginPage()
}

export default function App() {
  useAutoSync()
  useRestoreSession()

  const isSessionRestored = useAuthStore((state) => state.isSessionRestored)
  const [isQueryCacheReady, setQueryCacheReady] = useState(false)

  // Bloquer le rendu tant que le cache TanStack hydraté depuis IndexedDB
  // n'a pas fini d'écrire les setQueryData. Sans ce gate, les useQuery
  // démarrent avant l'hydratation → pages vides en offline alors que
  // les données sont disponibles dans IndexedDB.
  // L'attente est plafonnée : un IndexedDB muet (réveil après une longue absence) garderait sinon
  // le logo à l'écran, même après « Continuer hors ligne ».
  useEffect(() => {
    let cancelled = false
    void whenQueryCacheReady().then(() => {
      if (!cancelled) {
        setQueryCacheReady(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Aucune route n'est rendue tant que la restauration de session n'est pas
  // terminée (BootBoundary). Sans ce gate, RoleRedirect voit user=null et redirige
  // vers /login avant même que le cookie refresh ait été tenté.
  return (
    <BootBoundary ready={isSessionRestored && isQueryCacheReady} preloadLogin={preloadLoginPage} fallback={<SessionLoader />}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/site" element={<MarketingHomePage />} />
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/admin/login" element={<AdminLoginRoute />} />
        <Route path="/parent/login" element={<ParentLoginRoute />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/onboarding" element={<DirectorOnlyRoute element={<OnboardingWizard />} />} />
        <Route path={WELCOME_PATH} element={<DirectorOnlyRoute element={<DirectorIntro />} />} />
        <Route path={SCHOOL_READY_PATH} element={<DirectorOnlyRoute element={<DirectorDiscovery key="ready" mode="ready" />} />} />
        <Route path={STAFF_WELCOME_PATH} element={<FullScreenRoute roles={["staff"]} element={<StaffWelcome key="ready" mode="ready" />} />} />
        <Route path={TEACHER_WELCOME_PATH} element={<FullScreenRoute roles={["teacher"]} element={<TeacherWelcome key="ready" mode="ready" />} />} />
        <Route path={PRESENTATION_PATH} element={<PresentationRoute />} />
        <Route path={PARENT_WELCOME_PATH} element={<ParentFullScreenRoute element={<ParentWelcome key="ready" mode="ready" />} />} />
        <Route path={PARENT_PRESENTATION_PATH} element={<ParentFullScreenRoute element={<ParentWelcome key="replay" mode="replay" />} />} />
        <Route path="/account/first-login-password" element={<FirstLoginPasswordRoute />} />

        {/* Écrans partagés avec le professeur : un seul parcours, donc un seul shell professeur monté d'un onglet à l'autre. */}
        <Route element={<TeacherSpaceLayout />}>
          <Route path="/attendance" element={<AttendanceRoute />} />
          <Route path="/dashboard" element={<DashboardEntryRoute />} />
          <Route element={<TeacherAcademicShellRoute />}>
            <Route path="/academic/notes" element={<TeacherNotesWorkspace />} />
            <Route path="/academic/calculation" element={<CalculationPage />} />
            <Route path="/academic/conduct" element={<ConductLegacyRoute />} />
            <Route path="/academic/conduct/decision" element={<ConductLegacyRoute decision />} />
          </Route>
          <Route path="/cahier-de-textes" element={<TeacherLessonLogRoute />} />
          <Route path="/cahier-de-textes/:scheduleId/:sessionDate" element={<TeacherLessonLogRoute editor />} />
          <Route path="/account" element={<AccountRoute />} />
          <Route path="/aide" element={<AideRoute />} />
        </Route>

        <Route element={<NonTeacherShellRoute />}>
          <Route path="/onboarding/fees" element={<OnboardingFeesPage />} />
          <Route path="/schedule" element={<PermissionRoute href="/schedule" element={<SchedulePage />} />} />
          <Route path="/teachers" element={<PermissionRoute href="/teachers" element={<TeachersPage />} />} />
          <Route path="/teachers/:teacherId" element={<PermissionRoute href="/teachers" element={<TeacherDetailPage />} />} />
          <Route path="/records" element={<RecordsLegacyRoute />} />
          <Route path="/students" element={<PermissionRoute href="/students" requiredAnyPermissions={["students.view"]} element={<StudentsPage />} />} />
          <Route path="/students/history" element={<PermissionRoute href="/students" requiredAnyPermissions={["students.view"]} element={<StudentHistoryDirectoryPage />} />} />
          <Route path="/students/:studentId" element={<PermissionRoute href="/students" requiredAnyPermissions={["students.view"]} element={<StudentDetailPage />} />} />
          <Route path="/students/:studentId/history" element={<PermissionRoute href="/students" requiredAnyPermissions={["students.view"]} element={<StudentDetailPage mode="historical" />} />} />
          <Route path="/enrollments/re-enrollment/students/:studentId" element={<PermissionRoute href="/students" requiredAnyPermissions={["students.view"]} element={<LegacyStudentHistoryRedirect />} />} />
          <Route path="/academic" element={<PermissionRoute href="/academic" element={<AcademicIndexRoute />} />} />
          <Route path="/academic/school-years" element={<PermissionRoute href="/academic" requiredAnyPermissions={["school_years.view"]} element={<SchoolYearsPage />} />} />
          <Route path="/academic/levels" element={<PermissionRoute href="/academic" requiredAnyPermissions={["classes.view"]} element={<LevelsPage />} />} />
          <Route path="/academic/classes" element={<PermissionRoute href="/academic" requiredAnyPermissions={["classes.view"]} element={<ClassesPage />} />} />
          <Route path="/academic/subjects" element={<PermissionRoute href="/academic" requiredAnyPermissions={["classes.view"]} element={<SubjectsPage />} />} />
          <Route path="/academic/completion" element={<PermissionRoute href="/academic/report-cards" requiredAnyPermissions={["report_cards.view"]} element={<Navigate replace to="/academic/report-cards" />} />} />
          <Route path="/academic/report-cards" element={<PermissionRoute href="/academic/report-cards" requiredAnyPermissions={["report_cards.view", "report_cards.publish"]} element={<ReportCardsPage />} />} />
          <Route path="/academic/report-card-claims" element={<PermissionRoute href="/academic/report-card-claims" requiredAnyPermissions={["report_cards.view", "report_cards.publish"]} element={<ReportCardClaimsPage />} />} />
          <Route path="/academic/evaluations" element={<PermissionRoute href="/academic/evaluations" requiredAnyPermissions={["evaluations.view"]} element={<EvaluationReviewPage />} />} />
          <Route path="/academic/cahier-de-textes" element={<PermissionRoute href="/academic/cahier-de-textes" requiredAnyPermissions={["cahier_textes.consulter"]} element={<LessonLogPage />} />} />
          <Route path="/academic/cahier-de-textes/parametres" element={<PermissionRoute href="/academic/cahier-de-textes" requiredAllPermissions={["cahier_textes.consulter", "cahier_textes.parametrer"]} element={<LessonLogSettingsPage />} />} />
          <Route path="/end-of-year" element={<PermissionRoute href="/end-of-year" requiredAnyPermissions={["class_decisions.view"]} element={<EndOfYearAccessRoute />} />} />
          <Route path="/enrollments" element={<PermissionRoute href="/enrollments" requiredAnyPermissions={["enrollments.view"]} element={<EnrollmentsPage />} />} />
          <Route path="/enrollments/new" element={<PermissionRoute href="/enrollments" requiredAllPermissions={["enrollments.view", "enrollments.create"]} element={<NewEnrollmentPage />} />} />
          <Route path="/enrollments/:enrollmentId/edit" element={<PermissionRoute href="/enrollments" requiredAllPermissions={["enrollments.view", "enrollments.edit", "students.edit"]} element={<NewEnrollmentPage />} />} />
          <Route path="/enrollments/students/:studentId/documents" element={<PermissionRoute href="/enrollments" requiredAllPermissions={["enrollments.view"]} element={<EnrollmentDocumentsPage />} />} />
          <Route path="/enrollments/:enrollmentId/payment" element={<PermissionRoute href="/enrollments" requiredAllPermissions={["enrollments.view", "enrollments.confirm_payment"]} element={<EnrollmentPaymentPage />} />} />
          <Route path="/finance" element={<FinanceLegacyRoute />} />
          <Route path={FINANCE_PATHS.dashboard} element={<PermissionRoute href={FINANCE_PATHS.dashboard} requiredAnyPermissions={["payments.view"]} element={<FinancePage view="dashboard" />} />} />
          <Route path={FINANCE_PATHS.recovery} element={<PermissionRoute href={FINANCE_PATHS.recovery} requiredAnyPermissions={["payments.view"]} element={<RecoveryPage />} />} />
          <Route path={FINANCE_PATHS.entry} element={<PermissionRoute href={FINANCE_PATHS.entry} requiredAnyPermissions={["payments.record"]} element={<FinancePage view="entry" />} />} />
          <Route path={FINANCE_PATHS.history} element={<PermissionRoute href={FINANCE_PATHS.history} requiredAnyPermissions={["payments.view"]} element={<FinancePage view="history" />} />} />
          <Route path="/finance/history/:studentId" element={<PermissionRoute href={FINANCE_PATHS.history} requiredAnyPermissions={["payments.view"]} element={<FinanceHistoryDetailRoute />} />} />
          <Route path={FINANCE_PATHS.journal} element={<PermissionRoute href={FINANCE_PATHS.journal} requiredAnyPermissions={["payments.view"]} element={<FinancePage view="journal" />} />} />
          <Route path={FINANCE_PATHS.agreements} element={<PermissionRoute href={FINANCE_PATHS.agreements} requiredAnyPermissions={["tuition.view", "tuition.grant_discount", "tuition.manage_student_schedule"]} element={<FinancePage view="agreements" />} />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/schools" element={<AdminPage />} />
          <Route path="/admin/schools/:tenantId" element={<AdminSchoolDetailPage />} />
          <Route path="/admin/revenue" element={<AdminRevenuePage />} />
          <Route path="/admin/sms" element={<AdminSmsPage />} />
          <Route path="/admin/revenuSms" element={<AdminRevenuSmsPage />} />
          <Route path="/admin/maintenance" element={<AdminMaintenancePage />} />
          <Route path="/admin/account" element={<AdminAccountPage />} />
          <Route path="/import" element={<PermissionRoute href="/import" standalone requiredAnyPermissions={IMPORT_PERMISSIONS} element={<ImportPage />} />} />
          <Route path="/imports" element={<PermissionRoute href="/import" standalone requiredAnyPermissions={IMPORT_PERMISSIONS} element={<ImportPage />} />} />
          <Route path="/rooms" element={<PermissionRoute href="/rooms" element={<RoomsPage />} />} />
          <Route path="/salaries" element={<PermissionRoute href="/salaries" element={<SalariesPage />} />} />
          <Route path="/validations" element={<PermissionRoute href="/validations" element={<ValidationsPage />} />} />
          <Route path="/subscriptions" element={<PermissionRoute href="/subscriptions" element={<SubscriptionsPage />} />} />
          <Route path="/subscriptions/revenue" element={<PermissionRoute href="/subscriptions/revenue" element={<SubscriptionRevenuePage />} />} />
          <Route path="/settings" element={<PermissionRoute href="/settings" element={<SettingsPage />} />} />
          <Route path="/dashboard/risks" element={<PermissionRoute href="/dashboard" requiredAnyPermissions={["students.view", "teachers.view", "attendance.view"]} element={<RiskDetailsPage />} />} />
        </Route>

        <Route path="/parent" element={<ParentPortalLayout />}>
          <Route path="first-login-password" element={<ParentFirstLoginPasswordPage />} />
          <Route path="dashboard" element={<ParentDashboardPage />} />
          <Route path="grades" element={<ParentGradesPage />} />
          <Route path="absences" element={<ParentAbsenceHistoryPage />} />
          <Route path="schedule" element={<ParentSchedulePage />} />
          <Route path="payments" element={<ParentPaymentsPage />} />
          {/* Les notifications s'ouvrent désormais depuis la cloche (fenêtre) : l'ancien lien est redirigé. */}
          <Route path="notifications" element={<Navigate to="/parent/dashboard" replace />} />
          <Route path="report-cards" element={<ParentReportCardsPage />} />
          <Route path="cahier-de-textes" element={<ParentLessonLogPage />} />
          <Route path="account" element={<ParentAccountPage />} />
        </Route>

        <Route path="*" element={<UnknownRoute />} />
      </Routes>
    </BootBoundary>
  )
}
