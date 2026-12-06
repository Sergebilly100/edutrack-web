import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"

import { fetchConductDecisionWorkspace } from "@/modules/academic/academic.api"
import { getOpenConductScopes } from "@/modules/academic/conduct-navigation"
import { getMyPermissions } from "@/modules/auth/auth.api"
import { getEndOfYearReviewStatus } from "@/modules/class-decisions/class-decisions.api"
import { END_OF_YEAR_REVIEW_STATUS_KEY } from "@/modules/class-decisions/useEndOfYearReviewStatus"
import { getSmsFeatureSettings } from "@/modules/subscriptions/subscriptions.api"
import { filterNavItemsByFeatures, getNavItemsByRole } from "@/shared/components/layout/nav-items"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useAuthStore, type PermissionKey } from "@/shared/store/auth.store"
import { describeStaffWindows, type StaffWindow } from "./staff-windows"

export type StaffAccess =
  | { state: "loading" }
  | { state: "error"; retry: () => void; isRetrying: boolean }
  | { state: "ready"; windows: StaffWindow[] }

/**
 * Fonctions actives d'un membre du personnel, avec les mêmes règles que le menu : ses droits, puis
 * ce qui est réellement ouvert dans l'école (abonnements, fin d'année, revue de conduite). Le poste
 * ne compte pas. Les droits sont lus au serveur : un échec n'est jamais présenté comme « aucun accès ».
 */
export function useStaffAccess(): StaffAccess {
  const userId = useAuthStore((state) => state.user?.id)
  const setPermissions = useAuthStore((state) => state.setPermissions)
  const studentLabels = useStudentLabels()
  const permissionsQuery = useQuery({
    queryKey: ["welcome", "permissions", userId],
    queryFn: () => getMyPermissions(),
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
  })
  const permissions = permissionsQuery.data
  const has = (key: PermissionKey) => permissions?.includes(key) === true
  const subscriptionsQuery = useQuery({
    queryKey: ["subscriptions", "feature-settings", "welcome"],
    queryFn: () => getSmsFeatureSettings(),
    retry: false,
    enabled: has("subscriptions.view") || has("subscriptions.revenue"),
  })
  const endOfYearQuery = useQuery({
    queryKey: END_OF_YEAR_REVIEW_STATUS_KEY,
    queryFn: () => getEndOfYearReviewStatus(),
    retry: false,
    enabled: has("class_decisions.view"),
  })

  const conductQuery = useQuery({
    queryKey: ["conduct", "decision-workspace"],
    queryFn: () => fetchConductDecisionWorkspace(),
    retry: false,
    enabled: has("conduct.finalize"),
  })

  useEffect(() => {
    if (permissions) setPermissions(permissions)
  }, [permissions, setPermissions])

  if (!permissions) {
    if (permissionsQuery.isError) {
      return { state: "error", retry: () => void permissionsQuery.refetch(), isRetrying: permissionsQuery.isFetching }
    }
    return { state: "loading" }
  }
  if (subscriptionsQuery.isLoading || endOfYearQuery.isLoading || conductQuery.isLoading) return { state: "loading" }

  const isConductOpen = getOpenConductScopes(conductQuery.data).length > 0
  const items = filterNavItemsByFeatures(getNavItemsByRole("staff", permissions, studentLabels.plural), {
    subscriptionsEnabled: subscriptionsQuery.data?.monetize_parent_alerts === true,
    endOfYearReviewVisible: endOfYearQuery.data?.visible === true,
  }).filter((item) => item.href !== "/academic/conduct" || isConductOpen)
  return { state: "ready", windows: describeStaffWindows(items, permissions, studentLabels) }
}
