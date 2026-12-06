import { Link, useLocation } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { useDocumentTitle } from "@/shared/hooks/useDocumentTitle"

/**
 * Adresse inconnue pour un utilisateur connecté (audit UI du 06/12, 3.7) : la redirection silencieuse vers le
 * tableau de bord laissait croire qu'un lien partagé ou un favori était valide. On dit ce qui s'est passé et on
 * propose le retour à l'accueil du rôle.
 */
export function NotFoundPage({ homePath }: { homePath: string }) {
  const { pathname } = useLocation()
  useDocumentTitle("Page introuvable")
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-4 text-center">
        <p className="text-sm font-medium text-muted-foreground">Erreur 404</p>
        <h1 className="text-2xl font-semibold tracking-tight">Page introuvable</h1>
        <p className="text-muted-foreground">
          L’adresse <span className="break-all font-mono text-sm text-foreground">{pathname}</span> ne correspond à aucune page.
          Le lien est peut-être ancien ou mal recopié.
        </p>
        <Button asChild className="min-h-12 w-full sm:w-auto">
          <Link to={homePath} replace>Retour à l’accueil</Link>
        </Button>
      </div>
    </main>
  )
}
