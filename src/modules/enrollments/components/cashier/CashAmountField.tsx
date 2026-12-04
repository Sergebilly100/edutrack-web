import { useLayoutEffect, useRef, type ChangeEvent, type ClipboardEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { formatFcfa } from "@/shared/utils/formatting"
import { caretAfterDigits, formatAmount, groupThousands, toAmountDigits, toPastedAmountDigits } from "../../cash-payment.helpers"
import { fieldClass, FieldError, invalidFieldClass } from "@/shared/components/form-screen/field-styles"

type Props = {
  /** Chiffres seuls, sans séparateur : la valeur envoyée au serveur. */
  value: string
  onChange: (digits: string) => void
  onBlur: () => void
  onShortcut: (amount: number) => void
  minimum: number
  maximum: number
  error: string | null
}

export function CashAmountField({ value, onChange, onBlur, onShortcut, minimum, maximum, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const formatted = groupThousands(value)
  // Les montants proposés restent entiers, et à l'intérieur de la plage.
  const lowest = Math.ceil(minimum)
  const highest = Math.floor(maximum)

  useLayoutEffect(() => {
    if (caret.current === null || !inputRef.current) return
    const position = caretAfterDigits(formatted, caret.current)
    inputRef.current.setSelectionRange(position, position)
    caret.current = null
  })

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value
    const position = event.target.selectionStart ?? raw.length
    let digits = toAmountDigits(raw)
    let before = raw.slice(0, position).replace(/\D/g, "").length
    // Effacer un séparateur efface le chiffre voisin, sinon la touche semble sans effet.
    const inputType = (event.nativeEvent as InputEvent).inputType
    if (digits === value && raw.length < formatted.length) {
      if (inputType === "deleteContentBackward" && before > 0) {
        digits = digits.slice(0, before - 1) + digits.slice(before)
        before -= 1
      } else if (inputType === "deleteContentForward") {
        digits = digits.slice(0, before) + digits.slice(before + 1)
      }
    }
    caret.current = before
    onChange(toAmountDigits(digits))
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text")
    if (!/[.,]\d{1,2}\s*(?:F\s*CFA)?\s*$/i.test(pasted)) return
    event.preventDefault()
    onChange(toPastedAmountDigits(pasted))
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="enrollment-payment-amount" className="text-sm font-bold">Montant reçu <span className="text-danger-strong">*</span></Label>
      <div className="relative">
        <Input
          ref={inputRef}
          id="enrollment-payment-amount"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby="enrollment-payment-amount-help"
          className={cn(fieldClass, "h-14 pr-20 text-[1.375rem] font-extrabold tabular-nums placeholder:text-base placeholder:font-medium md:text-[1.375rem]", error && invalidFieldClass)}
          value={formatted}
          onChange={handleChange}
          onPaste={handlePaste}
          onBlur={onBlur}
          placeholder="Ex. 25 000"
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-5 flex items-center text-sm font-bold text-muted-foreground">FCFA</span>
      </div>
      <div id="enrollment-payment-amount-help">
        {error
          ? <FieldError>{error}</FieldError>
          : <p className="text-[0.8125rem] text-muted-foreground">{lowest > 0 ? `Entre ${formatAmount(lowest)} et ${formatFcfa(highest)}.` : `Au plus ${formatFcfa(highest)}.`}</p>}
      </div>
      <div role="group" aria-label="Raccourcis" className="flex flex-wrap items-center gap-2 pt-1">
        <span aria-hidden="true" className="text-xs font-bold text-muted-foreground">Raccourcis</span>
        {lowest > 0 ? <Button type="button" variant="outline" className="min-h-11 rounded-full px-5 font-bold" onClick={() => onShortcut(lowest)}>Minimum · {formatAmount(lowest)}</Button> : null}
        {highest > 0 ? <Button type="button" variant="outline" className="min-h-11 rounded-full px-5 font-bold" onClick={() => onShortcut(highest)}>Solde complet · {formatAmount(highest)}</Button> : null}
      </div>
    </div>
  )
}
