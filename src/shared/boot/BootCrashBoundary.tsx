import { Component, type ErrorInfo, type ReactNode } from "react"

type Props = {
  /** Prévient l'écran d'ouverture, qui propose alors « Réessayer ». */
  onCrash: () => void
  children: ReactNode
}

type State = { crashed: boolean }

/**
 * Le premier écran a échoué (code introuvable, erreur de rendu) : sans cette garde, React démontait toute
 * l'application et la coque du logo restait seule à l'écran.
 */
export class BootCrashBoundary extends Component<Props, State> {
  state: State = { crashed: false }

  static getDerivedStateFromError(): State {
    return { crashed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[BootCrashBoundary]", error, info.componentStack)
    this.props.onCrash()
  }

  render(): ReactNode {
    return this.state.crashed ? null : this.props.children
  }
}
