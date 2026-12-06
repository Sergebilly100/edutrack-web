import { Component, type ErrorInfo, type ReactNode } from "react"
import { CircleAlert, RotateCcw } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

type Props = {
  /** Nom de la carte, repris dans le message : « Impossible d’afficher <label> ». */
  label: string
  children: ReactNode
}

type State = { failed: boolean }

/**
 * Isole une carte : une réponse inattendue du serveur (forme changée, champ absent) ne fait tomber que
 * cette carte, pas toute l'application (défaut du 05/12 : l'écran restait figé sur le logo).
 */
export class CardErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[CardErrorBoundary] ${this.props.label}`, error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Alert variant="error">
        <CircleAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Impossible d’afficher {this.props.label}</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>Le reste de la page fonctionne. Réessayez ; si le problème persiste, rechargez la page.</p>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => this.setState({ failed: false })}>
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
            Réessayer
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
}
