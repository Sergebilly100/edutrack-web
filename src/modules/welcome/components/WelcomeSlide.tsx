import { useEffect, useId, useRef, type ReactNode } from "react"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { TOUCH_BUTTON } from "@/shared/lib/touch-target"

type Action = { label: string; onClick: () => void }

export type WelcomeSlideProps = {
  /** Position dans le parcours (à partir de 0) et nombre d'écrans. */
  index: number
  total: number
  title: string
  description: string
  /** Illustration décorative : le titre et le texte disent la même chose. */
  illustration?: string
  /** Aperçu d'un écran, à la place d'une illustration ; `height` : hauteur pour 1200 px de large. */
  preview?: { src: string; alt: string; caption: string; height: number }
  /** Repère affiché à gauche sur ordinateur seulement (liste des espaces du personnel). */
  aside?: ReactNode
  /** Écran chargé : sur téléphone, la place va au contenu. */
  hideIllustrationOnPhone?: boolean
  children?: ReactNode
  primary: Action
  secondary?: Action
  onBack?: () => void
  onSkip?: () => void
}

/**
 * Écran d'accueil.
 * Ordinateur : image à gauche, texte et boutons à droite ; sans image, tout est centré.
 * Téléphone : titre, image au centre de l'espace libre, contenu, boutons en bas (retour en icône).
 */
export function WelcomeSlide({ index, total, title, description, illustration, preview, aside, hideIllustrationOnPhone = false, children, primary, secondary, onBack, onSkip }: WelcomeSlideProps) {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const hasVisual = Boolean(illustration || preview)
  // Avec un repère à gauche, l'image et le texte se décalent d'une colonne.
  const textColumn = aside ? "lg:col-start-3" : "lg:col-start-2"
  const visualColumn = aside ? "lg:col-start-2" : "lg:col-start-1"

  // Le lecteur d'écran et le clavier repartent du titre à chaque changement d'écran.
  useEffect(() => {
    titleRef.current?.focus()
  }, [index])

  return (
    <main
      aria-labelledby={titleId}
      className={cn(
        "flex min-h-dvh flex-col bg-background text-center",
        hasVisual
          ? "lg:grid lg:grid-rows-[auto_1fr_auto] lg:text-left"
          : "lg:justify-center",
        illustration && (aside ? "lg:grid-cols-[14rem_minmax(0,1fr)_minmax(0,1fr)]" : "lg:grid-cols-2"),
        preview && "lg:grid-cols-[3fr_2fr]",
      )}
    >
      {aside ? (
        <div className="hidden lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:block lg:overflow-y-auto lg:border-r lg:border-border lg:bg-card lg:p-4">{aside}</div>
      ) : null}
      <div className={cn("order-1 flex min-h-14 items-center justify-end px-3 lg:row-start-1 lg:px-8", textColumn)}>
        {onSkip ? (
          <Button type="button" variant="ghost" className={cn(TOUCH_BUTTON, "text-muted-foreground")} onClick={onSkip}>Passer</Button>
        ) : null}
      </div>

      <div className={cn("contents", hasVisual ? cn("lg:row-start-2 lg:flex lg:flex-col lg:justify-center lg:gap-5 lg:px-10 xl:px-14", textColumn) : "lg:mx-auto lg:flex lg:w-full lg:max-w-5xl lg:flex-col lg:gap-8 lg:px-10")}>
        <header className="order-2 space-y-2 px-5 animate-in fade-in duration-200 lg:px-0">
          <h1 id={titleId} ref={titleRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-foreground outline-none lg:text-3xl">{title}</h1>
          <p className="text-sm text-muted-foreground lg:text-base">{description}</p>
        </header>
        {children ? <div className="order-4 space-y-3 px-4 pt-3 lg:px-0 lg:pt-0">{children}</div> : null}
      </div>

      {illustration ? (
        <div className={cn("relative order-3 min-h-28 flex-1 lg:row-span-3 lg:row-start-1 lg:block lg:min-h-0 lg:border-r lg:border-border lg:bg-card", visualColumn, hideIllustrationOnPhone && "hidden")}>
          <img key={illustration} src={illustration} alt="" className="absolute inset-0 m-auto h-full w-full object-contain p-3 mix-blend-multiply animate-in fade-in duration-200 dark:mix-blend-normal lg:p-10" />
        </div>
      ) : null}
      {preview ? (
        <figure className={cn("order-3 flex flex-1 flex-col items-center justify-center gap-2 px-4 py-3 lg:row-span-3 lg:row-start-1 lg:border-r lg:border-border lg:bg-muted lg:px-8", visualColumn)}>
          <img key={preview.src} src={preview.src} alt={preview.alt} width={1200} height={preview.height} className="h-auto w-full max-w-4xl rounded-lg shadow-lg animate-in fade-in duration-200 lg:max-h-[calc(100dvh-5rem)] lg:w-auto lg:max-w-full" />
          <figcaption className="text-xs text-muted-foreground">{preview.caption}</figcaption>
        </figure>
      ) : null}

      <footer className={cn("sticky bottom-0 order-5 mt-auto space-y-3 bg-background px-4 pb-4 pt-3", hasVisual ? cn("lg:row-start-3 lg:mt-0 lg:px-10 lg:pb-5 xl:px-14", textColumn) : "lg:static lg:mx-auto lg:mt-8 lg:w-full lg:max-w-5xl lg:px-10")}>
        {total > 1 ? (
          <>
            <div className={cn("flex justify-center gap-1.5", hasVisual && "lg:justify-start")} aria-hidden="true">
              {Array.from({ length: total }, (_, position) => (
                <span key={position} className={cn("h-2 rounded-full", position === index ? "w-6 bg-primary" : "w-2 bg-border")} />
              ))}
            </div>
            <p className="sr-only">Écran {index + 1} sur {total}</p>
          </>
        ) : null}
        <div className={cn("flex flex-col gap-1 lg:flex-row-reverse lg:gap-3", !hasVisual && "lg:justify-center")}>
          <div className="flex gap-2.5">
            {onBack ? (
              <Button type="button" variant="outline" aria-label="Précédent" className={cn(TOUCH_BUTTON, "w-[52px] shrink-0 px-0 lg:w-auto lg:px-4")} onClick={onBack}>
                <ArrowLeft aria-hidden="true" className="h-5 w-5 lg:hidden" />
                <span className="hidden lg:inline">Précédent</span>
              </Button>
            ) : null}
            <Button type="button" className={cn(TOUCH_BUTTON, "flex-1 lg:flex-none lg:px-8")} onClick={primary.onClick}>{primary.label}</Button>
          </div>
          {secondary ? (
            <Button type="button" variant="ghost" className={cn(TOUCH_BUTTON, "text-muted-foreground")} onClick={secondary.onClick}>{secondary.label}</Button>
          ) : null}
        </div>
      </footer>
    </main>
  )
}
