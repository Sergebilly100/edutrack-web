import { Check, Circle } from "lucide-react"

import { cn } from "@/lib/utils"
import { PASSWORD_RULES } from "@/shared/lib/password-rules"

type PasswordChecklistProps = {
  password: string
  /** Saisie de confirmation : ajoute la ligne « Les deux saisies sont identiques ». */
  confirmation?: string
  /** Mot de passe actuel : ajoute la ligne « Différent du mot de passe temporaire ». */
  temporary?: string
  id?: string
  className?: string
}

/** Contraintes du mot de passe, cochées au fil de la saisie. */
export function PasswordChecklist({ password, confirmation, temporary, id, className }: PasswordChecklistProps) {
  const items = [
    ...PASSWORD_RULES.map((rule) => ({ id: rule.id as string, label: rule.label as string, met: rule.test(password) })),
    ...(temporary === undefined
      ? []
      : [{ id: "different", label: "Différent du mot de passe temporaire", met: password.length > 0 && password !== temporary }]),
    ...(confirmation === undefined
      ? []
      : [{ id: "match", label: "Les deux saisies sont identiques", met: password.length > 0 && password === confirmation }]),
  ]

  return (
    <div id={id} className={cn("rounded-lg border bg-muted/40 px-4 py-3 text-sm", className)}>
      <p className="mb-2 font-medium text-foreground">Exigences du mot de passe</p>
      <ul className="space-y-1.5" aria-live="polite">
        {items.map((item) => (
          <li
            key={item.id}
            data-met={item.met}
            className={cn("flex items-center gap-2", item.met ? "text-green-700 dark:text-green-400" : "text-muted-foreground")}
          >
            {item.met ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Circle className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span>{item.label}</span>
            <span className="sr-only">{item.met ? " : respecté" : " : à respecter"}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
