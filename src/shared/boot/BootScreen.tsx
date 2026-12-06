import { useLayoutEffect, useState } from "react"
import { createPortal } from "react-dom"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { TOUCH_BUTTON } from "@/shared/lib/touch-target"
import { getBootStatusSlot, removeBootHint } from "./boot-shell"

type BootScreenProps = {
  /** Le serveur tarde et une session est mémorisée sur l'appareil. */
  slow: boolean
  /** Le premier écran tarde ou a échoué alors que la session est prête. */
  stalled: boolean
  onContinue: () => void
  onRetry: () => void
}

/** État affiché sous le logo pendant la restauration de la session. */
export function BootScreen({ slow, stalled, onContinue, onRetry }: BootScreenProps) {
  const [slot] = useState(getBootStatusSlot)
  useLayoutEffect(removeBootHint, [])

  const status = (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        {stalled ? "L’ouverture prend plus de temps que prévu." : slow ? "La connexion est lente." : "Ouverture…"}
      </p>
      {stalled ? (
        <Button type="button" className={cn(TOUCH_BUTTON, "w-full max-w-xs")} onClick={onRetry}>
          Réessayer
        </Button>
      ) : slow ? (
        <Button type="button" className={cn(TOUCH_BUTTON, "w-full max-w-xs")} onClick={onContinue}>
          Continuer hors ligne
        </Button>
      ) : null}
    </>
  )

  if (slot) return createPortal(status, slot)
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-background px-8 text-center">
      {status}
    </div>
  )
}
