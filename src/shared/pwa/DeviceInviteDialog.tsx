import { useEffect, type ReactNode } from "react"
import { Bell, Check, ChevronRight, Download, Loader2, Smartphone } from "lucide-react"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { TOUCH_BUTTON } from "@/shared/lib/touch-target"
import type { PushAudience } from "@/shared/push/usePushNotifications"
import { INVITE_DELAY_MS, hasSomethingToOffer, isInviteDue, readInviteState, snoozeInvite, type DeviceStatus } from "./device-invite"
import { InstallHowToDialog } from "./InstallHowToDialog"
import { useDeviceSetup } from "./useDeviceSetup"

const REASON: Record<PushAudience, { install: string; notify: string }> = {
  user: { install: "Pointez plus vite depuis l’écran d’accueil du téléphone", notify: "Recevez les décisions sur vos heures et les notes attendues" },
  parent: { install: "Suivez votre enfant depuis l’écran d’accueil du téléphone", notify: "Recevez les alertes sur votre enfant" },
}

function describeOffer(audience: PushAudience, offerInstall: boolean, offerNotifications: boolean): string {
  const { install, notify } = REASON[audience]
  if (offerInstall && offerNotifications) return `${install} et recevez les alertes, même application fermée.`
  if (offerInstall) return `${install}.`
  return `${notify}, même application fermée.`
}

/** Une autre fenêtre ou un volet est ouvert : l'invitation attend son tour. */
const hasOpenOverlay = () => Boolean(document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'))

type ChoiceCardProps = {
  icon: ReactNode
  title: string
  detail: string
  /** Le premier choix restant est mis en avant. */
  featured: boolean
  busy?: boolean
  onClick: () => void
}

function ChoiceCard({ icon, title, detail, featured, busy = false, onClick }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "flex w-full items-center gap-3 rounded-card border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
        featured ? "border-primary bg-brand-tint hover:bg-brand-soft" : "border-border bg-card hover:bg-muted",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-field",
          featured ? "bg-primary text-primary-foreground" : "bg-brand-soft text-brand-strong",
        )}
      >
        {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-foreground">{busy ? "Activation…" : title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </button>
  )
}

function DoneLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-field bg-success-tint px-3 py-2 text-sm font-semibold text-success-soft-foreground">
      <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
      {children}
    </p>
  )
}

type DeviceInviteDialogProps = {
  audience: PushAudience
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Vrai sur l'accueil : l'invitation s'y ouvre seule, après un délai, si elle est due. */
  autoOpen: boolean
}

/**
 * Fenêtre qui demande d'installer l'application et d'activer les notifications. Elle ne se ferme
 * pas d'un clic à côté : l'utilisateur choisit (installer, activer, ou « Plus tard », qui la reporte).
 * Seuls les choix encore à faire sont proposés. Ouverte aussi à la demande depuis le menu profil.
 */
export function DeviceInviteDialog({ audience, open, onOpenChange, autoOpen }: DeviceInviteDialogProps) {
  const { install, push, installApp, enableNotifications, howTo } = useDeviceSetup(audience)
  const status: DeviceStatus = {
    isInstalled: install.isInstalled,
    pushSupported: push.isSupported,
    pushActive: push.isSubscribed && push.permission === "granted",
    pushDenied: push.permission === "denied",
  }
  const somethingLeft = hasSomethingToOffer(status)
  const offerInstall = !status.isInstalled
  const offerNotifications = status.pushSupported && !status.pushActive && !status.pushDenied

  useEffect(() => {
    // Le report est relu à chaque tentative : « Plus tard » vient peut-être d'être choisi.
    if (!autoOpen || !somethingLeft || open || !isInviteDue(readInviteState(audience), Date.now())) return
    let timer: number
    const attempt = () => {
      if (hasOpenOverlay() || !navigator.onLine) {
        timer = window.setTimeout(attempt, INVITE_DELAY_MS)
        return
      }
      onOpenChange(true)
    }
    timer = window.setTimeout(attempt, INVITE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [autoOpen, somethingLeft, open, audience, onOpenChange])

  const close = () => {
    if (somethingLeft) snoozeInvite(audience)
    onOpenChange(false)
  }

  const chooseInstall = () => {
    // Sans invite du navigateur (iPhone, invite pas prête), les instructions remplacent la fenêtre au lieu de s'y empiler.
    if (!install.canPromptInstall) close()
    void installApp()
  }

  const title = offerInstall && offerNotifications
    ? "Installez IvoirEdu et activez les notifications"
    : offerInstall
      ? "Installez IvoirEdu"
      : "Activez les notifications"

  return (
    <>
      <AlertDialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
        <AlertDialogContent className="max-w-sm gap-4 overflow-hidden rounded-card p-0">
          <AlertDialogHeader className="items-center bg-brand-tint px-6 pb-5 pt-7 text-center sm:text-center">
            <span aria-hidden="true" className="relative mb-2 flex h-16 w-16 items-center justify-center rounded-band bg-primary text-primary-foreground shadow-soft">
              <Smartphone className="h-8 w-8" />
              {offerNotifications || status.pushActive ? (
                <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-warning-soft text-warning-strong">
                  <Bell className="h-3.5 w-3.5" />
                </span>
              ) : null}
            </span>
            <AlertDialogTitle className="text-balance">{somethingLeft ? title : "Tout est prêt"}</AlertDialogTitle>
            <AlertDialogDescription className="text-balance">
              {somethingLeft ? describeOffer(audience, offerInstall, offerNotifications) : "L’application est installée et les notifications sont actives sur cet appareil."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2 px-5">
            {status.isInstalled ? <DoneLine>Application installée</DoneLine> : null}
            {status.pushActive ? <DoneLine>Notifications activées</DoneLine> : null}
            {offerInstall ? (
              <ChoiceCard
                icon={<Download className="h-6 w-6" />}
                title="Installer l’application"
                detail="IvoirEdu sur l’écran d’accueil, ouverte en un geste"
                featured
                onClick={chooseInstall}
              />
            ) : null}
            {offerNotifications ? (
              <ChoiceCard
                icon={<Bell className="h-6 w-6" />}
                title="Activer les notifications"
                detail="Prévenu directement sur ce téléphone"
                featured={!offerInstall}
                busy={push.isBusy}
                onClick={() => void enableNotifications()}
              />
            ) : null}
            {status.pushDenied && offerInstall ? (
              <p className="text-xs text-muted-foreground">Notifications bloquées : autorisez-les dans les réglages du navigateur.</p>
            ) : null}
          </div>

          <AlertDialogFooter className="px-5 pb-4">
            <Button type="button" variant={somethingLeft ? "ghost" : "default"} className={cn(TOUCH_BUTTON, "w-full")} onClick={close}>
              {somethingLeft ? "Plus tard" : "Continuer"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <InstallHowToDialog {...howTo} />
    </>
  )
}
