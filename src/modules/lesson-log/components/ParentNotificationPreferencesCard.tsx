import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useToast } from "@/components/ui/use-toast"
import { ParentCard } from "@/modules/parent-portal/ParentUi"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { errorMessageOf } from "../lesson-log-errors"
import {
  fetchParentNotificationPreferences,
  updateParentNotificationPreferences,
  type ParentNotificationPreferences,
} from "../lesson-log.api"

const OPTIONS: Array<{ key: keyof ParentNotificationPreferences; label: string; hint: string }> = [
  { key: "evaluations", label: "Évaluations prévues", hint: "Quand une évaluation est planifiée ou déplacée." },
  { key: "grades", label: "Nouvelles notes", hint: "Quand une note est consultable, sans la valeur de la note." },
  { key: "lessonLog", label: "Cahier de textes", hint: "Séances publiées et travail à la maison." },
]

const QUERY_KEY = ["parent", "notification-preferences"]

/** Compte parent : bloc « Notifications » (dans l'application), trois interrupteurs activés par défaut. */
export function ParentNotificationPreferencesCard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const preferencesQuery = useQuery({ queryKey: QUERY_KEY, queryFn: fetchParentNotificationPreferences })
  const mutation = useMutation({
    mutationFn: updateParentNotificationPreferences,
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY })
      const previous = queryClient.getQueryData<ParentNotificationPreferences>(QUERY_KEY)
      queryClient.setQueryData(QUERY_KEY, next)
      return { previous }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(QUERY_KEY, saved)
      toast({ title: "Préférences enregistrées" })
    },
    onError: (error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(QUERY_KEY, context.previous)
      toast({ title: "Préférences non enregistrées", description: errorMessageOf(error, "Vérifiez votre connexion puis réessayez."), variant: "destructive", duration: 6000 })
    },
  })
  const preferences = preferencesQuery.data

  return (
    <ParentCard data-tour="parent-account-notifications" className="space-y-3">
      <div>
        <h2 className="text-section font-semibold">Notifications</h2>
        <p className="text-sm text-muted-foreground">Dans l’application, jamais entre 20:00 et 07:00, regroupées pour ne pas vous déranger.</p>
      </div>
      {preferencesQuery.isLoading ? <Skeleton className="h-32 w-full rounded-field" /> : preferencesQuery.isError || !preferences ? (
        <QueryErrorState title="Préférences indisponibles" message="Impossible de charger vos préférences." onRetry={() => void preferencesQuery.refetch()} />
      ) : (
        <ul className="divide-y">
          {OPTIONS.map((option) => (
            <li key={option.key} className="flex min-h-16 items-center justify-between gap-4 py-2">
              <Label htmlFor={`parent-notif-${option.key}`} className="space-y-0.5 font-normal">
                <span className="block text-base font-semibold">{option.label}</span>
                <span className="block text-sm text-muted-foreground">{option.hint}</span>
              </Label>
              <Switch id={`parent-notif-${option.key}`} checked={preferences[option.key]} disabled={mutation.isPending}
                onCheckedChange={(checked) => mutation.mutate({ ...preferences, [option.key]: checked })} />
            </li>
          ))}
        </ul>
      )}
    </ParentCard>
  )
}
