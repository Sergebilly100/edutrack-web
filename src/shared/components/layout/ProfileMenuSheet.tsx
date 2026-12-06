import { useId } from "react"
import { ChevronRight, CircleHelp, LogOut, Moon, Presentation, Smartphone, Sun } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { useTheme } from "@/shared/hooks/useTheme"
import { getInitials } from "@/shared/utils/avatar"
import type { Theme } from "@/shared/providers/ThemeProvider"

const THEME_CHOICES: Array<{ value: Theme; label: string; icon: typeof Sun | null }> = [
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon },
  { value: "system", label: "Auto", icon: null },
]

type ProfileMenuSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  /** Sous le nom : le rôle (« Professeur · IvoirEdu », « Parent »). */
  subtitle: string
  photoUrl?: string | null
  /** Absent : la ligne « Aide et support » n'est pas affichée. */
  onHelp?: () => void
  /** Absent : la ligne « Revoir la présentation » n'est pas affichée. */
  onPresentation?: () => void
  /** Absent : la ligne « Application et notifications » n'est pas affichée. */
  onDeviceSetup?: () => void
  onLogout: () => void
}

/**
 * Panneau du bas ouvert par le bouton profil des espaces professeur et parent :
 * identité, apparence (Clair / Sombre / Auto), aide, présentation, application et notifications, déconnexion.
 */
export function ProfileMenuSheet({ open, onOpenChange, name, subtitle, photoUrl, onHelp, onPresentation, onDeviceSetup, onLogout }: ProfileMenuSheetProps) {
  const { theme, setTheme } = useTheme()
  const themeLabelId = useId()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-w-lg space-y-5 rounded-t-band border-0 px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3">
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-border" />
        <div className="flex items-center gap-3">
          <Avatar className="h-14 w-14">
            <AvatarImage src={photoUrl ?? undefined} alt="" />
            <AvatarFallback className="bg-primary text-base font-bold text-primary-foreground">{getInitials(name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <SheetTitle className="truncate text-section font-extrabold">{name}</SheetTitle>
            <SheetDescription className="text-sm">{subtitle}</SheetDescription>
          </div>
        </div>

        <div className="space-y-2">
          <p id={themeLabelId} className="text-sm font-semibold text-muted-foreground">Apparence</p>
          <div role="radiogroup" aria-labelledby={themeLabelId} className="grid grid-cols-3 gap-1 rounded-button bg-brand-tint p-1">
            {THEME_CHOICES.map(({ value, label, icon: Icon }) => {
              const selected = theme === value
              return (
                <Button
                  key={value}
                  type="button"
                  variant="ghost"
                  role="radio"
                  aria-checked={selected}
                  className={cn(
                    "min-h-12 rounded-field text-sm font-bold hover:translate-y-0",
                    selected ? "bg-card text-brand-strong shadow-soft hover:bg-card" : "text-muted-foreground hover:bg-transparent",
                  )}
                  onClick={() => setTheme(value)}
                >
                  {Icon ? <Icon aria-hidden="true" /> : null}
                  {label}
                </Button>
              )
            })}
          </div>
        </div>

        <div className="divide-y divide-border">
          {onHelp ? (
            <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-0 py-2 text-item font-semibold hover:translate-y-0 hover:bg-transparent" onClick={onHelp}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-field-disabled" aria-hidden="true"><CircleHelp className="!size-5" /></span>
              <span className="flex-1 text-left">Aide et support</span>
              <ChevronRight className="!size-5 text-muted-foreground" aria-hidden="true" />
            </Button>
          ) : null}
          {onPresentation ? (
            <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-0 py-2 text-item font-semibold hover:translate-y-0 hover:bg-transparent" onClick={onPresentation}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-field-disabled" aria-hidden="true"><Presentation className="!size-5" /></span>
              <span className="flex-1 text-left">Revoir la présentation</span>
              <ChevronRight className="!size-5 text-muted-foreground" aria-hidden="true" />
            </Button>
          ) : null}
          {onDeviceSetup ? (
            <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-0 py-2 text-item font-semibold hover:translate-y-0 hover:bg-transparent" onClick={onDeviceSetup}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-field-disabled" aria-hidden="true"><Smartphone className="!size-5" /></span>
              <span className="flex-1 text-left">Application et notifications</span>
              <ChevronRight className="!size-5 text-muted-foreground" aria-hidden="true" />
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-0 py-2 text-item font-semibold text-danger-strong hover:translate-y-0 hover:bg-transparent hover:text-danger-strong" onClick={onLogout}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-danger-soft" aria-hidden="true"><LogOut className="!size-5" /></span>
            <span className="flex-1 text-left">Se déconnecter</span>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
