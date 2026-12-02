import { useState } from "react"
import { Bell, Download, Smartphone, X } from "lucide-react"

import { dismissInstallCard, isInstallCardDismissed } from "./install-dismiss"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { PushAudience } from "@/shared/push/usePushNotifications"
import { InstallHowToDialog } from "./InstallHowToDialog"
import { useDeviceSetup } from "./useDeviceSetup"

type InstallPwaCardProps = {
  /** 'user' = prof/staff, 'parent' = portail parent. */
  audience: PushAudience
  /** Texte d'accroche adapté au public. */
  headline?: string
  className?: string
}

/**
 * Carte d'onboarding qui guide l'utilisateur (prof ou parent) pour :
 *  1. installer l'app sur son téléphone (PWA),
 *  2. activer les notifications.
 * Reste visible tant que l'app n'est pas installée. Le bouton notifications est
 * proposé uniquement tant que les notifications ne sont pas déjà actives.
 */
export function InstallPwaCard({ audience, headline, className }: InstallPwaCardProps) {
  const { install, push, installApp, enableNotifications, howTo } = useDeviceSetup(audience)
  const { isInstalled } = install
  const [dismissed, setDismissed] = useState(isInstallCardDismissed)

  const notificationsActive = push.isSubscribed && push.permission === "granted"
  const showInstall = !isInstalled
  const showNotifications = push.isSupported && !notificationsActive

  // Masquée si : rien à proposer, OU fermée par l'utilisateur pour cette session
  // (réapparaît à la prochaine connexion - le flag est purgé au logout).
  if (isInstalled || dismissed || (!showInstall && !showNotifications)) {
    return null
  }

  const handleDismiss = () => {
    dismissInstallCard()
    setDismissed(true)
  }

  return (
    <>
      <Card className={`relative border-info-border bg-info-tint ${className ?? ""}`}>
        <Button variant="ghost" size="icon"
          type="button"
          onClick={handleDismiss}
          aria-label="Masquer jusqu'à la prochaine connexion"
          className="absolute right-2 top-2 rounded-md p-1 text-brand-strong/70 transition-colors hover:bg-brand-soft hover:text-brand-strong h-auto w-auto hover:translate-y-0"
        >
          <X className="h-4 w-4" />
        </Button>
        <CardContent className="flex flex-col gap-3 p-4 pr-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 rounded-full bg-brand-soft p-2 text-brand-strong">
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-brand-strong">
                {headline ?? "Installez IvoirEdu sur votre téléphone"}
              </p>
              <p className="text-xs text-brand-strong">
                Accès rapide depuis l'écran d'accueil et notifications directes, même app fermée.
              </p>
            </div>
          </div>
          {/* grid 1 colonne sur mobile (boutons pleine largeur), auto en ligne sur desktop */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:shrink-0">
            {showInstall ? (
              <Button size="sm" onClick={() => void installApp()} className="min-h-10 w-full lg:w-auto">
                <Download className="mr-1.5 h-4 w-4" />
                Installer l'app
              </Button>
            ) : null}
            {showNotifications ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void enableNotifications()}
                disabled={push.isBusy}
                className="min-h-10 w-full lg:w-auto"
              >
                <Bell className="mr-1.5 h-4 w-4" />
                {push.isBusy ? "Activation…" : "Activer les notifications"}
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <InstallHowToDialog {...howTo} />
    </>
  )
}
