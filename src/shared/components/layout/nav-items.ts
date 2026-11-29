import type { LucideIcon } from "lucide-react"

import {
  AdminIcon,
  DashboardIcon,
  RoomIcon,
  SalaryIcon,
  ScheduleIcon,
  SettingsIcon,
  StudentsIcon,
  TeachersIcon,
  ClassIcon,
} from "@/shared/components/icons"
import { BookText, Building2, CalendarCheck, ClipboardCheck, Coins, FilePenLine, HandCoins, Handshake, History, Landmark, MessageSquareCode, MessageSquareWarning, NotebookPen, NotebookText, Presentation, ReceiptText, ScrollText, Scale, Settings2, Smartphone, Sun, TrendingUp, User, UserCog, UserPlus, WalletCards } from "lucide-react"
import { FINANCE_PATHS } from "@/modules/finance/finance.routes"

import { isStaffRole, type AuthRole, type PermissionKey } from "@/shared/store/auth.store"

/**
 * L'import de l'EDT vit sur /import (alias /imports), sans entrée de menu : il appartient à « Emploi du temps ».
 * Les imports d'amorçage (?type=teachers / ?type=students, lancés depuis l'assistant de configuration) n'en font pas partie.
 */
export const isScheduleImportLocation = (pathname: string, search: string): boolean => {
  if (pathname !== "/import" && pathname !== "/imports") return false
  const type = new URLSearchParams(search).get("type")
  return type === null || type === "schedule"
}

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  group: string
  section?: string
  badge?: () => number | undefined
  roles: AuthRole[]
  requiredPermissions?: PermissionKey[]
  requiredAnyPermissions?: PermissionKey[]
  mobileVisible: boolean
  matchExact?: boolean
  activePaths?: string[]
  excludedPaths?: string[]
  /** Page sans lien direct dans le menu qui doit tout de même allumer cet item (ex. l'import de l'EDT). */
  activeWhen?: (pathname: string, search: string) => boolean
  requiresEndOfYearReview?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: "Tableau de bord",
    href: "/dashboard",
    icon: DashboardIcon,
    group: "Pilotage",
    roles: ["director", "staff"],
    mobileVisible: true,
  },
  {
    label: "Validations horaires",
    href: "/validations",
    icon: ClipboardCheck,
    group: "Pilotage",
    roles: ["director", "staff"],
    requiredPermissions: ["validations.view"],
    mobileVisible: true,
  },
  {
    label: "Inscriptions",
    href: "/enrollments",
    icon: UserPlus,
    group: "Vie scolaire",
    roles: ["director", "staff"],
    requiredPermissions: ["enrollments.view"],
    mobileVisible: true,
  },
  {
    label: "Élèves",
    href: "/students",
    icon: StudentsIcon,
    group: "Vie scolaire",
    roles: ["director", "staff"],
    requiredPermissions: ["students.view"],
    mobileVisible: true,
  },
  {
    label: "Professeurs",
    href: "/teachers",
    icon: TeachersIcon,
    group: "Vie scolaire",
    roles: ["director", "staff"],
    requiredPermissions: ["teachers.view"],
    mobileVisible: false,
  },
  {
    label: "Emploi du temps",
    href: "/schedule",
    icon: ScheduleIcon,
    group: "Vie scolaire",
    roles: ["director", "staff"],
    requiredPermissions: ["schedule.view"],
    mobileVisible: false,
    activeWhen: isScheduleImportLocation,
  },
  {
    label: "Salles & QR Codes",
    href: "/rooms",
    icon: RoomIcon,
    group: "Vie scolaire",
    roles: ["director", "staff"],
    requiredPermissions: ["rooms.view"],
    mobileVisible: false,
  },
  {
    label: "Structure scolaire",
    href: "/academic",
    icon: ClassIcon,
    group: "Académique",
    roles: ["director", "staff"],
    requiredAnyPermissions: ["school_years.view", "classes.view"],
    mobileVisible: false,
    activePaths: ["/academic", "/academic/school-years", "/academic/levels", "/academic/classes", "/academic/subjects"],
  },
  {
    label: "Évaluations et notes",
    href: "/academic/evaluations",
    icon: NotebookPen,
    group: "Académique",
    roles: ["director", "staff"],
    requiredPermissions: ["evaluations.view"],
    mobileVisible: false,
  },
  {
    label: "Cahier de textes",
    href: "/academic/cahier-de-textes",
    icon: NotebookText,
    group: "Académique",
    roles: ["director", "staff"],
    requiredPermissions: ["cahier_textes.consulter"],
    mobileVisible: false,
  },
  {
    label: "Conduite",
    href: "/academic/conduct",
    icon: Scale,
    group: "Académique",
    roles: ["director", "staff"],
    requiredPermissions: ["conduct.finalize"],
    mobileVisible: false,
  },
  {
    label: "Bulletins",
    href: "/academic/report-cards",
    icon: ScrollText,
    group: "Académique",
    roles: ["director", "staff"],
    requiredPermissions: ["report_cards.view"],
    mobileVisible: false,
  },
  {
    label: "Réclamation de moyennes",
    href: "/academic/report-card-claims",
    icon: MessageSquareWarning,
    group: "Académique",
    roles: ["director", "staff"],
    requiredAnyPermissions: ["report_cards.view", "report_cards.publish"],
    mobileVisible: false,
  },
  {
    label: "Fin d’année",
    href: "/end-of-year",
    icon: CalendarCheck,
    group: "Académique",
    roles: ["director", "staff"],
    requiredPermissions: ["class_decisions.view"],
    mobileVisible: false,
    requiresEndOfYearReview: true,
  },
  {
    label: "Vue financière",
    href: FINANCE_PATHS.dashboard,
    icon: WalletCards,
    group: "Finance",
    section: "Vue d’ensemble",
    roles: ["director", "staff"],
    requiredPermissions: ["payments.view"],
    mobileVisible: true,
  },
  {
    label: "Recouvrement détaillé",
    href: FINANCE_PATHS.recovery,
    icon: HandCoins,
    group: "Finance",
    section: "Vue d’ensemble",
    roles: ["director", "staff"],
    requiredPermissions: ["payments.view"],
    mobileVisible: false,
  },
  {
    label: "Encaissements",
    href: FINANCE_PATHS.entry,
    icon: ReceiptText,
    group: "Finance",
    section: "Encaissement",
    roles: ["director", "staff"],
    requiredPermissions: ["payments.record"],
    mobileVisible: true,
  },
  {
    label: "Journal de caisse",
    href: FINANCE_PATHS.journal,
    icon: BookText,
    group: "Finance",
    section: "Encaissement",
    roles: ["director", "staff"],
    requiredPermissions: ["payments.view"],
    mobileVisible: false,
  },
  {
    label: "Historique & reçus",
    href: FINANCE_PATHS.history,
    icon: History,
    group: "Finance",
    section: "Encaissement",
    roles: ["director", "staff"],
    requiredPermissions: ["payments.view"],
    mobileVisible: false,
  },
  {
    label: "Accords & ajustements",
    href: FINANCE_PATHS.agreements,
    icon: Handshake,
    group: "Finance",
    section: "Ajustements",
    roles: ["director", "staff"],
    requiredAnyPermissions: ["tuition.view", "tuition.grant_discount", "tuition.manage_student_schedule"],
    mobileVisible: false,
  },
  {
    label: "Salaires professeurs",
    href: "/salaries",
    icon: SalaryIcon,
    group: "Finance",
    section: "Personnel",
    roles: ["director", "staff"],
    requiredPermissions: ["salary.view"],
    mobileVisible: false,
  },
  {
    label: "Abonnements parents",
    href: "/subscriptions",
    icon: Smartphone,
    group: "Abonnements",
    roles: ["director", "staff"],
    requiredPermissions: ["subscriptions.view"],
    mobileVisible: false,
    matchExact: true,
  },
  {
    label: "Revenus abonnements",
    href: "/subscriptions/revenue",
    icon: TrendingUp,
    group: "Abonnements",
    roles: ["director", "staff"],
    requiredPermissions: ["subscriptions.revenue"],
    mobileVisible: false,
  },
  {
    label: "Paramètres",
    href: "/settings",
    icon: SettingsIcon,
    group: "Administration",
    roles: ["director", "staff"],
    requiredAnyPermissions: [
      "settings.positions",
      "settings.school",
      "settings.sms_templates",
      "enrollments.view",
      "tuition.view",
      "tuition.edit",
      "tuition.manage_student_schedule",
      "payments.view",
      "risk_alerts.edit",
    ],
    mobileVisible: false,
  },
  {
    label: "Aujourd’hui",
    href: "/dashboard",
    icon: Sun,
    group: "Enseignement",
    roles: ["teacher"],
    mobileVisible: true,
  },
  {
    label: "Mes cours",
    href: "/attendance",
    icon: Presentation,
    group: "Enseignement",
    roles: ["teacher"],
    mobileVisible: true,
  },
  {
    label: "Notes",
    href: "/academic/notes",
    icon: FilePenLine,
    group: "Enseignement",
    roles: ["teacher"],
    mobileVisible: true,
  },
  {
    label: "Compte",
    href: "/account",
    icon: User,
    group: "Compte",
    roles: ["teacher"],
    mobileVisible: true,
  },
  {
    label: "Dashboard",
    href: "/admin",
    icon: AdminIcon,
    group: "Pilotage",
    roles: ["super_admin"],
    mobileVisible: true,
    matchExact: true,
  },
  {
    label: "Écoles",
    href: "/admin/schools",
    icon: Building2,
    group: "Pilotage",
    roles: ["super_admin"],
    mobileVisible: true,
  },
  {
    label: "Pilotage SMS",
    href: "/admin/sms",
    icon: MessageSquareCode,
    group: "Plateforme",
    roles: ["super_admin"],
    mobileVisible: true,
  },
  {
    label: "Revenus écoles",
    href: "/admin/revenue",
    icon: Landmark,
    group: "Plateforme",
    roles: ["super_admin"],
    mobileVisible: true,
  },
  {
    label: "Revenus SMS",
    href: "/admin/revenuSms",
    icon: Coins,
    group: "Plateforme",
    roles: ["super_admin"],
    mobileVisible: true,
  },
  {
    label: "Maintenance",
    href: "/admin/maintenance",
    icon: Settings2,
    group: "Plateforme",
    roles: ["super_admin"],
    mobileVisible: true,
  },
  {
    label: "Mon compte",
    href: "/admin/account",
    icon: UserCog,
    group: "Compte",
    roles: ["super_admin"],
    mobileVisible: false,
  },
]

export function isNavItemActive(item: NavItem, pathname: string, search: string): boolean {
  const [itemPath, itemQuery = ""] = item.href.split("?")

  if (item.excludedPaths?.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return false

  if (item.activeWhen?.(pathname, search)) return true

  if (item.activePaths) {
    return item.activePaths.includes(pathname)
  }

  if (itemQuery) {
    const expectedParams = new URLSearchParams(itemQuery)
    const currentParams = new URLSearchParams(search)
    return pathname === itemPath && [...expectedParams].every(([key, value]) => currentParams.get(key) === value)
  }

  if (item.matchExact) {
    return pathname === itemPath
  }

  return pathname === itemPath || pathname.startsWith(`${itemPath}/`)
}

const hasPermissions = (
  item: NavItem,
  permissionsSet: ReadonlySet<PermissionKey>
): boolean => {
  if (item.requiredPermissions && item.requiredPermissions.length > 0) {
    const hasAll = item.requiredPermissions.every((permission) => permissionsSet.has(permission))
    if (!hasAll) {
      return false
    }
  }

  if (item.requiredAnyPermissions && item.requiredAnyPermissions.length > 0) {
    const hasOne = item.requiredAnyPermissions.some((permission) => permissionsSet.has(permission))
    if (!hasOne) {
      return false
    }
  }

  return true
}

export function getNavItemsByRole(
  role: AuthRole | undefined,
  permissions: PermissionKey[] = [],
  studentPluralLabel?: string,
): NavItem[] {
  if (!role) {
    return []
  }

  const roleItems = NAV_ITEMS.filter((item) => item.roles.includes(role))
  const withStudentLabel = (items: NavItem[]) => items.map((item) =>
    item.href === "/students" && studentPluralLabel ? { ...item, label: studentPluralLabel } : item
  )
  if (role === "director" || role === "super_admin") {
    return withStudentLabel(roleItems)
  }

  if (!isStaffRole(role) && role !== "teacher") {
    return withStudentLabel(roleItems)
  }

  const permissionsSet = new Set<PermissionKey>(permissions)
  return withStudentLabel(roleItems.filter((item) => hasPermissions(item, permissionsSet)))
}

export function filterNavItemsByFeatures(
  items: NavItem[],
  features: { subscriptionsEnabled: boolean; endOfYearReviewVisible: boolean },
): NavItem[] {
  return items.filter((item) => {
    if (item.href === "/subscriptions" || item.href === "/subscriptions/revenue") {
      return features.subscriptionsEnabled
    }
    if (item.requiresEndOfYearReview) {
      return features.endOfYearReviewVisible
    }
    return true
  })
}

export type NavBlock = { section?: string; items: NavItem[] }

/** Regroupe les entrées consécutives d'un groupe par sous-groupe (`section`), dans l'ordre du menu. */
export function toNavBlocks(items: NavItem[]): NavBlock[] {
  return items.reduce<NavBlock[]>((blocks, item) => {
    const last = blocks[blocks.length - 1]
    if (last && last.section === item.section) last.items.push(item)
    else blocks.push({ section: item.section, items: [item] })
    return blocks
  }, [])
}
