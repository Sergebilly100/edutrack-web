import { useLayoutEffect } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { TOUCH_BUTTON } from "@/shared/lib/touch-target"
import { getBootShell } from "./boot-shell"

/** Précachée par le Service Worker : cet écran sert justement quand le réseau manque. */
export const UNREACHABLE_ILLUSTRATION = "/illustrations/ouverture-sans-reseau.webp"

/**
 * Aucune réponse du serveur et aucune session mémorisée : la page de connexion ne servirait à rien.
 * Téléphone : titre, illustration au centre, bouton en bas. Ordinateur : illustration à gauche.
 */
export function BootUnreachableScreen({ onRetry }: { onRetry: () => void }) {
  // La coque du logo reste dessous : elle est retirée de la lecture d'écran tant que cet écran la couvre.
  useLayoutEffect(() => {
    const shell = getBootShell()
    shell?.setAttribute("aria-hidden", "true")
    return () => shell?.removeAttribute("aria-hidden")
  }, [])

  return (
    <div className="fixed inset-0 z-[110] flex flex-col gap-4 overflow-y-auto bg-background px-6 py-8 text-center lg:grid lg:grid-cols-2 lg:grid-rows-[1fr_auto_auto_1fr] lg:gap-x-12 lg:px-12 lg:text-left">
      <div className="space-y-2 lg:col-start-2 lg:row-start-2">
        <h1 className="text-2xl font-semibold text-foreground">Impossible de joindre IvoirEdu</h1>
        <p role="status" className="text-muted-foreground">Vérifiez votre connexion.</p>
      </div>
      <div className="flex min-h-40 flex-1 items-center justify-center lg:col-start-1 lg:row-span-4 lg:row-start-1 lg:min-h-0">
        <img src={UNREACHABLE_ILLUSTRATION} alt="" width={800} height={597} className="h-auto max-h-full w-full max-w-lg object-contain mix-blend-multiply dark:rounded-lg dark:mix-blend-normal" />
      </div>
      <Button type="button" className={cn(TOUCH_BUTTON, "w-full shrink-0 lg:col-start-2 lg:row-start-3 lg:w-fit lg:px-8")} onClick={onRetry}>
        Réessayer
      </Button>
    </div>
  )
}
