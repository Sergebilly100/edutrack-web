import { getMyPermissions } from "@/modules/auth/auth.api"
import type { PermissionKey } from "@/shared/store/auth.store"
import { useAuthStore } from "@/shared/store/auth.store"
import { axiosErrorOf } from "@/shared/api/api-error"

const isNetworkUnavailable = (error: unknown): boolean => {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return true
  }

  // L'erreur d'apiClient est une ApiError : l'erreur axios d'origine est dans `cause`.
  const original = axiosErrorOf(error)
  return original !== null && !original.response
}

export function usePermissions() {
  const setPermissions = useAuthStore((state) => state.setPermissions)
  const permissions = useAuthStore((state) => state.permissions)

  const hasPermission = (key: PermissionKey): boolean => (permissions ?? []).includes(key)

  const refreshPermissions = async (): Promise<void> => {
    try {
      const permissions = await getMyPermissions()
      setPermissions(permissions)
    } catch (error) {
      if (!isNetworkUnavailable(error)) {
        setPermissions([])
      }
    }
  }

  return { hasPermission, refreshPermissions }
}
