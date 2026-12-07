import { Fragment, type ReactNode } from "react"
import { CircleAlert, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

/**
 * Panneau du bas des notes spontanées : en-tête fixe, corps qui défile, pied fixe.
 * `form-screen` donne la police, les rayons (20 px / 14 px) et le fond des écrans de saisie refondus.
 * Écran bas (clavier ouvert) : en-tête et pied se resserrent pour laisser voir le champ saisi.
 */
export function SpontaneousSheetContent({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <SheetContent
      side="bottom"
      className="form-screen mx-auto flex h-[calc(100dvh-3.5rem)] [@media(max-height:520px)]:h-dvh w-full max-w-xl flex-col gap-0 overflow-hidden rounded-t-card p-0 sm:bottom-4 sm:h-[min(46rem,calc(100dvh-2rem))] sm:rounded-card sm:border [&>[data-sheet-close]]:hidden"
      // Pas de focus sur un champ : sur téléphone, le clavier masquerait la moitié du panneau.
      onOpenAutoFocus={(event) => {
        event.preventDefault()
        ;(event.currentTarget as HTMLElement | null)?.focus()
      }}
    >
      <SheetHeader className="flex-row items-start gap-3 space-y-0 border-b bg-card px-5 pb-3 pt-4 text-left [@media(max-height:520px)]:items-center [@media(max-height:520px)]:py-1.5">
        <div className="min-w-0 flex-1">
          <SheetTitle className="text-[1.375rem] font-extrabold leading-8 tracking-tight">{title}</SheetTitle>
          <SheetDescription className="[@media(max-height:520px)]:sr-only">
            {/* Chaque partie reste d'un seul tenant : l'horaire ne se coupe pas en deux. */}
            {subtitle.split(" · ").map((part, index) => (
              <Fragment key={`${index}-${part}`}>{index ? " · " : null}<span className="inline-block">{part}</span></Fragment>
            ))}
          </SheetDescription>
        </div>
        <SheetClose asChild>
          <Button type="button" variant="ghost" aria-label="Fermer" className="h-[3.25rem] w-[3.25rem] shrink-0 rounded-field bg-muted p-0 [@media(max-height:520px)]:h-11 [@media(max-height:520px)]:w-11">
            <X className="!size-5" aria-hidden="true" />
          </Button>
        </SheetClose>
      </SheetHeader>
      {children}
    </SheetContent>
  )
}

export function SheetScrollArea({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">{children}</div>
}

export function SheetFooterBar({ children }: { children: ReactNode }) {
  return <div className="space-y-2 border-t bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 [@media(max-height:520px)]:space-y-1 [@media(max-height:520px)]:pb-1.5 [@media(max-height:520px)]:pt-1.5">{children}</div>
}

export const primaryActionClass = "h-auto min-h-[3.25rem] w-full whitespace-normal rounded-field text-base font-bold [@media(max-height:520px)]:min-h-[2.75rem]"

/** Rappel de ce qui va être enregistré, ou raison pour laquelle le bouton est grisé. */
export function FooterHint({ reason, reminder }: { reason: string | null; reminder: string }) {
  return (
    <p
      data-testid="spontaneous-summary"
      aria-live="polite"
      className={reason ? "text-center text-sm font-bold text-warning-strong" : "truncate text-center text-sm text-muted-foreground"}
    >
      {reason ?? reminder}
    </p>
  )
}

export function SendError({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-field bg-danger-soft p-3 text-sm font-bold text-danger-strong">
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </p>
  )
}
