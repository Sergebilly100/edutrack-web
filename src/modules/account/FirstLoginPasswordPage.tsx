import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { KeyRound } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { resolveDirectorHomeRoute } from "@/modules/onboarding/onboarding.api"
import { changePassword } from "@/modules/settings/settings.api"
import { STAFF_WELCOME_PATH, TEACHER_WELCOME_PATH, WELCOME_PATH } from "@/modules/welcome/welcome.paths"
import { useAuthStore } from "@/shared/store/auth.store"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { PasswordInput } from "@/shared/components/PasswordInput"
import { userMessageOf } from "@/shared/api/api-error"

const PASSWORD_MIN_LENGTH = 8

const validateNewPassword = (value: string): string | null => {
  if (value.length < PASSWORD_MIN_LENGTH)
    return `Le nouveau mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`
  if (!/[A-Z]/.test(value))
    return "Le mot de passe doit contenir au moins une lettre majuscule."
  if (!/[0-9]/.test(value))
    return "Le mot de passe doit contenir au moins un chiffre."
  return null
}

const resolveHomeForRole = (role: string | undefined): string => {
  // Personnel et professeurs sont d'abord accueillis.
  if (role === "staff") return STAFF_WELCOME_PATH
  if (role === "teacher") return TEACHER_WELCOME_PATH
  if (role === "super_admin") return "/admin"
  return "/dashboard"
}

export default function FirstLoginPasswordPage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const setAccessToken = useAuthStore((state) => state.setAccessToken)
  const { refreshPermissions } = usePermissions()

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => changePassword({ currentPassword, newPassword }),
    onSuccess: async ({ accessToken }) => {
      // Remplacer le token AVANT tout autre appel : l'ancien vient d'être révoqué
      // côté serveur, refreshPermissions() et les queries de la home échoueraient
      // sinon (bug "Impossible de charger..." juste après le 1er changement de mdp).
      if (accessToken) setAccessToken(accessToken)
      if (user) setUser({ ...user, mustChangePassword: false })
      await refreshPermissions()
      if (user?.role !== "director") {
        navigate(resolveHomeForRole(user?.role), { replace: true })
        return
      }
      // Un directeur d'école neuve est d'abord accueilli, puis passe à l'assistant de configuration.
      const home = await resolveDirectorHomeRoute()
      navigate(home === "/onboarding" ? WELCOME_PATH : home, { replace: true })
    },
    onError: (error) => {
      setErrorMessage(userMessageOf(error, "Impossible de modifier le mot de passe."))
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    const validationError = validateNewPassword(newPassword)
    if (validationError) {
      setErrorMessage(validationError)
      return
    }
    if (newPassword === currentPassword) {
      setErrorMessage("Le nouveau mot de passe doit être différent du temporaire.")
      return
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("Les deux mots de passe ne correspondent pas.")
      return
    }

    mutation.mutate()
  }

  return (
    <div className="mx-auto mt-6 w-full max-w-md px-4">
      {/* En-tête */}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <KeyRound className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-foreground">Sécurisez votre compte</h1>
          <p className="text-sm text-muted-foreground">
            Choisissez un mot de passe personnel pour continuer.
          </p>
        </div>
      </div>

      {/* Règles visibles */}
      <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
        <p className="mb-1 font-medium">Exigences du mot de passe :</p>
        <ul className="space-y-0.5 list-disc list-inside">
          <li>Au moins {PASSWORD_MIN_LENGTH} caractères</li>
          <li>Au moins une lettre majuscule (A–Z)</li>
          <li>Au moins un chiffre (0–9)</li>
        </ul>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium" htmlFor="first-login-current-password">
            Mot de passe temporaire
          </Label>
          <PasswordInput
              id="first-login-current-password"
              className="h-12 pr-11 text-base"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm font-medium" htmlFor="first-login-new-password">
            Nouveau mot de passe
          </Label>
          <PasswordInput
              id="first-login-new-password"
              className="h-12 pr-11 text-base"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm font-medium" htmlFor="first-login-confirm-password">
            Confirmer le nouveau mot de passe
          </Label>
          <PasswordInput
              id="first-login-confirm-password"
              className="h-12 pr-11 text-base"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
          />
        </div>

        {errorMessage ? (
          <Alert variant="destructive">
            <AlertDescription className="text-sm">{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <Button type="submit" className="h-12 w-full text-base" disabled={mutation.isPending}>
          {mutation.isPending ? (
            <span className="flex items-center gap-2">
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              Enregistrement…
            </span>
          ) : (
            "Mettre à jour le mot de passe"
          )}
        </Button>
      </form>
    </div>
  )
}
