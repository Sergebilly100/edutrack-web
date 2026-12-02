import { Bell, Check, Download } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { InstallHowToDialog } from "@/shared/pwa/InstallHowToDialog"
import type { useDeviceSetup } from "@/shared/pwa/useDeviceSetup"
import { TOUCH_BUTTON } from "@/shared/lib/touch-target"

const BUTTON = cn(TOUCH_BUTTON, "gap-1.5 px-2")

/**
 * Notifications et installation, côte à côte. Rien n'est obligatoire : un refus ou un appareil
 * incompatible s'explique sous les boutons et la présentation continue.
 */
export function DeviceSetup({ setup }: { setup: ReturnType<typeof useDeviceSetup> }) {
  const { install, push, installApp, enableNotifications, howTo } = setup
  const isOn = push.isSubscribed && push.permission === "granted"
  const isBlocked = push.permission === "denied"
  const hint = !push.isSupported
    ? "Cet appareil n’affiche pas les notifications. La cloche de l’application reste à jour."
    : isBlocked
      ? "Notifications bloquées : autorisez-les dans les réglages du navigateur. Vous pouvez continuer."
      : null

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className={BUTTON} disabled={!push.isSupported || isOn || isBlocked || push.isBusy} onClick={() => void enableNotifications()}>
          {isOn ? <Check aria-hidden="true" className="h-4 w-4" /> : <Bell aria-hidden="true" className="h-4 w-4" />}
          {push.isBusy ? "Activation…" : isOn ? "Alertes activées" : "Notifications"}
        </Button>
        <Button type="button" variant="outline" className={BUTTON} disabled={install.isInstalled} onClick={() => void installApp()}>
          {install.isInstalled ? <Check aria-hidden="true" className="h-4 w-4" /> : <Download aria-hidden="true" className="h-4 w-4" />}
          {install.isInstalled ? "App installée" : "Installer l’app"}
        </Button>
      </div>
      {hint ? <p role="status" className="text-xs text-muted-foreground">{hint}</p> : null}
      <InstallHowToDialog {...howTo} />
    </div>
  )
}
