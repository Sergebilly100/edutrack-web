import { Fragment, useEffect, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  HelpCircle,
  ChevronDown,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  UserCircle,
  Sun,
} from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { logout as logoutApi } from "@/modules/auth/auth.api"
import { getSmsFeatureSettings } from "@/modules/subscriptions/subscriptions.api"
import { getPendingValidationCount } from "@/modules/validations/validations.api"
import { useActionBadges } from "@/modules/dashboard/action-badges"
import { ActionBadge, actionBadgeId } from "@/shared/components/ActionBadge"
import { fetchConductDecisionWorkspace } from "@/modules/academic/academic.api"
import { getConductReminderCount, getOpenConductScopes } from "@/modules/academic/conduct-navigation"
import { useEndOfYearReviewStatus } from "@/modules/class-decisions/useEndOfYearReviewStatus"
import { ADMIN_LOGIN_PATH, SCHOOL_LOGIN_PATH } from "@/shared/lib/login-path"
import { LogoutOfflineGuardDialog } from "@/shared/components/LogoutOfflineGuardDialog"
import { OfflineQueueBadge } from "@/shared/components/OfflineQueueBadge"
import { NotificationButton } from "@/shared/components/layout/NotificationButton"
import { filterNavItemsByFeatures, getNavItemsByRole, isNavItemActive, navItemHrefs, type NavItem } from "@/shared/components/layout/nav-items"
import { useTheme } from "@/shared/hooks/useTheme"
import {
  useLogoutWithOfflineGuard,
  type LogoutExecutorOptions,
} from "@/shared/hooks/useLogoutWithOfflineGuard"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { getUserRoleLabel } from "@/shared/lib/user-role-label"
import { isStaffRole } from "@/shared/store/auth.store"
import { useAuthStore } from "@/shared/store/auth.store"
import { useSidebarStore } from "@/shared/store/sidebar.store"
import { useAutoCollapseSidebar } from "@/shared/components/layout/useAutoCollapseSidebar"

function NavItemComponent({
  item,
  collapsed,
  badgeCount,
  badgeDetails,
}: {
  item: ReturnType<typeof getNavItemsByRole>[number]
  collapsed: boolean
  badgeCount?: number
  badgeDetails?: string[]
}) {
  const location = useLocation()
  const isActive = isNavItemActive(item, location.pathname, location.search)

  const closeMobileDrawer = useSidebarStore((state) => state.setMobileOpen)
  const linkContent = (
    <Link
      to={item.href}
      // Sur mobile, le tiroir se ferme au changement de page ; toucher le lien de la page déjà ouverte
      // (même adresse) ne change rien : on le ferme donc aussi au clic (défaut du 05/12).
      onClick={() => closeMobileDrawer(false)}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 min-h-[38px] text-sm font-medium",
        "transition-[background-color,color,box-shadow,transform] duration-150 ease-out-quint hover:bg-accent hover:text-accent-foreground active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100",
        isActive && "bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] ring-1 ring-[var(--nav-active-border)]",
        collapsed && "justify-center px-0 w-11"
      )}
    >
      <item.icon className="w-[18px] h-[18px] shrink-0" />
      <span
        className={cn(
          "overflow-hidden whitespace-nowrap transition-all duration-200",
          collapsed ? "w-0 opacity-0" : "w-auto opacity-100"
        )}
      >
        {item.label}
      </span>
      {!collapsed ? (
        <ActionBadge
          count={badgeCount}
          details={badgeDetails}
          label={item.href === "/academic/conduct" && badgeCount ? `${badgeCount} décision${badgeCount > 1 ? "s" : ""} de conduite à finaliser` : undefined}
          className="ml-auto"
        />
      ) : null}
    </Link>
  )

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    )
  }

  return linkContent
}

function SidebarContent({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const clearSession = useAuthStore((state) => state.logout)
  const permissions = useAuthStore((state) => state.permissions)
  const toggleCollapsed = useSidebarStore((state) => state.toggleCollapsed)
  const togglePinned = useSidebarStore((state) => state.togglePinned)
  const pinned = useSidebarStore((state) => state.pinned)
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen)
  const { theme, setTheme, resolvedTheme } = useTheme()
  const studentLabels = useStudentLabels()

  const role = user?.role
  const smsFeatureQuery = useQuery({
    queryKey: ["subscriptions", "feature-settings", "sidebar"],
    queryFn: getSmsFeatureSettings,
    staleTime: 60_000,
    enabled: role === "director" || isStaffRole(role),
  })
  const subscriptionsEnabled = smsFeatureQuery.data?.monetize_parent_alerts === true
  const validationCountQuery = useQuery({
    queryKey: ["validations", "pending", "count", "sidebar"],
    queryFn: getPendingValidationCount,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    // Sans validations.view l'API répond 403 : la pastille n'a pas lieu d'être.
    enabled: role === "director" || (isStaffRole(role) && permissions.includes("validations.view")),
  })
  const endOfYearStatusQuery = useEndOfYearReviewStatus()
  const conductQuery = useQuery({
    queryKey: ["conduct", "decision-workspace"],
    queryFn: fetchConductDecisionWorkspace,
    refetchInterval: 60_000,
    enabled: role === "director" || isStaffRole(role),
  })
  const openConductScopes = getOpenConductScopes(conductQuery.data)
  const conductReminderCount = getConductReminderCount(conductQuery.data)
  const actionBadges = useActionBadges()
  const badgeDetailsFor = (href: string): string[] | undefined => {
    if (href === "/validations") {
      const total = validationCountQuery.data?.total
      return total ? [`${total} décision${total > 1 ? "s" : ""} à prendre sur les pointages`] : undefined
    }
    if (href === "/academic/conduct") {
      return conductReminderCount ? [`${conductReminderCount} décision${conductReminderCount > 1 ? "s" : ""} de conduite à finaliser`] : undefined
    }
    return actionBadges.detailsByHref[href]
  }
  const badgeCountFor = (href: string): number | undefined =>
    href === "/validations" ? validationCountQuery.data?.total
      : href === "/academic/conduct" ? conductReminderCount
        : actionBadges.byHref[href]
  // Une entrée à plusieurs vues porte les pastilles de toutes ses vues.
  const itemBadgeCount = (item: NavItem): number | undefined => {
    const total = navItemHrefs(item).reduce((sum, href) => sum + (badgeCountFor(href) ?? 0), 0)
    return total > 0 ? total : undefined
  }
  const itemBadgeDetails = (item: NavItem): string[] | undefined => {
    const details = navItemHrefs(item).flatMap((href) => badgeDetailsFor(href) ?? [])
    return details.length > 0 ? details : undefined
  }
  const visibleItems = filterNavItemsByFeatures(
    getNavItemsByRole(role, permissions, studentLabels.plural),
    {
      subscriptionsEnabled,
      endOfYearReviewVisible: endOfYearStatusQuery.data?.visible === true,
    },
  ).filter((item) => item.href !== "/academic/conduct" || openConductScopes.length > 0)
  const navigationGroups = visibleItems.reduce<Array<{ label: string; items: typeof visibleItems }>>(
    (groups, item) => {
      const current = groups[groups.length - 1]
      if (current?.label === item.group) {
        current.items.push(item)
      } else {
        groups.push({ label: item.group, items: [item] })
      }
      return groups
    },
    [],
  )
  const activeGroup = navigationGroups.find((group) =>
    group.items.some((item) => isNavItemActive(item, location.pathname, location.search)),
  )?.label
  const expandedGroup = useSidebarStore((state) => state.expandedGroup)
  const setExpandedGroup = useSidebarStore((state) => state.setExpandedGroup)

  const toggleGroup = (groupLabel: string) => {
    if (groupLabel === activeGroup) return
    setExpandedGroup(expandedGroup === groupLabel ? null : groupLabel)
  }

  const openCollapsedGroup = (groupLabel: string) => {
    setExpandedGroup(groupLabel)
    toggleCollapsed()
  }

  const handleTogglePinned = () => {
    if (!pinned && collapsed) {
      toggleCollapsed()
    }
    togglePinned()
  }

  const handleToggleCollapsed = () => {
    if (pinned) {
      return
    }
    toggleCollapsed()
  }

  const performLogout = async ({ keepOfflineQueue }: LogoutExecutorOptions): Promise<void> => {
    // Le portail est déterminé AVANT la purge du store (le rôle disparaît avec lui).
    const loginPath = role === "super_admin" ? ADMIN_LOGIN_PATH : SCHOOL_LOGIN_PATH
    try {
      await logoutApi()
    } finally {
      // Le tiroir mobile reste sinon « ouvert » dans le store et se rouvrirait à la reconnexion.
      setMobileOpen(false)
      clearSession({ keepOfflineQueue })
      queryClient.clear()
      navigate(loginPath, { replace: true })
    }
  }

  const { confirmOpen, setConfirmOpen, pendingCount, requestLogout, confirmLogout } =
    // Toujours confirmée, comme dans les espaces professeur et parent (audit UI du 06/12, 3.9).
    useLogoutWithOfflineGuard((options) => void performLogout(options), { alwaysConfirm: true })

  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className={cn("flex items-center min-h-[52px] mb-1", collapsed ? "justify-center flex-col gap-1" : "justify-between px-1")}>
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1a56db] shadow-sm">
              <img src="/logo.png" alt="logo-ivoiredu" />
            </div>
            <span className="truncate text-lg font-bold tracking-tight text-foreground">IvoirEdu</span>
            
          </div>
        )}
        <div className="flex items-center gap-1">
          {!collapsed && (
            <Button variant="ghost" size="icon"
              type="button"
              onClick={handleTogglePinned}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out-quint hover:bg-accent active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 hover:translate-y-0"
              aria-label={pinned ? "Désépingler" : "Épingler"}
            >
              {pinned ? <Pin className="w-4 h-4 text-primary" /> : <PinOff className="w-4 h-4 text-muted-foreground" />}
            </Button>
          )}
          <Button variant="ghost" size="icon"
            type="button"
            onClick={handleToggleCollapsed}
            className={cn(
              "hidden lg:flex h-8 w-8 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out-quint active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100",
              pinned ? "text-muted-foreground/60" : "hover:bg-accent", "hover:translate-y-0 disabled:opacity-100")}
            aria-label={collapsed ? "Ouvrir" : "Réduire"}
            disabled={pinned}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {collapsed ? (
        <nav aria-label="Groupes de navigation" className="flex min-w-0 flex-1 flex-col items-center gap-2">
          {navigationGroups.map((group) => {
            const Icon = group.items[0]?.icon
            const isGroupActive = group.label === activeGroup
            const groupBadgeCount = group.items.reduce((total, item) => total + (itemBadgeCount(item) ?? 0), 0)

            if (!Icon) return null

            return (
              <Tooltip key={group.label}>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => openCollapsedGroup(group.label)}
                    className={cn(
                      "relative h-12 w-12 rounded-lg p-0",
                      isGroupActive
                        ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] ring-1 ring-[var(--nav-active-border)]"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    )}
                    aria-label={`Ouvrir ${group.label}`}
                  >
                    <Icon className="h-5 w-5" />
                    {groupBadgeCount && groupBadgeCount > 0 ? (
                      <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-amber-700 px-1 text-xs font-semibold text-white">
                        {groupBadgeCount}
                      </span>
                    ) : null}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">{group.label}</TooltipContent>
              </Tooltip>
            )
          })}
        </nav>
      ) : (
        <nav aria-label="Navigation principale" className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-1">
          {navigationGroups.map((group) => (
            <Collapsible
              key={group.label}
              open={group.label === expandedGroup || group.label === activeGroup}
              onOpenChange={() => toggleGroup(group.label)}
              className="space-y-0.5"
            >
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-describedby={group.label !== expandedGroup && group.label !== activeGroup
                    && group.items.some((item) => (itemBadgeCount(item) ?? 0) > 0)
                    ? actionBadgeId("group", group.label) : undefined}
                  className="flex min-h-12 w-full items-center justify-between rounded-lg px-3 text-left text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <span className="flex items-center gap-2">
                    {group.label}
                    {group.label !== expandedGroup && group.label !== activeGroup
                      ? <ActionBadge describedById={actionBadgeId("group", group.label)} count={group.items.reduce((total, item) => total + (itemBadgeCount(item) ?? 0), 0)} details={group.items.flatMap((item) => itemBadgeDetails(item) ?? [])} />
                      : null}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-150 data-[state=open]:rotate-180" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-0.5">
                {group.items.map((item) => (
                  <NavItemComponent
                    key={item.href}
                    item={item}
                    collapsed={false}
                    badgeCount={itemBadgeCount(item)}
                    badgeDetails={itemBadgeDetails(item)}
                  />
                ))}
              </CollapsibleContent>
            </Collapsible>
          ))}
        </nav>
      )}

      {!collapsed && (
        <div className="space-y-1">
          <div className="flex justify-end px-2 pb-1">
            <OfflineQueueBadge />
          </div>
          {user?.role === "director" && location.pathname !== "/dashboard" ? (
            <div className="flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-accent">
              <span className="text-xs font-medium text-muted-foreground">Notifications</span>
              <NotificationButton />
            </div>
          ) : null}

          <div className="flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-accent !mt-0">
            <span className="text-xs font-medium text-muted-foreground">Thème</span>
            <div className="flex gap-0.5">
              {([
                { value: "light", label: "Thème clair", icon: Sun },
                { value: "dark", label: "Thème sombre", icon: Moon },
                { value: "system", label: "Thème de l’appareil", icon: Monitor },
              ] as const).map(({ value, label, icon: Icon }) => (
                <Button variant="ghost" size="icon"
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-md transition-[background-color,color,box-shadow,transform] duration-150 ease-out-quint active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100",
                    theme === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground", "hover:translate-y-0 [&_svg]:size-3.5")}
                  aria-label={label}
                  aria-pressed={theme === value}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {collapsed && (
        <div className="space-y-1">
          {user?.role === "director" && location.pathname !== "/dashboard" ? <NotificationButton className="mx-auto" /> : null}
          <Button variant="ghost" size="icon"
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out-quint hover:bg-accent active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 hover:translate-y-0"
            aria-label="Changer le thème"
          >
            {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      )}

      {/* Menu non modal (audit UI du 06/12, 1.1) : dans le tiroir mobile, deux couches Radix modales
          (tiroir + menu en animation de sortie) démontées ensemble par la navigation vers /login laissaient
          `pointer-events: none` sur <body>. Le tiroir bloque déjà l'arrière-plan à lui seul. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost"
            type="button"
            className={cn(
              "mt-auto flex w-full items-center gap-3 rounded-lg p-2",
              "cursor-pointer border-t pt-3 transition-[background-color,color,transform] duration-150 ease-out-quint hover:bg-accent active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100",
              "hover:translate-y-0 h-auto justify-start font-normal", collapsed && "justify-center")}
          >
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarImage src={user?.profilePhotoUrl ?? undefined} alt={user?.name ?? "Utilisateur"} />
              <AvatarFallback className="text-xs">{user?.name?.slice(0, 2).toUpperCase() ?? "U"}</AvatarFallback>
            </Avatar>
            <div
              className={cn(
                "overflow-hidden text-left transition-all duration-200 min-w-0",
                collapsed ? "w-0 opacity-0" : "w-auto opacity-100"
              )}
            >
              <p className="truncate text-sm font-medium leading-none">{user?.name}</p>
              <p className="truncate text-xs text-muted-foreground">{getUserRoleLabel(user)}</p>
            </div>
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent side="top" align="start" className="mb-1 w-52">
          <DropdownMenuItem onClick={() => navigate("/account")}>
            <UserCircle className="mr-2 h-4 w-4" />
            Mon compte
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate("/aide")}>
            <HelpCircle className="mr-2 h-4 w-4" />
            Aide
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={requestLogout}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <LogoutOfflineGuardDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        pendingCount={pendingCount}
        onConfirm={confirmLogout}
      />
    </div>
  )
}

export function DesktopSidebar() {
  const collapsed = useSidebarStore((state) => state.collapsed)
  const pinned = useSidebarStore((state) => state.pinned)
  const effectiveCollapsed = pinned ? false : collapsed
  useAutoCollapseSidebar()

  return (
    <aside
      className={cn(
        "hidden lg:flex flex-col border-r bg-[hsl(var(--sidebar-bg))] shrink-0 h-screen sticky top-0",
        "transition-[width] duration-200 ease-out-expo motion-reduce:transition-none",
        effectiveCollapsed ? "w-[56px]" : "w-[275px]"
      )}
    >
      <SidebarContent collapsed={effectiveCollapsed} />
    </aside>
  )
}

export function MobileSidebar() {
  const mobileOpen = useSidebarStore((state) => state.mobileOpen)
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen)
  const location = useLocation()

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname, setMobileOpen])

  return (
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent side="left" className="w-[280px] bg-[hsl(var(--sidebar-bg))] p-0">
        <div className="sr-only">
          <SheetTitle>Navigation principale</SheetTitle>
        </div>
        <SidebarContent collapsed={false} />
      </SheetContent>
    </Sheet>
  )
}

export function MobileMenuButton() {
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen)

  return (
    <Button variant="ghost" size="icon"
      type="button"
      onClick={() => setMobileOpen(true)}
      className="flex h-9 w-9 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out-quint hover:bg-accent active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 hover:translate-y-0 [&_svg]:size-5"
      aria-label="Ouvrir le menu de navigation"
    >
      <Menu className="w-5 h-5" />
    </Button>
  )
}

export const Sidebar = DesktopSidebar
