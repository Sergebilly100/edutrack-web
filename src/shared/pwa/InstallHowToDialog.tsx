import { Download, Share, SquarePlus, Smartphone } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { UseInstallPromptResult } from "./useInstallPrompt"

export type InstallHowToDialogProps = Pick<UseInstallPromptResult, "platform" | "browser" | "isUnsupportedBrowser"> & {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Installation manuelle, quand le navigateur n'offre pas son invite (iPhone, navigateur intégré, ordinateur). */
export function InstallHowToDialog({ open, onOpenChange, platform, browser, isUnsupportedBrowser }: InstallHowToDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
  )
}
