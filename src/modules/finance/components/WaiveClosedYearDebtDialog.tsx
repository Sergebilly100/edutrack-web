import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { userMessageOf } from "@/shared/api/api-error"
import { formatFcfa } from "@/shared/utils/formatting"
import { waiveClosedYearDebt } from "../finance.api"

/**
 * Abandon de la dette d'une année clôturée (audit F2-U2-09, décision du 06/12/2026) : directeur seul, motif
 * obligatoire, consigné au journal financier ; la réinscription bloquée par cet impayé est débloquée.
 */
export function WaiveClosedYearDebtDialog({ studentId, studentName, schoolYearId, schoolYearLabel }: {
  studentId: string
  studentName: string
  schoolYearId: string
  schoolYearLabel: string
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const mutation = useMutation({
    mutationFn: () => waiveClosedYearDebt({ studentId, schoolYearId, reason: reason.trim() }),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["finance"] }),
      ])
      toast({
        title: "Créance abandonnée",
        description: `${formatFcfa(result.waivedAmount)} abandonnés pour ${studentName}.${result.reEnrollmentsUnblocked > 0 ? " La réinscription est débloquée." : ""}`,
      })
      setOpen(false)
      setReason("")
    },
    onError: (error) => toast({ title: "Abandon impossible", description: userMessageOf(error, "Réessayez dans un instant."), variant: "destructive" }),
  })
  const reasonValid = reason.trim().length >= 3

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) setOpen(next) }}>
      <Button type="button" variant="outline" className="min-h-10" onClick={() => setOpen(true)}>
        Abandonner la créance
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abandonner la créance de {studentName}</DialogTitle>
          <DialogDescription>
            Le reste dû de l’année {schoolYearLabel}, clôturée, est annulé. L’abandon est consigné au journal financier avec votre nom et le motif ; il ne peut pas être défait depuis cet écran.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={`waive-reason-${studentId}`}>Motif (obligatoire)</Label>
          <Textarea id={`waive-reason-${studentId}`} value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-10" disabled={mutation.isPending} onClick={() => setOpen(false)}>Annuler</Button>
          <Button type="button" variant="destructive" className="min-h-10" disabled={!reasonValid || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Abandon…" : "Abandonner la créance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
