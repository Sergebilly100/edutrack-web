import { useState } from "react"
import { Bell, Download, Share, SquarePlus, Smartphone, X } from "lucide-react"

import { dismissInstallCard, isInstallCardDismissed } from "./install-dismiss"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/components/ui/use-toast"
import { usePushNotifications, type PushAudience } from "@/shared/push/usePushNotifications"
import { useInstallPrompt } from "./useInstallPrompt"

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
  const { toast } = useToast()
  const { isInstalled, canPromptInstall, platform, browser, isUnsupportedBrowser, promptInstall } = useInstallPrompt(audience)
  const push = usePushNotifications(audience)
  const [howToOpen, setHowToOpen] = useState(false)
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

  const handleInstall = async () => {
    if (canPromptInstall) {
      const accepted = await promptInstall()
      if (accepted) {
        toast({ title: "Application installée", description: "Retrouvez IvoirEdu sur votre écran d'accueil." })
      }
    } else {
      // Pas de prompt natif disponible (iOS, ou prompt pas encore prêt) →
      // on montre les instructions manuelles adaptées à la plateforme.
      setHowToOpen(true)
    }
  }

  const handleEnableNotifications = async () => {
    const ok = await push.subscribe()
    if (ok) {
      toast({ title: "Notifications activées", description: "Vous serez prévenu directement sur cet appareil." })
    } else if (push.permission === "denied") {
      toast({
        variant: "destructive",
        title: "Notifications bloquées",
        description: "Autorisez les notifications dans les réglages de votre navigateur pour les recevoir.",
      })
    }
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
              <Button size="sm" onClick={handleInstall} className="min-h-10 w-full lg:w-auto">
                <Download className="mr-1.5 h-4 w-4" />
                Installer l'app
              </Button>
            ) : null}
            {showNotifications ? (
              <Button
                size="sm"
                variant="outline"
                onClick={handleEnableNotifications}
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

      <Dialog open={howToOpen} onOpenChange={setHowToOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Installer IvoirEdu</DialogTitle>
            <DialogDescription>
              En quelques secondes, ajoutez l'app à votre écran d'accueil.
            </DialogDescription>
          </DialogHeader>
          {platform === "ios" && browser === "safari" ? (
            <ol className="space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <Share className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>Touchez le bouton <strong>Partager</strong> en bas de Safari.</span>
              </li>
              <li className="flex items-start gap-2">
                <SquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>Choisissez <strong>« Sur l'écran d'accueil »</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>Validez avec <strong>Ajouter</strong>. L'icône IvoirEdu apparaît sur votre écran.</span>
              </li>
            </ol>
          ) : platform === "ios" ? (
            <div className="space-y-3">
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">L'installation iPhone se fait depuis Safari.</p>
                <p className="mt-1 text-xs">
                  Ouvrez la <strong>page de connexion IvoirEdu</strong> dans <strong>Safari</strong>, puis utilisez le bouton
                  <strong> Partager</strong> pour l'ajouter à l'écran d'accueil.
                </p>
              </div>
              <ol className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <Share className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>Dans Safari, touchez <strong>Partager</strong>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <SquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>Choisissez <strong>« Sur l'écran d'accueil »</strong>, puis <strong>Ajouter</strong>.</span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              {isUnsupportedBrowser ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-medium">Ce navigateur ne permet pas l'installation.</p>
                  <p className="mt-1 text-xs">
                    Ouvrez la <strong>page de connexion IvoirEdu</strong> dans <strong>Google Chrome</strong> :
                    touchez le menu <strong>⋮</strong> puis <strong>« Ouvrir dans Chrome »</strong>,
                    ou copiez le lien et collez-le dans Chrome. L'installation y est plus simple.
                  </p>
                </div>
              ) : null}
              <ol className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <SquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  {browser === "safari" ? (
                    <span>
                      Dans <strong>Safari</strong>, ouvrez le menu <strong>Fichier</strong> puis choisissez
                      <strong> Ajouter au Dock</strong>.
                    </span>
                  ) : (
                    <span>
                      Dans <strong>Chrome</strong>, touchez le menu <strong>⋮</strong>{" "}
                      {platform === "desktop" ? "en haut à droite" : "en haut à droite de l'écran"}.
                    </span>
                  )}
                </li>
                <li className="flex items-start gap-2">
                  <Download className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    Touchez <strong>« Installer l'application »</strong> (ou{" "}
                    <strong>« Ajouter à l'écran d'accueil »</strong>), puis confirmez.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>L'icône IvoirEdu apparaît sur votre écran d'accueil.</span>
                </li>
              </ol>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
