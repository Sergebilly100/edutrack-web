import { CalendarDays, CalendarX2, Home, ScrollText, UserCircle2, type LucideIcon } from "lucide-react"
import { Link, useLocation } from "react-router-dom"

import { cn } from "@/lib/utils"

type ParentTab = {
  href: string
  label: string
  icon: LucideIcon
  /** Pages rattachées à l'onglet (la scolarité relève de l'accueil, les bulletins des notes). */
  related?: string[]
}

export const PARENT_TABS: ParentTab[] = [
  { href: "/parent/dashboard", label: "Accueil", icon: Home, related: ["/parent/payments", "/parent/cahier-de-textes"] },
  { href: "/parent/absences", label: "Absences", icon: CalendarX2 },
  { href: "/parent/schedule", label: "EDT", icon: CalendarDays },
  { href: "/parent/grades", label: "Notes", icon: ScrollText, related: ["/parent/report-cards"] },
  { href: "/parent/account", label: "Compte", icon: UserCircle2 },
]

const isUnder = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`)

export const isParentTabActive = (tab: ParentTab, pathname: string): boolean =>
  [tab.href, ...(tab.related ?? [])].some((href) => isUnder(pathname, href))

/**
 * Navigation basse : pilule bleue flottante. L'onglet actif devient une pastille blanche avec son libellé ;
 * les autres sont des icônes dont le libellé reste lisible par les lecteurs d'écran.
 */
export function ParentBottomNav() {
  const { pathname } = useLocation()

  return (
    <nav
      data-tour="parent-nav"
      aria-label="Navigation principale"
      className="fixed inset-x-5 bottom-[max(env(safe-area-inset-bottom),0.4rem)] z-40 mx-auto max-w-2xl"
    >
      <ul className="flex h-16 items-center justify-between rounded-nav bg-band px-3 text-band-foreground shadow-nav">
        {PARENT_TABS.map((tab) => {
          const Icon = tab.icon
          const active = isParentTabActive(tab, pathname)
          return (
            <li key={tab.href}>
              <Link
                to={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-12 min-w-12 items-center justify-center gap-2 rounded-full px-3 text-sm font-extrabold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-band-foreground",
                  active ? "bg-card px-4 text-brand-strong" : "text-band-foreground hover:bg-white/10"
                )}
              >
                <Icon className="h-6 w-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className={active ? undefined : "sr-only"}>{tab.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
