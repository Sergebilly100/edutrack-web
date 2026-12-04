import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"

export function SuggestionChips({ label, suggestions, onPick }: { label: string; suggestions: ReadonlyArray<string>; onPick: (name: string) => void }) {
  if (suggestions.length === 0) return null
  return (
    <div className="space-y-2" role="group" aria-label={label}>
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((name) => (
          <Button key={name} type="button" variant="outline" className="h-auto min-h-8 gap-2 whitespace-normal rounded-full text-left font-normal" onClick={() => onPick(name)}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />{name}
          </Button>
        ))}
      </div>
    </div>
  )
}
