import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Tokens ajoutés dans tailwind.config.js (espace professeur) : sans cette déclaration, tailwind-merge prendrait
// « text-item » pour une couleur (et l'écraserait par « text-band-foreground »), et ne saurait pas que
// « rounded-card » remplace « rounded-md ».
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["screen-title", "section", "item", "stat", "figure", "figure-md", "figure-unit"],
      radius: ["card", "field", "button", "band", "nav"],
      shadow: ["soft", "nav"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
