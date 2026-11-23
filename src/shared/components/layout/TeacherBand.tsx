import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type UIEvent } from "react"
import { createPortal } from "react-dom"
import { ChevronLeft } from "lucide-react"
import { Link, useLocation } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Bandeau bleu de l'espace professeur, en deux parties :
 *  - la ligne 1 (logo, cloche, profil), fixe, portée par TeacherTopBar ;
 *  - l'en-tête de l'écran (retour, titre, onglets…), déclaré avec <TeacherPageBand> et rendu en tête
 *    de la zone défilante : il glisse sous la ligne 1 au rythme du doigt, sans saut de mise en page.
 * Quand il a disparu, la ligne 1 affiche le titre court de l'écran (et son retour).
 */
/**
 * Recouvrement entre la ligne 1 (fixe) et la zone défilante : la ligne 1 garde en permanence ses coins arrondis
 * (--radius-band) et le bandeau d'écran passe sous ces coins. Aucune jonction à l'écran, donc plus de filet
 * clair dû aux hauteurs fractionnaires (police agrandie, DPR 2,75), et plus de bascule d'arrondi au défilement.
 */
export const TEACHER_HEADER_OVERLAP = "-mb-[var(--radius-band)]"
const TEACHER_BAND_TOP_PAD = "pt-[calc(var(--radius-band)+0.75rem)]"
const TEACHER_BAND_OVERLAP_FALLBACK_PX = 28

export type TeacherPageMeta = { title: string; back?: { to: string; label: string } }

type TeacherBandContextValue = {
  /** Faux hors du shell professeur (tests, pages partagées) : l'en-tête est alors rendu en place. */
  hasShell: boolean
  slot: HTMLElement | null
  setSlot: (element: HTMLElement | null) => void
  /** Vrai quand la page fait chevaucher sa première carte sur le bas du bandeau. */
  bridged: boolean
  setBridged: (bridged: boolean) => void
  page: TeacherPageMeta | null
  setPage: (page: TeacherPageMeta | null) => void
  /** L'en-tête de l'écran est passé sous la ligne 1 : celle-ci affiche le titre court. */
  compact: boolean
  setCompact: (compact: boolean) => void
  /** La page a quitté le haut : la ligne 1 prend son ombre. */
  scrolled: boolean
  setScrolled: (scrolled: boolean) => void
}

const noop = () => undefined
const TeacherBandContext = createContext<TeacherBandContextValue>({
  hasShell: false,
  slot: null,
  setSlot: noop,
  bridged: false,
  setBridged: noop,
  page: null,
  setPage: noop,
  compact: false,
  setCompact: noop,
  scrolled: false,
  setScrolled: noop,
})

export function TeacherBandProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [bridged, setBridged] = useState(false)
  const [page, setPage] = useState<TeacherPageMeta | null>(null)
  const [compact, setCompact] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const value = useMemo(
    () => ({ hasShell: true, slot, setSlot, bridged, setBridged, page, setPage, compact, setCompact, scrolled, setScrolled }),
    [slot, bridged, page, compact, scrolled],
  )
  return <TeacherBandContext.Provider value={value}>{children}</TeacherBandContext.Provider>
}

export function useTeacherBand() {
  return useContext(TeacherBandContext)
}

/**
 * Zone défilante de l'espace professeur. Elle commence par l'en-tête bleu de l'écran, puis le contenu.
 * La ligne 1 bascule sur le titre court quand l'en-tête est presque entièrement passé dessous ;
 * chaque changement d'écran repart du haut.
 */
export function TeacherScrollArea({ className, children }: { className?: string; children: ReactNode }) {
  const { page, bridged, setSlot, setCompact, setScrolled } = useTeacherBand()
  const { pathname } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const bandRef = useRef<HTMLDivElement>(null)
  const overlapRef = useRef(TEACHER_BAND_OVERLAP_FALLBACK_PX)

  useEffect(() => {
    if (!ref.current) return
    const radius = Number.parseFloat(getComputedStyle(ref.current).getPropertyValue("--radius-band"))
    if (Number.isFinite(radius)) overlapRef.current = radius
  }, [])

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
    setCompact(false)
    setScrolled(false)
  }, [pathname, setCompact, setScrolled])

  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      const { scrollTop } = event.currentTarget
      setScrolled(scrollTop > 4)
      // Bascule quand il ne reste que la marge basse de l'en-tête : le titre vient de passer sous la ligne 1.
      // La hauteur du bandeau inclut le recouvrement sous la ligne 1, qui n'est jamais visible.
      const visibleBandHeight = (bandRef.current?.offsetHeight ?? 0) - overlapRef.current
      setCompact(page !== null && scrollTop > Math.max(48, visibleBandHeight - 32))
    },
    [page, setCompact, setScrolled],
  )

  return (
    <main ref={ref} className={className} onScroll={onScroll}>
      <div
        ref={bandRef}
        className={cn(
          "relative bg-band text-band-foreground",
          // Prolongement bleu au-dessus du bandeau : si le doigt tire la page vers le bas (rebond du haut de page),
          // le vide laissé sous la ligne 1 reste bleu au lieu de montrer le fond clair.
          "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-[50dvh] before:bg-band before:content-['']",
          page ? "rounded-b-band" : "hidden",
        )}
      >
        <div ref={setSlot} className={cn("mx-auto w-full max-w-lg px-5 lg:max-w-4xl", TEACHER_BAND_TOP_PAD, bridged ? "pb-12" : "pb-6")} />
      </div>
      {/* Sans en-tête d'écran, le contenu démarre sous les coins arrondis de la ligne 1. */}
      {page ? null : <div aria-hidden="true" className="h-[var(--radius-band)]" />}
      {children}
    </main>
  )
}

type TeacherPageBandProps = {
  /** Titre de l'écran (h1), repris en petit dans la ligne 1 quand l'en-tête a défilé. */
  title: string
  /** Surtitre en petites capitales (ex. « Espace personnel »). */
  eyebrow?: string
  subtitle?: ReactNode
  back?: { to: string; label: string }
  /** Contrôles alignés à droite du lien de retour (ex. bouton d'aide). */
  actions?: ReactNode
  /** Contenu sous le sous-titre (badge de statut, onglets…). */
  children?: ReactNode
  /** Repère de visite guidée (data-tour) posé sur l'en-tête. */
  tourId?: string
}

/** En-tête de l'écran dans le bandeau bleu : retour, surtitre, titre, sous-titre, badge ou onglets. */
export function TeacherPageBand({ title, eyebrow, subtitle, back, actions, children, tourId }: TeacherPageBandProps) {
  const { hasShell, slot, setPage } = useTeacherBand()
  const backTo = back?.to
  const backLabel = back?.label

  useEffect(() => {
    setPage({ title, back: backTo && backLabel ? { to: backTo, label: backLabel } : undefined })
    return () => setPage(null)
  }, [title, backTo, backLabel, setPage])

  const title1 = <h1 className="min-w-0 text-balance text-screen-title font-extrabold">{title}</h1>
  const content = (
    <div className="space-y-1" data-tour={tourId}>
      {back ? (
        <div className="-mt-1 mb-1 flex items-center justify-between gap-3">
          <Button variant="ghost" className="-ml-2 min-h-10 gap-1 px-2 text-item font-semibold text-band-foreground hover:translate-y-0 hover:bg-white/15 hover:text-band-foreground" asChild>
            <Link to={back.to}>
              <ChevronLeft className="!size-5" aria-hidden="true" />
              {back.label}
            </Link>
          </Button>
          {actions}
        </div>
      ) : null}
      {eyebrow ? <p className="text-xs font-bold uppercase tracking-[0.16em] text-band-muted">{eyebrow}</p> : null}
      {/* Sans retour, les actions (aide…) s'alignent sur le titre plutôt que d'ajouter une ligne. */}
      {!back && actions ? <div className="flex items-center justify-between gap-3">{title1}{actions}</div> : title1}
      {subtitle ? <p className="text-sm text-band-muted first-letter:uppercase">{subtitle}</p> : null}
      {children ? <div className="pt-3">{children}</div> : null}
    </div>
  )
  if (!hasShell) return <div className="-mx-5 -mt-4 mb-4 rounded-b-band bg-band px-5 pb-6 pt-5 text-band-foreground">{content}</div>
  return slot ? createPortal(content, slot) : null
}

/**
 * Déclare que la première carte de l'écran chevauche le bas du bandeau : l'en-tête garde une marge basse
 * plus haute, et la carte remonte dessus (classe TEACHER_BAND_OVERLAP).
 */
export function TeacherBandBridge() {
  const { setBridged } = useTeacherBand()
  useEffect(() => {
    setBridged(true)
    return () => setBridged(false)
  }, [setBridged])
  return null
}

/** Classe de la carte qui chevauche le bandeau (avec <TeacherBandBridge />). « ! » : passe devant un `space-y-*` parent. */
export const TEACHER_BAND_OVERLAP = "relative !-mt-12"

/** Onglets segmentés posés dans le bandeau bleu (actif : pastille blanche). À passer à TabsList / TabsTrigger. */
export const BAND_TABS_LIST = "grid h-auto w-full gap-1 rounded-button bg-white/15 p-1 text-band-foreground"
export const BAND_TABS_TRIGGER = "min-h-11 rounded-field px-1 text-sm font-bold text-band-foreground hover:text-band-foreground data-[state=active]:bg-card data-[state=active]:text-brand-strong data-[state=active]:shadow-soft"
