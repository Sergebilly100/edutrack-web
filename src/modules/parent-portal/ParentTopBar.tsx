import { ChevronDown, GraduationCap } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import ParentNotificationsPanel from "@/modules/parent-portal/ParentNotificationsPanel"
import { getInitials } from "@/shared/utils/avatar"

type ParentTopBarProps = {
  name: string
  /** Faux tant que le mot de passe provisoire n'est pas changé : pas de notifications avant. */
  showBell: boolean
  onOpenMenu: () => void
}

/**
 * En-tête du portail parent (fond clair, sans bandeau) : logo IvoirEdu à gauche,
 * cloche et bouton profil à droite. Le nom du parent n'y figure pas : il est dans le menu profil.
 */
export function ParentTopBar({ name, showBell, onOpenMenu }: ParentTopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-background">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-5 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-primary text-primary-foreground" aria-hidden="true">
              <img src="/logo.png" alt="logo-ivoiredu" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-section font-extrabold leading-tight">IvoirEdu</p>
            <p className="truncate text-sm leading-tight text-muted-foreground">Parent</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {showBell ? <span data-tour="parent-bell" className="flex"><ParentNotificationsPanel /></span> : null}
          <Button
            type="button"
            variant="ghost"
            aria-label="Ouvrir le menu du profil"
            aria-haspopup="dialog"
            className="h-11 gap-1 rounded-full border border-border bg-card pl-1.5 pr-3 shadow-none hover:translate-y-0 hover:bg-card"
            onClick={onOpenMenu}
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary text-xs font-extrabold text-primary-foreground">{getInitials(name)}</AvatarFallback>
            </Avatar>
            <ChevronDown className="!size-4 text-muted-foreground" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </header>
  )
}
