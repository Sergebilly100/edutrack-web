import { create } from "zustand"

type BootState = {
  /** La restauration s'est terminée sans aucune réponse du serveur et sans session mémorisée. */
  noResponse: boolean
  /** Compte pour lequel « Continuer hors ligne » a été choisi pendant que le serveur ne répondait pas. */
  continuedUserId: string | null
  setNoResponse: () => void
  setContinuedUserId: (userId: string) => void
  reset: () => void
}

export const useBootStore = create<BootState>()((setState) => ({
  noResponse: false,
  continuedUserId: null,
  setNoResponse: () => setState({ noResponse: true }),
  setContinuedUserId: (continuedUserId) => setState({ continuedUserId }),
  reset: () => setState({ noResponse: false, continuedUserId: null }),
}))
