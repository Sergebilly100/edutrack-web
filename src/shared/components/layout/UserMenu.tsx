import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { HelpCircle } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { logout } from "@/modules/auth/auth.api"
import { cn } from "@/lib/utils"
import { ADMIN_LOGIN_PATH, SCHOOL_LOGIN_PATH } from "@/shared/lib/login-path"
import { LogoutIcon, UserIcon } from "@/shared/components/icons"
import { LogoutOfflineGuardDialog } from "@/shared/components/LogoutOfflineGuardDialog"
import {
  useLogoutWithOfflineGuard,
  type LogoutExecutorOptions,
} from "@/shared/hooks/useLogoutWithOfflineGuard"
import { getAvatarColor, getInitials } from "@/shared/utils/avatar"
import { getUserRoleLabel } from "@/shared/lib/user-role-label"
import { useAuthStore } from "@/shared/store/auth.store"
import { Button } from "@/components/ui/button"

interface UserMenuProps {
  collapsed?: boolean
}


export function UserMenu({ collapsed = false }: UserMenuProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const logoutStore = useAuthStore((state) => state.logout)

  const userName = user?.name ?? "Utilisateur"
  const userRole = getUserRoleLabel(user)

  const avatarStyle = useMemo(
    () => ({
      backgroundColor: getAvatarColor(userName),
      color: "hsl(var(--foreground))",
    }),
    [userName]
  )

  const performLogout = async ({ keepOfflineQueue }: LogoutExecutorOptions) => {
    const loginPath = user?.role === "super_admin" ? ADMIN_LOGIN_PATH : SCHOOL_LOGIN_PATH
    try {
      await logout()
    } finally {
      logoutStore({ keepOfflineQueue })
      queryClient.clear()
      navigate(loginPath, { replace: true })
    }
  }

  const { confirmOpen, setConfirmOpen, pendingCount, requestLogout, confirmLogout } =
    useLogoutWithOfflineGuard((options) => void performLogout(options))

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost"
          type="button"
          className={cn(
            "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted",
            "h-auto justify-start font-normal hover:translate-y-0",
            collapsed ? "justify-center px-0" : ""
          )}
          aria-label="Ouvrir le menu utilisateur"
        >
          <Avatar className="h-9 w-9">
            <AvatarImage src={user?.profilePhotoUrl ?? undefined} alt={userName} />
            <AvatarFallback style={avatarStyle} className="text-xs font-semibold">
              {getInitials(userName)}
            </AvatarFallback>
          </Avatar>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{userName}</p>
              <p className="truncate text-xs text-muted-foreground">{userRole}</p>
            </div>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => navigate(user?.role === "super_admin" ? "/admin/account" : "/account")}>
          <UserIcon className="h-4 w-4" />
          <span>Mon compte</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/aide")}>
          <HelpCircle className="h-4 w-4" />
          <span>Aide</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={requestLogout}>
          <LogoutIcon className="h-4 w-4" />
          <span>Se déconnecter</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <LogoutOfflineGuardDialog
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      pendingCount={pendingCount}
      onConfirm={confirmLogout}
    />
    </>
  )
}
