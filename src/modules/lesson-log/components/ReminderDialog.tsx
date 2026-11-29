import { useEffect, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Check, Clock, Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { Spinner } from "@/shared/components/Spinner"
import { errorMessageOf } from "../lesson-log-errors"
import { sendLessonLogReminders, updateLessonLogSettings, type LessonLogSession, type ReminderTemplate } from "../lesson-log.api"
import { REMINDER_TEMPLATES, groupSessionsByTeacher, hasManySessions, initialsOf, summarizeTeacherSessions } from "../lesson-log.logic"

type ReminderDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessions: LessonLogSession[]
  autoReminder: { enabled: boolean; time: string }
  /** Seul `cahier_textes.parametrer` modifie le rappel automatique. */
  canConfigure: boolean
  onSent: () => void
}

/** « Envoyer un rappel de rédaction » : un message par professeur, variables remplies par séance. */
export function ReminderDialog({ open, onOpenChange, sessions, autoReminder, canConfigure, onSent }: ReminderDialogProps) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [template, setTemplate] = useState<ReminderTemplate>("courteous")
  const [message, setMessage] = useState(REMINDER_TEMPLATES[0]!.text)
  const [sendAt, setSendAt] = useState<"now" | "tomorrow_morning">("now")
  const groups = groupSessionsByTeacher(sessions)
  const many = hasManySessions(sessions)

  // Beaucoup de séances : « Message général » (un récapitulatif par professeur) est proposé d'emblée.
  useEffect(() => {
    if (!open) return
    const initial = REMINDER_TEMPLATES.find((item) => item.id === (many ? "general" : "courteous"))!
    setTemplate(initial.id)
    setMessage(initial.text)
    setSendAt("now")
  }, [open, many])

  const sendMutation = useMutation({
    mutationFn: sendLessonLogReminders,
    onSuccess: (result) => {
      toast({
        title: result.scheduledFor
          ? `${result.teachers} rappel${result.teachers > 1 ? "s" : ""} programmé${result.teachers > 1 ? "s" : ""} pour demain 07:00`
          : `${result.teachers} rappel${result.teachers > 1 ? "s" : ""} envoyé${result.teachers > 1 ? "s" : ""}`,
        description: result.skipped.length > 0 ? `${result.skipped.length} séance(s) déjà rédigée(s), ignorée(s).` : undefined,
      })
      onSent()
      onOpenChange(false)
    },
    onError: (error) => toast({
      title: "Rappels non envoyés", description: errorMessageOf(error, "Vérifiez la connexion puis réessayez."), variant: "destructive", duration: 6000,
    }),
  })

  const autoMutation = useMutation({
    mutationFn: (enabled: boolean) => updateLessonLogSettings({ autoReminderEnabled: enabled }),
    onSuccess: (settings) => {
      void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
      toast({ title: settings.autoReminderEnabled ? "Rappel automatique activé" : "Rappel automatique désactivé" })
    },
    onError: (error) => toast({ title: "Réglage non enregistré", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })

  const chooseTemplate = (id: ReminderTemplate) => {
    setTemplate(id)
    setMessage(REMINDER_TEMPLATES.find((item) => item.id === id)?.text ?? message)
  }

  const send = () => sendMutation.mutate({
    sessions: sessions.map((session) => ({ scheduleId: session.scheduleId, sessionDate: session.sessionDate })),
    template, message, sendAt,
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">Envoyer un rappel de rédaction</DialogTitle>
          <DialogDescription>
            {sessions.length} séance{sessions.length > 1 ? "s" : ""} sélectionnée{sessions.length > 1 ? "s" : ""} · {groups.length} professeur{groups.length > 1 ? "s" : ""}
          </DialogDescription>
        </DialogHeader>

        <ul className="max-h-60 space-y-3 overflow-y-auto overscroll-contain rounded-card bg-muted/60 p-4" aria-label="Destinataires" tabIndex={0}>
          {groups.map((group) => (
            <li key={group.teacherId} className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-strong">{initialsOf(group.teacherName)}</span>
              <span className="min-w-0">
                <span className="block truncate font-bold">{group.teacherName}</span>
                <span className="block text-sm text-muted-foreground">{summarizeTeacherSessions(group.sessions)}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="space-y-2">
          <Label htmlFor="reminder-message" className="font-bold">Message</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Modèles de message">
            {REMINDER_TEMPLATES.map((item) => (
              <Button key={item.id} type="button" variant="outline" aria-pressed={template === item.id}
                className={cn("min-h-11 rounded-full", template === item.id && "border-primary bg-brand-soft text-brand-strong hover:bg-brand-soft")}
                onClick={() => chooseTemplate(item.id)}>{item.label}</Button>
            ))}
          </div>
          <Textarea id="reminder-message" value={message} onChange={(event) => setMessage(event.target.value)} rows={4} maxLength={1000} className="rounded-field text-base" />
          <p className="text-xs text-muted-foreground">Les champs entre accolades sont remplis automatiquement pour chaque professeur ; {"{nombre}"} donne son nombre de séances, et au-delà de 3 dates {"{date}"} devient une période.</p>
          {many ? <p className="text-xs font-semibold text-warning-strong">Beaucoup de séances : le « Message général » récapitule ses séances en un seul message par professeur.</p> : null}
        </div>

        <RadioGroup value={sendAt} onValueChange={(value) => setSendAt(value as "now" | "tomorrow_morning")} className="grid gap-3 sm:grid-cols-2" aria-label="Moment d’envoi">
          {([
            { value: "now", title: "Maintenant", hint: "Notification dans l’application" },
            { value: "tomorrow_morning", title: "Demain à 07:00", hint: "Avant le premier cours" },
          ] as const).map((option) => (
            <Label key={option.value} htmlFor={`send-at-${option.value}`}
              className={cn("flex min-h-16 cursor-pointer items-center gap-3 rounded-card border p-4 font-normal", sendAt === option.value && "border-primary bg-info-tint")}>
              <RadioGroupItem id={`send-at-${option.value}`} value={option.value} />
              <span><span className="block font-bold">{option.title}</span><span className="block text-sm text-muted-foreground">{option.hint}</span></span>
            </Label>
          ))}
        </RadioGroup>

        <div className="flex items-center justify-between gap-3 border-t pt-4">
          <Label htmlFor="auto-reminder" className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Rappel automatique : tous les jours à {autoReminder.time} jusqu’à rédaction
          </Label>
          <Switch id="auto-reminder" checked={autoReminder.enabled} disabled={!canConfigure || autoMutation.isPending}
            onCheckedChange={(checked) => autoMutation.mutate(checked)}
            aria-describedby={!canConfigure ? "auto-reminder-locked" : undefined} />
        </div>
        {!canConfigure ? <p id="auto-reminder-locked" className="-mt-2 text-xs text-muted-foreground">Réglage réservé aux personnes qui paramètrent le cahier de textes.</p> : null}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="min-h-12" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button type="button" className="min-h-12 gap-2" disabled={sendMutation.isPending || message.trim().length < 10 || groups.length === 0} onClick={send}>
            {sendMutation.isPending ? <Spinner size="sm" /> : sendAt === "now" ? <Send className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
            {sendMutation.isPending ? "Envoi…" : `Envoyer ${groups.length} rappel${groups.length > 1 ? "s" : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
