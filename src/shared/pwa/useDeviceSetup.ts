import { useState } from "react"

import { useToast } from "@/components/ui/use-toast"
import { usePushNotifications, type PushAudience } from "@/shared/push/usePushNotifications"
import { useInstallPrompt } from "./useInstallPrompt"

/**
 * Installation de l'application et activation des notifications, avec leurs retours à l'écran :
 * une seule règle pour la carte d'installation et les écrans d'accueil.
 */
export function useDeviceSetup(audience: PushAudience) {
  const { toast } = useToast()
  const install = useInstallPrompt(audience)
  const push = usePushNotifications(audience)
  const [howToOpen, setHowToOpen] = useState(false)

  const installApp = async () => {
    if (!install.canPromptInstall) {
      // Pas d'invite native disponible (iOS, ou invite pas encore prête) → instructions adaptées à l'appareil.
      setHowToOpen(true)
      return
    }
    const accepted = await install.promptInstall()
    if (accepted) {
      toast({ title: "Application installée", description: "Retrouvez IvoirEdu sur votre écran d'accueil." })
    }
  }

  const enableNotifications = async () => {
    const ok = await push.subscribe()
    if (ok) {
      toast({ title: "Notifications activées", description: "Vous serez prévenu directement sur cet appareil." })
      return
    }
    // La permission est relue sur le navigateur : celle du rendu date d'avant la réponse de l'utilisateur.
    const permission = typeof Notification === "undefined" ? "unsupported" : Notification.permission
    if (permission === "denied") {
      toast({
        variant: "destructive",
        title: "Notifications bloquées",
        description: "Autorisez les notifications dans les réglages de votre navigateur pour les recevoir.",
      })
    } else if (permission === "granted") {
      toast({
        variant: "destructive",
        title: "Activation impossible",
        description: "Vérifiez votre connexion puis réessayez.",
      })
    }
  }

  return {
    install,
    push,
    installApp,
    enableNotifications,
    howTo: {
      open: howToOpen,
      onOpenChange: setHowToOpen,
      platform: install.platform,
      browser: install.browser,
      isUnsupportedBrowser: install.isUnsupportedBrowser,
    },
  }
}
