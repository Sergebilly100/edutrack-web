import * as React from "react"
import { Eye, EyeOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type PasswordInputProps = Omit<React.ComponentProps<typeof Input>, "type"> & {
  /** Classes du bouton afficher/masquer (couleurs propres à chaque écran). */
  toggleClassName?: string
}

/**
 * Champ mot de passe avec bouton afficher/masquer, assemblé à partir des composants shadcn
 * `Input` et `Button`. Audit F-T11-09 : remplace 9 copies d'un `<button>` natif réparties dans
 * les pages de connexion et de premier mot de passe.
 */
export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, toggleClassName, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false)
    return (
      <div className="relative">
        <Input ref={ref} type={visible ? "text" : "password"} className={cn("pr-11", className)} {...props} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
          className={cn(
            "absolute right-0 top-0 h-full w-11 rounded-l-none text-muted-foreground/60 hover:translate-y-0 hover:bg-transparent hover:text-muted-foreground active:scale-100",
            toggleClassName
          )}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    )
  }
)
PasswordInput.displayName = "PasswordInput"
