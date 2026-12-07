import { useState } from "react"
import { MessageSquare } from "lucide-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useToast } from "@/components/ui/use-toast"
import { SectionCard, StatTile, ToneBadge, type Tone } from "@/modules/students/profile/components/profile-shared"
import { formatDateTime, formatDay } from "@/modules/students/profile/profile.helpers"
import { retrySmsNotification, type StudentDetail } from "@/modules/students/students.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatIvorianPhone } from "@/shared/utils/phone"

type ParentSms = StudentDetail["parentSms"][number]

export function smsStatusPresentation(status: string): { tone: Tone; label: string; failed: boolean; delivered: boolean } {
  if (status === "failed") return { tone: "danger", label: "Échoué", failed: true, delivered: false }
  if (status === "sent" || status === "delivered") return { tone: "success", label: "Envoyé", failed: false, delivered: true }
  if (status === "queued") return { tone: "warning", label: "En attente", failed: false, delivered: false }
  // Plan 1 de l'école : aucun SMS ne part.
  if (status === "skipped_feature_disabled") return { tone: "neutral", label: "Non envoyé (SMS non inclus dans le plan)", failed: false, delivered: false }
  // skipped_* : le message n'est pas parti (abonnement, plafond, doublon…).
  return { tone: "neutral", label: "Non envoyé", failed: false, delivered: false }
}

/** Messages affichés d'emblée (les plus récents). */
const SMS_PREVIEW_COUNT = 10

type NotificationsTabProps = {
  studentId: string
  rows: ParentSms[]
  canRetry: boolean
}

export function NotificationsTab({ studentId, rows, canRetry }: NotificationsTabProps) {
  const studentLabels = useStudentLabels()
  const queryClient = useQueryClient()
  const [showAll, setShowAll] = useState(false)
  const { toast } = useToast()
  const retry = useMutation({
    mutationFn: (notificationId: string) => retrySmsNotification(notificationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["students", "detail", studentId] })
      toast({ title: "Message remis en file d’envoi" })
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de renvoyer le message.", variant: "destructive" }),
  })

  if (rows.length === 0) {
    return <EmptyState icon={MessageSquare} title="Aucun message envoyé au parent" description={`Les messages liés à cet ${studentLabels.singularLower} apparaîtront ici dès qu’un message sera envoyé.`} />
  }

  const sorted = [...rows].sort((left, right) => right.date.localeCompare(left.date))
  const failedCount = rows.filter((row) => smsStatusPresentation(row.status).failed).length
  const { visible, hiddenCount } = previewItems(sorted, showAll, SMS_PREVIEW_COUNT)
  const lastSent = sorted.find((row) => smsStatusPresentation(row.status).delivered)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Messages" value={rows.length} />
        <StatTile label="Dont échoués" value={failedCount} />
        <StatTile label="Dernier envoi" value={<span className="text-2xl">{lastSent ? formatDay(lastSent.date) : "—"}</span>} />
      </div>
      <SectionCard title="Messages envoyés au parent" subtitle={`SMS liés à cet ${studentLabels.singularLower}`}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Message</TableHead><TableHead>Destinataire</TableHead><TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => {
                const presentation = smsStatusPresentation(row.status)
                return (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.date)}</TableCell>
                    <TableCell>Absence</TableCell>
                    <TableCell className="min-w-64">{row.reason}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatIvorianPhone(row.recipientPhone)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <ToneBadge tone={presentation.tone}>{presentation.label}</ToneBadge>
                        {presentation.failed && canRetry ? (
                          <Button type="button" variant="link" className="min-h-11 px-1" disabled={retry.isPending} onClick={() => retry.mutate(row.id)}>Renvoyer</Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
        <ShowAllButton showAll={showAll} hiddenCount={hiddenCount} onToggle={() => setShowAll((current) => !current)} className="mt-2" />
      </SectionCard>
    </div>
  )
}
