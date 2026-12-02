import { useState } from "react"
import { useNavigate } from "react-router-dom"

import { Skeleton } from "@/components/ui/skeleton"
import { UNREACHABLE_ILLUSTRATION } from "@/shared/boot/BootUnreachableScreen"
import { useAuthStore } from "@/shared/store/auth.store"
import { FeatureList } from "./components/FeatureList"
import { StaffRail } from "./components/StaffRail"
import { WelcomeSlide } from "./components/WelcomeSlide"
import { groupIllustration, groupWindows, illustrationPath, staffScreens } from "./staff-windows"
import { useStaffAccess } from "./useStaffAccess"

type StaffWelcomeProps = {
  /** `ready` : première connexion ; `replay` : « Revoir la présentation » depuis l'aide. */
  mode: "ready" | "replay"
}

/** Présentation du personnel : uniquement les fonctions actives selon ses droits, quel que soit son poste. */
export default function StaffWelcome({ mode }: StaffWelcomeProps) {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const access = useStaffAccess()
  const [index, setIndex] = useState(0)
  const isReplay = mode === "replay"
  const leave = () => navigate(isReplay ? "/aide" : "/dashboard", { replace: true })
  const leaveLabel = isReplay ? "Retour à l’aide" : "Aller au tableau de bord"

  if (access.state === "loading") {
    return <Skeleton className="m-6 h-72" aria-label="Chargement de vos accès" />
  }
  if (access.state === "error") {
    return (
      <WelcomeSlide
        index={0}
        total={1}
        title="Impossible de lire vos accès"
        description="Vérifiez votre connexion, puis réessayez."
        illustration={UNREACHABLE_ILLUSTRATION}
        primary={{ label: access.isRetrying ? "Nouvelle tentative…" : "Réessayer", onClick: access.retry }}
        secondary={{ label: leaveLabel, onClick: leave }}
      />
    )
  }

  const { windows } = access
  if (windows.length === 0) {
    return (
      <WelcomeSlide
        index={0}
        total={1}
        title="Votre compte est prêt"
        description="Aucune fenêtre ne vous est encore ouverte. Demandez à la direction."
        illustration={illustrationPath("personnel-sans-acces")}
        primary={{ label: leaveLabel, onClick: leave }}
      />
    )
  }

  const screens = staffScreens(windows)
  const total = screens.length + 1
  // Les droits peuvent changer pendant la présentation : la position reste dans les écrans existants.
  const position = Math.min(index, total - 1)
  const isLast = position === total - 1
  const next = isLast
    ? { label: isReplay ? "Terminer" : "Entrer dans IvoirEdu", onClick: leave }
    : { label: "Suivant", onClick: () => setIndex(position + 1) }

  if (position === 0) {
    return (
      <WelcomeSlide
        index={0}
        total={total}
        title={user?.name ? `Bonjour, ${user.name}` : "Bonjour"}
        description="En plus du tableau de bord, la direction vous a ouvert :"
        illustration={illustrationPath("personnel-bienvenue")}
        primary={{ label: "Voir mes espaces", onClick: () => setIndex(1) }}
        onSkip={leave}
      >
        <ul className="space-y-2 text-left" aria-label="Espaces ouverts">
          {groupWindows(windows).map(({ group, windows: entries }) => (
            <li key={group} className="rounded-lg border border-border bg-card px-3 py-2">
              <span className="block text-sm font-semibold text-foreground">{group}</span>
              <span className="block text-xs text-muted-foreground lg:text-sm">{entries.map((entry) => entry.label).join(", ")}</span>
            </li>
          ))}
        </ul>
      </WelcomeSlide>
    )
  }

  const screen = screens[position - 1]
  const back = () => setIndex(position - 1)

  if (screen.kind === "window") {
    const { window: current } = screen
    return (
      <WelcomeSlide
        index={position}
        total={total}
        title={current.label}
        description={`${current.group} · ${current.text}`}
        illustration={current.illustration}
        aside={<StaffRail windows={windows} currentHref={current.href} />}
        primary={next}
        onBack={back}
        onSkip={leave}
      />
    )
  }

  return (
    <WelcomeSlide
      index={position}
      total={total}
      title={screen.group}
      description={screen.windows.length > 1 ? "Vos fenêtres dans cet espace." : "Votre fenêtre dans cet espace."}
      illustration={groupIllustration(screen)}
      hideIllustrationOnPhone={screen.windows.length > 5}
      primary={next}
      onBack={back}
      onSkip={leave}
    >
      <FeatureList columns={screen.windows.length > 4 ? 2 : 1} features={screen.windows.map((entry) => ({ icon: entry.icon, title: entry.label, text: entry.text }))} />
    </WelcomeSlide>
  )
}
