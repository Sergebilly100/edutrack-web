import { useEffect, useState } from "react"
import { AlertTriangle, CloudOff, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { queryClient } from "@/shared/api/query-client"
import { useAuthStore } from "@/shared/store/auth.store"
import { syncOfflineQueue, useOfflineStore } from "@/shared/store/offline.store"
import { adaptStudentWording } from "@/shared/utils/student-label"
import { useStudentLabels, type StudentLabels } from "@/shared/hooks/useStudentLabel"

// Étiquettes lisibles par les utilisateurs pour chaque type d'action en queue.
// Les clés viennent de OFFLINE_QUEUE_KEYS (offline-processors.ts) + celles
// enregistrées localement par les composants (attendance, validations, etc.).
const QUEUE_KEY_LABELS: Record<string, string> = {
  "salary-mark-paid": "Paiement salaire",
  "salary-compute": "Calcul des salaires",
  "schedule-update": "Modification de créneau",
  "schedule-delete": "Suppression de créneau",
  "schedule-delete-from-date": "Suppression de créneau",
  "attendance-checkin": "Pointage début",
  "attendance-qr-scan": "Scan QR",
  "attendance-qr-skip": "Saut QR",
  "attendance-qr-end-scan": "Scan QR de fin",
  "attendance-qr-end-skip": "Saut QR de fin",
  "attendance-students-bulk": "Pointage élèves",
  "attendance-checkout": "Fin de cours",
  "validation-approve": "Validation",
  "validation-reject": "Refus de validation",
  "student-absence-excuse": "Justification d'absence",
}

const labelFor = (queueKey: string, labels: StudentLabels): string =>
  adaptStudentWording(QUEUE_KEY_LABELS[queueKey] ?? queueKey, labels)

// 
export function OfflineQueueBadge() {
  const studentLabels = useStudentLabels()
  const queue = useOfflineStore((state) => state.queue)
  const allRejected = useOfflineStore((state) => state.rejected)
  const dismissRejected = useOfflineStore((state) => state.dismissRejected)
  const hasHydrated = useOfflineStore((state) => state._hasHydrated)
  const currentUserId = useAuthStore((state) => state.user?.id)
  // Audit F-T5-02 : actions refusées par le serveur, visibles par leur seul auteur
  // (appareil partagé).
  const rejected = allRejected.filter((item) => item.ownerId === undefined || item.ownerId === currentUserId)
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  // navigator.onLine est plus fiable que useNetworkStatus pour activer le
  // bouton : isOnline attend une confirmation HTTP qui peut prendre 5s et
  // qui échoue dans certains cas (CORS, captive portal), bloquant le sync
  // manuel alors que le réseau est OK.
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  )
  useEffect(() => {
    const setOnline = () => setBrowserOnline(true)
    const setOffline = () => setBrowserOnline(false)
    window.addEventListener("online", setOnline)
    window.addEventListener("offline", setOffline)
    return () => {
      window.removeEventListener("online", setOnline)
      window.removeEventListener("offline", setOffline)
    }
  }, [])

  // Avant rehydratation IndexedDB, la queue lue depuis Zustand est vide
  // mais des items peuvent exister en stockage : on attend pour ne pas
  // afficher un faux 0 puis sauter à un vrai N.
  if (!hasHydrated || (queue.length === 0 && rejected.length === 0)) {
    return null
  }
  const showsOnlyRejected = queue.length === 0
  
  const handleSyncNow = async () => {
    setSyncing(true)
    try {
      const queuedBeforeSync = useOfflineStore.getState().queue.length
      const count = await syncOfflineQueue()
      // On ne fait PAS persist.rehydrate() ici : ça réécraserait la queue
      // mémoire (déjà à jour via removeFromQueue) avec l'état IndexedDB
      // qui est en retard à cause de la persistance async - ramenant les
      // items supprimés ("badge fantôme").
      // Si la sync a aboutit, on rafraîchit les vues actives - sans ça, le
      // pointage élève reste affiché comme "en attente" alors qu'il vient
      // d'être envoyé (le processor onSync n'est appelé qu'au niveau global,
      // les composants montés peuvent rater l'invalidation).
      if (count > 0) {
        void queryClient.refetchQueries({ type: "active" })
      }
      const remainingCount = useOfflineStore.getState().queue.length
      toast({
        title:
          count > 0
            ? `${count} action${count > 1 ? "s" : ""} synchronisée${count > 1 ? "s" : ""}`
            : remainingCount > 0
              ? "Synchronisation incomplète"
              : "Aucune action à synchroniser",
        description:
          count > 0
            ? remainingCount > 0
              ? `${remainingCount} action${remainingCount > 1 ? "s restent" : " reste"} en attente. Réessayez après stabilisation de la connexion.`
              : undefined
            : remainingCount > 0
              ? `${remainingCount} action${remainingCount > 1 ? "s n'ont" : " n'a"} pas pu être envoyée${remainingCount > 1 ? "s" : ""}.`
              : queuedBeforeSync > 0
                ? "La liste d'attente est déjà vide."
                : undefined,
      })
      if (remainingCount === 0) {
        setOpen(false)
      }
    } finally {
      setSyncing(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        className={cn(
          "h-8 gap-1.5 px-2 text-xs text-bold",
          browserOnline && !showsOnlyRejected
            ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
            : "border-red-300 bg-red-50 text-red-900 hover:bg-red-100"
        )}
        aria-label={
          showsOnlyRejected
            ? `${rejected.length} action${rejected.length > 1 ? "s" : ""} refusée${rejected.length > 1 ? "s" : ""} par le serveur`
            : `${queue.length} action${queue.length > 1 ? "s" : ""} en attente de synchronisation`
        }
        data-testid="offline-queue-badge"
      >
        {showsOnlyRejected ? (
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <CloudOff className="h-3.5 w-3.5" aria-hidden />
        )}
        <span className="font-semibold">{showsOnlyRejected ? rejected.length : queue.length}</span>
        <span className="hidden sm:inline">{showsOnlyRejected ? "Actions refusées" : "Hors ligne en attente"}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{showsOnlyRejected ? "Actions refusées par le serveur" : "Actions en attente de synchronisation"}</DialogTitle>
            <DialogDescription>
              {browserOnline
                ? "Ces actions seront envoyées automatiquement. Vous pouvez aussi forcer un envoi maintenant."
                : "Ces actions seront envoyées dès le retour de la connexion."}
            </DialogDescription>
          </DialogHeader>

          {rejected.length > 0 ? (
            <section className="space-y-2" aria-labelledby="offline-rejected-title">
              <h3 id="offline-rejected-title" className="text-sm font-semibold text-danger-strong">
                Refusées par le serveur : non enregistrées
              </h3>
              <ul className="max-h-48 space-y-2 overflow-y-auto">
                {rejected.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-red-900">
                        {labelFor(item.queueKey, studentLabels)} du{" "}
                        {new Date(item.timestamp).toLocaleString("fr-FR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                      <p className="text-red-800">{item.message}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-[48px] shrink-0"
                      onClick={() => dismissRejected(item.id)}
                    >
                      Masquer
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Ces actions n'ont pas été prises en compte. Si besoin, contactez la direction.
              </p>
            </section>
          ) : null}

          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {queue.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm"
              >
                <span>{labelFor(item.queueKey, studentLabels)}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(item.timestamp).toLocaleTimeString("fr-FR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
          </ul>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Fermer
            </Button>
            <Button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={!browserOnline || syncing || queue.length === 0}
            >
              <RefreshCw
                className={cn("mr-2 h-4 w-4", syncing && "animate-spin")}
                aria-hidden
              />
              {syncing ? "Synchronisation…" : "Synchroniser maintenant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
