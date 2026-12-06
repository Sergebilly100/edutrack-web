import { useQuery } from "@tanstack/react-query"

import { useStudentLabels, type StudentLabels } from "@/shared/hooks/useStudentLabel"
import { useAuthStore } from "@/shared/store/auth.store"
import { describeActionItem } from "./dashboard-action-notifications"
import { getDashboardActionItems, type DashboardActionItem } from "./dashboard.api"
import { fetchLessonLogLateBadge } from "@/modules/lesson-log/lesson-log.api"

/** Entrée de menu du cahier de textes : sa pastille compte les séances en retard. */
export const LESSON_LOG_HREF = "/academic/cahier-de-textes"

/**
 * Page (entrée du menu) et onglet des paramètres où traiter chaque type d'action.
 * Les validations et décisions de conduite ont déjà leur propre pastille dans le menu : non listées ici.
 */
export const STRUCTURE_HREF = "/academic"
export const ACTION_BADGE_TARGETS: Record<string, { href: string; settingsTab?: string; pageTab?: string }> = {
  config_active_year: { href: STRUCTURE_HREF, pageTab: "/academic/school-years" },
  config_grading_periods: { href: STRUCTURE_HREF, pageTab: "/academic/school-years" },
  config_calendar_dates: { href: STRUCTURE_HREF, pageTab: "/academic/school-years" },
  config_levels: { href: STRUCTURE_HREF, pageTab: "/academic/levels" },
  config_subjects: { href: STRUCTURE_HREF, pageTab: "/academic/subjects" },
  config_rooms: { href: "/rooms" },
  config_schedule: { href: "/schedule" },
  config_teachers: { href: "/teachers" },
  config_staff_accounts: { href: "/settings", settingsTab: "personnel" },
  config_classes: { href: STRUCTURE_HREF, pageTab: "/academic/classes" },
  config_teaching_assignments: { href: "/teachers" },
  config_teacher_credentials: { href: "/teachers" },
  config_school_info: { href: "/settings", settingsTab: "general" },
  config_document_identity: { href: "/settings", settingsTab: "general" },
  config_required_documents: { href: "/settings", settingsTab: "scolarite" },
  config_fees: { href: "/settings", settingsTab: "finance" },
  config_parent_alerts: { href: "/settings", settingsTab: "finance" },
  config_reminder_rules: { href: "/settings", settingsTab: "relances" },
  config_risk_rules: { href: "/settings", settingsTab: "risques" },
  salary_pending: { href: "/salaries" },
  commission_overdue: { href: "/subscriptions/revenue" },
  report_cards_blocked: { href: "/academic/report-cards" },
  report_card_claim_action: { href: "/academic/report-card-claims" },
  room_qr_regenerate: { href: "/rooms" },
}

export type ActionBadges = {
  byHref: Record<string, number>
  bySettingsTab: Record<string, number>
  /** Ce qu'il faut faire derrière chaque pastille (une ligne par action), pour l'infobulle et les lecteurs d'écran. */
  detailsByHref: Record<string, string[]>
  detailsBySettingsTab: Record<string, string[]>
  /** Détails par onglet de page (route de l'onglet), pour les menus à onglets comme « Structure scolaire ». */
  detailsByPageTab: Record<string, string[]>
}

export const summarizeActionBadges = (items: ReadonlyArray<DashboardActionItem>, labels?: StudentLabels | null): ActionBadges => {
  const result: ActionBadges = { byHref: {}, bySettingsTab: {}, detailsByHref: {}, detailsBySettingsTab: {}, detailsByPageTab: {} }
  for (const item of items) {
    const target = ACTION_BADGE_TARGETS[item.type]
    if (!target) continue
    const line = describeActionItem(item, labels)
    result.byHref[target.href] = (result.byHref[target.href] ?? 0) + 1
    result.detailsByHref[target.href] = [...(result.detailsByHref[target.href] ?? []), line]
    if (target.pageTab) result.detailsByPageTab[target.pageTab] = [...(result.detailsByPageTab[target.pageTab] ?? []), line]
    if (target.settingsTab) {
      result.bySettingsTab[target.settingsTab] = (result.bySettingsTab[target.settingsTab] ?? 0) + 1
      result.detailsBySettingsTab[target.settingsTab] = [...(result.detailsBySettingsTab[target.settingsTab] ?? []), line]
    }
  }
  return result
}

const NO_BADGES: ActionBadges = { byHref: {}, bySettingsTab: {}, detailsByHref: {}, detailsBySettingsTab: {}, detailsByPageTab: {} }

/** Pastilles du menu et des onglets : dérivées de la même liste d'actions que le tableau de bord et la cloche. */
export function useActionBadges(): ActionBadges {
  const role = useAuthStore((state) => state.user?.role)
  const studentLabels = useStudentLabels()
  const query = useQuery({
    queryKey: ["dashboard", "action-items"],
    queryFn: () => getDashboardActionItems(),
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    enabled: role === "director",
  })
  const canViewLessonLog = useAuthStore((state) => (state.permissions ?? []).includes("cahier_textes.consulter"))
  const lessonLogQuery = useQuery({
    queryKey: ["lesson-log", "late-badge"],
    queryFn: fetchLessonLogLateBadge,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
    enabled: canViewLessonLog && (role === "director" || role === "staff"),
  })
  const badges = query.data ? summarizeActionBadges(query.data, studentLabels) : NO_BADGES
  const late = lessonLogQuery.data?.late ?? 0
  if (late === 0) return badges
  return {
    ...badges,
    byHref: { ...badges.byHref, [LESSON_LOG_HREF]: late },
    detailsByHref: { ...badges.detailsByHref, [LESSON_LOG_HREF]: [`${late} séance${late > 1 ? "s" : ""} en retard au cahier de textes`] },
  }
}
