import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BackIcon } from "@/shared/components/icons"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { PageLayout } from "@/shared/components/PageLayout"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { Spinner } from "@/shared/components/Spinner"
import { errorMessageOf } from "./lesson-log-errors"
import { fetchLessonLogSettings, updateLessonLogSettings, type LessonLogSettings } from "./lesson-log.api"

type Draft = Omit<LessonLogSettings, "updatedAt">

const MIME_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "image/jpeg", label: "Images JPEG" },
  { value: "image/png", label: "Images PNG" },
  { value: "image/webp", label: "Images WebP" },
  { value: "application/pdf", label: "PDF" },
]

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-card border bg-card p-5">
      <header>
        <h2 className="text-lg font-extrabold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {children}
    </section>
  )
}

function NumberField({ id, label, hint, value, min, max, onChange }: { id: string; label: string; hint?: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isFinite(value) ? value : ""} className="min-h-11 max-w-40"
        onChange={(event) => onChange(Number(event.target.value))} aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint ? <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function TimeField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="time" value={value} className="min-h-11 max-w-40" onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

/** Paramètres du cahier de textes et des notifications parents (droit `cahier_textes.parametrer`). */
export default function LessonLogSettingsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const settingsQuery = useQuery({ queryKey: ["lesson-log", "settings"], queryFn: fetchLessonLogSettings })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [suggestions, setSuggestions] = useState("")

  useEffect(() => {
    if (!settingsQuery.data) return
    const { updatedAt: _updatedAt, ...rest } = settingsQuery.data
    setDraft(rest)
    setSuggestions(rest.contentSuggestions.join("\n"))
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: updateLessonLogSettings,
    onSuccess: () => {
      toast({ title: "Paramètres enregistrés" })
      void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
    },
    onError: (error) => toast({ title: "Paramètres non enregistrés", description: errorMessageOf(error, "Vérifiez les valeurs puis réessayez."), variant: "destructive", duration: 6000 }),
  })

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current))

  const save = () => {
    if (!draft) return
    saveMutation.mutate({
      ...draft,
      contentSuggestions: suggestions.split("\n").map((line) => line.trim()).filter(Boolean),
      digestTimes: draft.digestTimes.filter(Boolean),
    })
  }

  const back = (
    <Button asChild variant="outline" className="h-10 min-h-10 gap-1">
      <Link to="/academic/cahier-de-textes"><BackIcon className="h-4 w-4" aria-hidden="true" />Retour</Link>
    </Button>
  )

  return (
    <PageLayout title="Paramètres du cahier de textes" subtitle="Seuil de retard, validation par la direction, rappels, notifications des parents et pièces jointes." actions={back}>
      {settingsQuery.isLoading || (!draft && !settingsQuery.isError) ? (
        <div role="status" aria-label="Chargement des paramètres" className="space-y-4"><Skeleton className="h-40 rounded-card" /><Skeleton className="h-40 rounded-card" /></div>
      ) : settingsQuery.isError || !draft ? (
        <QueryErrorState title="Paramètres indisponibles" message={errorMessageOf(settingsQuery.error, "Impossible de charger les paramètres.")} onRetry={() => void settingsQuery.refetch()} />
      ) : (
        <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); save() }}>
          <Section title="Rédaction et validation" description="Quand une séance devient « en retard », et qui publie aux parents.">
            <NumberField id="ll-threshold" label="Seuil de retard (heures)" hint="Après ce délai depuis la fin du cours, une séance non rédigée passe « En retard »." value={draft.lateThresholdHours} min={1} max={720} onChange={(value) => set("lateThresholdHours", value)} />
            <div className="flex items-center justify-between gap-4 rounded-card border p-4">
              <Label htmlFor="ll-validation" className="space-y-1 font-normal">
                <span className="block font-bold">Validation par la direction avant publication</span>
                <span className="block text-sm text-muted-foreground">Désactivée : la séance est publiée aux parents dès l’envoi du professeur.</span>
              </Label>
              <Switch id="ll-validation" checked={draft.validationRequired} onCheckedChange={(checked) => set("validationRequired", checked)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ll-tracking">Suivi à partir du</Label>
              <Input id="ll-tracking" type="date" value={draft.trackingStartDate} className="min-h-11 max-w-48" onChange={(event) => set("trackingStartDate", event.target.value)} />
              <p className="text-xs text-muted-foreground">Les séances tenues avant cette date ne sont pas suivies (mise en service du module).</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ll-suggestions">Suggestions de contenu (une par ligne)</Label>
              <Textarea id="ll-suggestions" rows={5} value={suggestions} onChange={(event) => setSuggestions(event.target.value)} />
            </div>
          </Section>

          <Section title="Rappels aux professeurs" description="Notification dans l’application, jamais de SMS ni d’e-mail.">
            <div className="flex items-center justify-between gap-4 rounded-card border p-4">
              <Label htmlFor="ll-auto" className="font-bold">Rappel automatique quotidien tant que la séance n’est pas rédigée</Label>
              <Switch id="ll-auto" checked={draft.autoReminderEnabled} onCheckedChange={(checked) => set("autoReminderEnabled", checked)} />
            </div>
            <TimeField id="ll-auto-time" label="Heure du rappel automatique" value={draft.autoReminderTime} onChange={(value) => set("autoReminderTime", value)} />
          </Section>

          <Section title="Notifications des parents" description="Évaluations prévues, notes disponibles et cahier de textes : sans surcharge.">
            <div className="grid gap-4 sm:grid-cols-2">
              <TimeField id="ll-quiet-start" label="Début de la plage sans notification" value={draft.quietHoursStart} onChange={(value) => set("quietHoursStart", value)} />
              <TimeField id="ll-quiet-end" label="Fin de la plage sans notification" value={draft.quietHoursEnd} onChange={(value) => set("quietHoursEnd", value)} />
              {draft.digestTimes.map((time, index) => (
                <TimeField key={index} id={`ll-digest-${index}`} label={`Résumé n° ${index + 1} (notes et cahier)`} value={time}
                  onChange={(value) => set("digestTimes", draft.digestTimes.map((item, position) => (position === index ? value : item)))} />
              ))}
              <NumberField id="ll-cap" label="Plafond par enfant et par jour" hint="Au-delà, un « Résumé du jour »." value={draft.dailyCapPerChild} min={1} max={50} onChange={(value) => set("dailyCapPerChild", value)} />
              <NumberField id="ll-group" label="Regroupement des évaluations (minutes)" value={draft.evaluationGroupMinutes} min={0} max={1440} onChange={(value) => set("evaluationGroupMinutes", value)} />
            </div>
          </Section>

          <Section title="Pièces jointes" description="Stockées de façon privée, téléchargées par lien temporaire.">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Types autorisés</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {MIME_OPTIONS.map((option) => (
                  <label key={option.value} className="flex min-h-11 items-center gap-3 text-sm">
                    <Checkbox checked={draft.allowedMimeTypes.includes(option.value)}
                      onCheckedChange={(checked) => set("allowedMimeTypes", checked === true
                        ? [...new Set([...draft.allowedMimeTypes, option.value])]
                        : draft.allowedMimeTypes.filter((item) => item !== option.value))} />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField id="ll-size" label="Taille maximale par fichier (Mo)" value={draft.maxFileSizeMb} min={1} max={25} onChange={(value) => set("maxFileSizeMb", value)} />
              <NumberField id="ll-files" label="Fichiers par séance" value={draft.maxFilesPerEntry} min={0} max={20} onChange={(value) => set("maxFilesPerEntry", value)} />
            </div>
          </Section>

          <div className="flex justify-end">
            <Button type="submit" className="min-h-12" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <><Spinner size="sm" />Enregistrement…</> : "Enregistrer"}
            </Button>
          </div>
        </form>
      )}
    </PageLayout>
  )
}
