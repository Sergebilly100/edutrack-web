import { useEffect } from "react"

export const APP_NAME = "IvoirEdu"

/** « Élèves · IvoirEdu » ; le nom seul quand la page n'a pas de titre. */
export const formatDocumentTitle = (title?: string | null): string => {
  const clean = title?.trim()
  return clean ? `${clean} · ${APP_NAME}` : APP_NAME
}

/**
 * Titre de l'onglet par page (audit UI du 06/12, 2.4) : lecteurs d'écran, historique et onglets distinguent
 * enfin les écrans. Appelé par les en-têtes communs (PageHeader, PageLayout, bandeau professeur) ; au démontage,
 * le titre revient au nom de l'application pour ne pas laisser celui de la page quittée.
 */
export function useDocumentTitle(title?: string | null): void {
  useEffect(() => {
    document.title = formatDocumentTitle(title)
    return () => {
      document.title = APP_NAME
    }
  }, [title])
}
