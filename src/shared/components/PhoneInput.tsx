import { forwardRef, type ChangeEvent, type ComponentPropsWithoutRef, type KeyboardEvent } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { fromPhoneInputText, PHONE_PLACEHOLDER, PHONE_PREFIX, toPhoneInputText } from "@/shared/utils/phone"

type PhoneInputProps = Omit<ComponentPropsWithoutRef<typeof Input>, "value" | "onChange" | "type" | "inputMode" | "maxLength"> & {
  /** Valeur du formulaire : `225` + chiffres saisis, ou `""`. */
  value: string
  onValueChange: (value: string) => void
}

/** Position du curseur juste après le n-ième chiffre du texte groupé. */
const caretAfterDigits = (text: string, count: number): number => {
  let seen = 0
  for (let index = 0; index < text.length && count > 0; index += 1) {
    if (/\d/.test(text[index]) && ++seen === count) return index + 1
  }
  return count > 0 ? text.length : 0
}

/** Champ téléphone commun : préfixe `+225` fixe, chiffres groupés par deux pendant la saisie. */
export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  { value, onValueChange, onKeyDown, className, placeholder = PHONE_PLACEHOLDER, ...props },
  ref,
) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const next = fromPhoneInputText(input.value)
    const digitsBefore = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length
    // Réécrit le champ ici pour que le curseur reste à sa place après le regroupement.
    input.value = toPhoneInputText(next)
    const caret = caretAfterDigits(input.value, digitsBefore)
    input.setSelectionRange(caret, caret)
    onValueChange(next)
  }

  // Effacer à côté d'un espace doit effacer le chiffre voisin, pas l'espace.
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const { selectionStart: start, selectionEnd: end } = input
    if (start !== null && start === end) {
      if (event.key === "Backspace" && input.value[start - 1] === " ") input.setSelectionRange(start - 1, start - 1)
      if (event.key === "Delete" && input.value[start] === " ") input.setSelectionRange(start + 1, start + 1)
    }
    onKeyDown?.(event)
  }

  const text = toPhoneInputText(value)
  // Un ancien numéro étranger est montré tel quel : le préfixe ivoirien le dénaturerait.
  const prefixed = !text.startsWith("+")

  return (
    <div className="relative">
      <Input
        {...props}
        ref={ref}
        type="tel"
        inputMode="tel"
        placeholder={placeholder}
        className={cn(className, prefixed && "pl-14")}
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      {/* Après le champ et au-dessus : au focus, le champ se soulève et recouvrirait le préfixe. */}
      {prefixed ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-base text-muted-foreground md:text-sm">
          {PHONE_PREFIX}
        </span>
      ) : null}
    </div>
  )
})
