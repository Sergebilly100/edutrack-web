import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Navigate, useNavigate } from "react-router-dom"
import { KeyRound } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { changeParentPassword } from "@/modules/parent-portal/parent.api"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { PARENT_WELCOME_PATH } from "@/modules/welcome/welcome.paths"
import { PasswordInput } from "@/shared/components/PasswordInput"
import { PARENT_PRIMARY_BUTTON, ParentCard } from "./ParentUi"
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

export default function ParentFirstLoginPasswordPage() {
  const navigate = useNavigate()
  const user = useParentAuthStore((state) => state.user)
  const setUser = useParentAuthStore((state) => state.setUser)

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  // Décidé à l'arrivée : après l'enregistrement, c'est la page elle-même qui conduit vers la présentation.
  const [arrivedToChangePassword] = useState(() => user?.mustChangePassword === true)

  const mutation = useMutation({
    mutationFn: changeParentPassword,
    onSuccess: () => {
      if (user) setUser({ ...user, mustChangePassword: false })
      navigate(PARENT_WELCOME_PATH, { replace: true })
    },
    onError: (error) => {
      setErrorMessage(
        userMessageOf(error, "Impossible de modifier le mot de passe.")
      )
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
    if (newPassword !== confirmPassword) {
      setErrorMessage("Les deux mots de passe ne correspondent pas.")
      return
    }

    mutation.mutate({ current_password: currentPassword, new_password: newPassword })
  }

  if (!arrivedToChangePassword) return <Navigate to="/parent/dashboard" replace />

  return (
    <div className="flex items-start justify-center">
      <ParentCard className="w-full max-w-md">
        {/* En-tête */}
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-primary text-primary-foreground">
            <KeyRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-section font-extrabold text-foreground">Sécurisez votre compte</h1>
            <p className="text-sm text-muted-foreground">
              Choisissez un mot de passe personnel pour continuer.
            </p>
          </div>
        </div>

        {/* Règles visibles */}
        <div className="mb-5 rounded-field border border-info-border bg-info-tint px-4 py-3 text-xs text-brand-strong">
          <p className="mb-1 font-medium">Exigences du mot de passe :</p>
          <ul className="space-y-0.5 list-disc list-inside">
            <li>Au moins {PASSWORD_MIN_LENGTH} caractères</li>
            <li>Au moins une lettre majuscule (A–Z)</li>
            <li>Au moins un chiffre (0–9)</li>
          </ul>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {/* Mot de passe temporaire */}
          <div className="space-y-1.5">
            <Label htmlFor="first-login-current-password" className="text-sm font-bold">
              Mot de passe temporaire
            </Label>
            <PasswordInput
                id="first-login-current-password"
                className="h-12 rounded-field border-input pr-11 text-base shadow-none"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
            />
          </div>

          {/* Nouveau mot de passe */}
          <div className="space-y-1.5">
            <Label htmlFor="first-login-new-password" className="text-sm font-bold">
              Nouveau mot de passe
            </Label>
            <PasswordInput
                id="first-login-new-password"
                className="h-12 rounded-field border-input pr-11 text-base shadow-none"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                required
            />
          </div>

          {/* Confirmation */}
          <div className="space-y-1.5">
            <Label htmlFor="first-login-confirm-password" className="text-sm font-bold">
              Confirmer le nouveau mot de passe
            </Label>
            <PasswordInput
                id="first-login-confirm-password"
                className="h-12 rounded-field border-input pr-11 text-base shadow-none"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
            />
          </div>

          {errorMessage ? (
            <Alert variant="destructive">
              <AlertDescription className="text-sm">{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            className={PARENT_PRIMARY_BUTTON}
            disabled={mutation.isPending}
          >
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
      </ParentCard>
    </div>
  )
}
