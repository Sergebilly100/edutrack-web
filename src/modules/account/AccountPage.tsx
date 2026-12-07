import { useId, useRef, useState, type ComponentProps } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { Camera, ChevronDown, Eye, EyeOff, KeyRound, Lock, UserRound } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { getInitials } from "@/shared/utils/avatar"
import { fileToProfilePhotoDataUrl } from "@/shared/utils/profile-photo"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { useToast } from "@/components/ui/use-toast"
import { updateMyProfile } from "@/modules/auth/auth.api"
import { changePassword } from "@/modules/settings/settings.api"
import { OfflineGuard, OfflineIndicator } from "@/shared/components"
import { AideButton } from "@/shared/aide/AideButton"
import { TEACHER_BAND_OVERLAP, TeacherBandBridge, TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { PasswordChecklist } from "@/shared/components/PasswordChecklist"
import { passwordRuleError } from "@/shared/lib/password-rules"
import { useAuthStore } from "@/shared/store/auth.store"
import { normalizeIvorianPhone, PHONE_CI_REGEX, PHONE_INVALID_MESSAGE } from "@/shared/utils/phone"
import { cn } from "@/lib/utils"
import { userMessageOf } from "@/shared/api/api-error"
import { PhoneInput } from "@/shared/components/PhoneInput"

const profileSchema = z.object({
  name: z.string().trim().min(2, "Nom requis"),
  // Même règle que l'API : numéro ivoirien complet (10 chiffres, avec ou sans +225), car il sert à se connecter et aux SMS.
  phone: z
    .string()
    .trim()
    .refine((value) => PHONE_CI_REGEX.test(normalizeIvorianPhone(value)), PHONE_INVALID_MESSAGE),
})

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Mot de passe actuel requis"),
    newPassword: z.string().superRefine((value, ctx) => {
      const message = passwordRuleError(value)
      if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message })
    }),
    confirmPassword: z.string().min(1, "Confirmation requise"),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "La confirmation ne correspond pas",
  })

type ProfileValues = z.infer<typeof profileSchema>
type PasswordValues = z.infer<typeof passwordSchema>


/** Champ mot de passe avec bouton œil : le type bascule entre masqué et visible. */
function PasswordInput({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input type={visible ? "text" : "password"} className={cn("pr-14", className)} {...props} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute right-1 top-1/2 h-11 w-11 -translate-y-1/2 text-muted-foreground hover:translate-y-[-50%] hover:bg-transparent"
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    </div>
  )
}

export default function AccountPage() {
  const { toast } = useToast()
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const setAccessToken = useAuthStore((state) => state.setAccessToken)
  const [photoPreview, setPhotoPreview] = useState(user?.profilePhotoUrl ?? "")
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)
  const [passwordOpen, setPasswordOpen] = useState(user?.role !== "teacher")
  const photoInputId = useId()
  const emailInputId = useId()
  const emailHelpId = useId()
  const photoInputRef = useRef<HTMLInputElement>(null)

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name ?? "",
      phone: normalizeIvorianPhone(user?.phone ?? ""),
    },
  })

  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  })

  const [newPasswordValue, confirmPasswordValue] = useWatch({
    control: passwordForm.control,
    name: ["newPassword", "confirmPassword"],
  })

  const profileMutation = useMutation({
    mutationFn: (values: ProfileValues) =>
      updateMyProfile({
        name: values.name,
        phone: normalizeIvorianPhone(values.phone),
        profilePhotoUrl: photoPreview || null,
      }),
    onSuccess: (updatedUser) => {
      if (!user) {
        return
      }

      setUser({
        ...user,
        name: updatedUser.name,
        phone: updatedUser.phone,
        profilePhotoUrl: updatedUser.profilePhotoUrl,
      })
      // Le formulaire repart de ce qui vient d'être enregistré : « Enregistrer » se grise tant que rien ne change.
      profileForm.reset({ name: updatedUser.name, phone: normalizeIvorianPhone(updatedUser.phone ?? "") })
      toast({ title: "Profil mis à jour" })
    },
    onError: (error) => {
      const message = userMessageOf(error, "Impossible de mettre à jour le profil.")
      toast({
        title: "Erreur",
        description: message,
        variant: "destructive",
      })
    },
  })

  const passwordMutation = useMutation({
    mutationFn: (values: PasswordValues) =>
      changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    onSuccess: ({ accessToken }) => {
      // Le backend a révoqué l'ancien token : on adopte le nouveau pour que la
      // session courante reste valide après le changement de mot de passe.
      if (accessToken) setAccessToken(accessToken)
      passwordForm.reset()
      setPasswordFeedback({ type: "success", message: "Mot de passe mis à jour" })
      toast({ title: "Mot de passe modifié" })
    },
    onError: (error) => {
      const message =
        userMessageOf(error, "Impossible de modifier le mot de passe.")
      setPasswordFeedback({ type: "error", message })
      toast({
        title: "Erreur",
        description: message,
        variant: "destructive",
      })
    },
  })

  const watchedName = useWatch({ control: profileForm.control, name: "name" })
  const avatarInitials = getInitials(watchedName || user?.name || "")
  const isTeacher = user?.role === "teacher"
  const hasProfileChanges = profileForm.formState.isDirty || photoPreview !== (user?.profilePhotoUrl ?? "")

  if (!user) {
    return null
  }

  // Habillage de l'espace professeur (maquette) : champs de 48 px, rayons et couleurs des tokens du thème.
  const fieldClass = isTeacher ? "h-10 rounded-field border-input text-base shadow-none" : ""
  const labelClass = isTeacher ? "text-sm font-semibold" : ""
  const cardClass = isTeacher ? "min-w-0 rounded-card border-0 shadow-soft" : "min-w-0 overflow-hidden border border-border shadow-sm"

  return (
    <>
      <OfflineIndicator />
      <div className={cn("mx-auto w-full min-w-0 max-w-5xl space-y-4 animate-fade-in", isTeacher ? "" : "py-1 md:py-2")}>
        {isTeacher ? (
          <>
            <TeacherPageBand eyebrow="Espace personnel" title="Mon compte" subtitle="Vos coordonnées et vos accès personnels." />
            <TeacherBandBridge />
          </>
        ) : (
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Espace personnel</p>
              <h1 className="text-2xl font-semibold tracking-tight">Mon compte</h1>
              <p className="text-sm text-muted-foreground">Gérez votre profil et vos accès personnels.</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <AideButton compact />
            </div>
          </header>
        )}

        <Card className={cn(cardClass, isTeacher && TEACHER_BAND_OVERLAP)}>
          {!isTeacher ? <CardHeader className="border-b pb-5"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span><div><CardTitle className="text-lg font-semibold">Profil</CardTitle><CardDescription className="mt-1">Ces informations sont visibles dans votre espace de travail.</CardDescription></div></div></CardHeader> : null}
          <CardContent className={cn("space-y-5", isTeacher ? "p-4" : "pt-5")}>
            <div className={cn("flex gap-3", isTeacher ? "flex-col" : "items-center")}>
              <div className="flex min-w-0 items-center gap-4">
                <Avatar className={cn("shrink-0", isTeacher ? "h-[72px] w-[72px]" : "h-14 w-14")}>
                  <AvatarImage src={photoPreview || undefined} alt={user.name} />
                  <AvatarFallback className={cn("font-extrabold", isTeacher ? "bg-brand-soft text-2xl text-brand-strong" : "text-sm font-semibold")}>{avatarInitials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className={cn("truncate", isTeacher ? "text-section font-extrabold" : "font-medium")}>{watchedName || user.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{user.email ?? "Adresse e-mail non renseignée"}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn("shrink-0", isTeacher ? "h-10 w-full rounded-button border-input bg-card text-item font-semibold shadow-none hover:translate-y-0" : "min-h-10")}
                aria-label="Changer la photo de profil"
                onClick={() => photoInputRef.current?.click()}
              >
                <Camera className={isTeacher ? "mr-2 !size-5" : "mr-1.5 h-4 w-4"} aria-hidden="true" />
                {isTeacher ? "Changer la photo" : "Photo"}
              </Button>
              <Input
                id={photoInputId}
                ref={photoInputRef}
                className="!absolute !h-px !w-px overflow-hidden !p-0 opacity-0"
                type="file"
                accept="image/*"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (!file) {
                    return
                  }

                  void fileToProfilePhotoDataUrl(file)
                    .then(setPhotoPreview)
                    .catch(() =>
                      toast({
                        title: "Photo illisible",
                        description: "Choisissez une autre image.",
                        variant: "destructive",
                      })
                    )
                }}
              />
            </div>

            <Form {...profileForm}>
              <form id="teacher-profile-form" className="space-y-5 border-t pt-5" onSubmit={profileForm.handleSubmit((values) => profileMutation.mutate(values))}>
                <div className={cn("grid gap-4", !isTeacher && "sm:grid-cols-2")}>
                <FormField
                  control={profileForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={labelClass}>Nom complet</FormLabel>
                      <FormControl>
                        <Input className={fieldClass} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={profileForm.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={labelClass}>Numéro de téléphone</FormLabel>
                      <FormControl>
                        <PhoneInput autoComplete="tel" className={fieldClass} ref={field.ref} name={field.name} onBlur={field.onBlur} value={field.value} onValueChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                </div>

                <div className="space-y-2">
                  <label htmlFor={emailInputId} className={cn("block text-sm font-medium", labelClass)}>Email</label>
                  <div className="relative">
                    <Input
                      id={emailInputId}
                      type="email"
                      value={user.email ?? ""}
                      disabled
                      readOnly
                      aria-describedby={emailHelpId}
                      className={cn(fieldClass, isTeacher && "pr-12")}
                    />
                    {isTeacher ? <Lock className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /> : null}
                  </div>
                  <p id={emailHelpId} className="text-xs text-muted-foreground">L&apos;email n&apos;est pas modifiable.</p>
                </div>

                <div className="flex justify-end border-t pt-4">
                  <OfflineGuard>
                    <Button
                      type="submit"
                      className={cn("w-full sm:w-auto", isTeacher ? "h-[52px] rounded-button text-item font-bold sm:w-full" : "min-h-10")}
                      disabled={profileMutation.isPending || (isTeacher && !hasProfileChanges)}
                    >
                      {profileMutation.isPending ? "Mise à jour..." : "Enregistrer le profil"}
                    </Button>
                  </OfflineGuard>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        <Collapsible open={passwordOpen} onOpenChange={setPasswordOpen}>
        <Card className={cn(isTeacher ? "rounded-card border-0 shadow-soft" : "border border-border shadow-sm")}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className={cn("h-auto min-h-16 w-full justify-between px-4 py-3 text-left hover:translate-y-0 active:scale-100", isTeacher ? "rounded-card" : "rounded-lg")}>
              <span className="flex min-w-0 items-center gap-3">
                <span className={cn("flex shrink-0 items-center justify-center text-foreground", isTeacher ? "h-11 w-11 rounded-field bg-field-disabled" : "h-10 w-10 rounded-md bg-muted")} aria-hidden="true"><KeyRound className="h-5 w-5" /></span>
                <span className="min-w-0">
                  <span className={cn("block truncate font-semibold", isTeacher ? "text-section font-extrabold" : "text-lg")}>Sécurité</span>
                  <span className="mt-0.5 block truncate text-sm font-normal text-muted-foreground">Modifier votre mot de passe</span>
                </span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${passwordOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
          <CardContent className={cn("border-t", isTeacher ? "p-4" : "pt-5")}>
            {passwordFeedback ? (
              <Alert variant={passwordFeedback.type === "error" ? "destructive" : "default"} className="mb-4">
                <AlertDescription>{passwordFeedback.message}</AlertDescription>
              </Alert>
            ) : null}
            <Form {...passwordForm}>
              <form
                className="space-y-5"
                onSubmit={passwordForm.handleSubmit((values) => {
                  setPasswordFeedback(null)
                  passwordMutation.mutate(values)
                })}
              >
                <FormField
                  control={passwordForm.control}
                  name="currentPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={labelClass}>Mot de passe actuel</FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="current-password" className={fieldClass} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={passwordForm.control}
                  name="newPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={labelClass}>Nouveau mot de passe</FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="new-password" className={fieldClass} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={passwordForm.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={labelClass}>Confirmer le nouveau mot de passe</FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="new-password" className={fieldClass} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <PasswordChecklist password={newPasswordValue} confirmation={confirmPasswordValue} />

                <div className="flex justify-end border-t pt-4">
                  <OfflineGuard>
                    <Button type="submit" className={cn("w-full sm:w-auto", isTeacher ? "h-[52px] rounded-button text-item font-bold sm:w-full" : "min-h-10")} disabled={passwordMutation.isPending}>
                      {passwordMutation.isPending ? "Mise à jour..." : "Changer le mot de passe"}
                    </Button>
                  </OfflineGuard>
                </div>
              </form>
            </Form>
          </CardContent>
          </CollapsibleContent>
        </Card>
        </Collapsible>

      </div>
    </>
  )
}
