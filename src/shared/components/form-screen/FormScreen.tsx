import type { ReactNode } from "react"

/**
 * Habillage commun des écrans de saisie refondus (caisse, nouvelle inscription) : police, rayons et fond
 * de la classe `form-screen`, étendus jusqu'aux bords de la zone de contenu.
 */
export const FormScreen = ({ children }: { children: ReactNode }) => (
  <div className="form-screen -mx-4 -mb-4 min-h-full bg-background px-4 pb-4 md:-mx-6 md:-mb-6 md:px-6 md:pb-6">{children}</div>
)
