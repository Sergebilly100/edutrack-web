import { fileURLToPath, URL } from "node:url"
import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"
import { visualizer } from "rollup-plugin-visualizer"
import { precacheGlobIgnores } from "./src/pwa-precache.ts"

const isAnalyze = process.env.ANALYZE === "true"

// Garde-fou build prod : VITE_API_URL est inliné dans le bundle, une valeur
// manquante/placeholder/localhost produit un package silencieusement inutilisable.
// On échoue tôt et clairement plutôt que de livrer un build cassé.
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)/i

// Audit T5 (F-T5-06) : l'API de production est servie sur le même domaine que
// le front (`/api/v1`, relayé par nginx) ou, à défaut, en HTTPS sur un hôte
// public. Une URL HTTP ou une IP privée casse l'app (contenu mixte, CORS) ;
// un schéma d'école imposé contourne la résolution par sous-domaine.
const assertProductionApiUrl = (mode: string): void => {
  if (mode !== "production") return
  const env = loadEnv(mode, process.cwd(), "VITE_")
  const apiUrl = env.VITE_API_URL?.trim() ?? ""
  const problems: string[] = []
  if (!apiUrl || apiUrl.includes("__SET_VITE_API_URL__")) {
    problems.push("VITE_API_URL manquante")
  } else if (apiUrl.startsWith("/")) {
    if (apiUrl.startsWith("//")) problems.push("VITE_API_URL ne doit pas être une URL sans protocole")
  } else {
    let url: URL | null = null
    try {
      url = new URL(apiUrl)
    } catch {
      problems.push("VITE_API_URL n'est pas une URL valide")
    }
    if (url && url.protocol !== "https:") problems.push("VITE_API_URL doit être en HTTPS (ou relative, ex. /api/v1)")
    if (url && PRIVATE_HOST.test(url.hostname)) problems.push("VITE_API_URL pointe vers une adresse locale ou privée")
  }
  if ((env.VITE_DEFAULT_TENANT_SCHEMA ?? "").trim() !== "") {
    problems.push("VITE_DEFAULT_TENANT_SCHEMA doit être vide en production")
  }
  if (problems.length > 0) {
    throw new Error(
      `[build] Configuration de production invalide (${problems.join(" ; ")}). ` +
        `Valeur actuelle de VITE_API_URL : "${apiUrl}". Corrige .env.production avant de packager.`
    )
  }
}

export default defineConfig(({ mode }) => {
  assertProductionApiUrl(mode)
  return {
  plugins: [
    react(),
    ...(isAnalyze
      ? [
          visualizer({
            filename: "dist/bundle-stats.html",
            open: false,
            gzipSize: true,
            brotliSize: true,
          }),
        ]
      : []),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "icon.svg", "apple-touch-icon.png", "icons/*.png", "manifest*.webmanifest"],
      // Les manifestes sont statiques pour pouvoir installer une app distincte
      // selon l'espace qui déclenche l'installation (global / prof / parent).
      manifest: false,
      workbox: {
        // Handlers Web Push (push / notificationclick) ajoutés au SW généré, sans
        // toucher au cache offline auto-généré. Le fichier est servi depuis public/.
        importScripts: ["/push-sw.js"],
        // The app bundle can exceed Workbox's default 2 MiB precache limit in CI builds.
        // Keep precaching enabled by raising the threshold.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Audit F-T5-08 : écrans lourds de la direction et du super-admin chargés à la demande
        // (contrôle : node scripts/check-precache.mjs, lancé par `npm run size`).
        globIgnores: precacheGlobIgnores(),
        // Après un nouveau package, l'ancien Service Worker pouvait continuer à servir
        // un index.html périmé référençant des assets disparus → app à moitié bootée,
        // login qui "tourne sans fin". Ces trois options garantissent qu'un nouveau
        // build prend la main immédiatement et purge les caches précédents.
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        // Les requêtes /api/ ne doivent jamais retomber sur le fallback SPA (index.html) :
        // un login renverrait alors du HTML au lieu du JSON attendu → spinner infini.
        navigateFallbackDenylist: [/^\/api\//],
        // Audit T5 (F-T5-05) : aucune réponse d'API n'est mise en cache par le
        // Service Worker. La clé de ce cache serait l'URL seule : sur un appareil
        // partagé (salle des profs, secrétariat), la réponse d'un compte serait
        // servie à un autre, et `CacheFirst` figerait des données modifiables.
        // La lecture hors ligne repose sur le cache TanStack Query persisté,
        // lié à son propriétaire (src/shared/api/query-client.ts).
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Audit F-T11-02 : avec rolldown, `manualChunks` entraînait les dépendances de recharts
        // (dont React) dans `chart-vendor`, préchargé alors sur toutes les pages (156 Kio gzip).
        // Groupes prioritaires sans entraînement des dépendances : les graphiques et le QR ne
        // sont chargés qu'avec les écrans qui les utilisent (contrôle : npm run size).
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/, priority: 40 },
            { name: "query-vendor", test: /node_modules[\\/]@tanstack[\\/]/, priority: 30 },
            { name: "qr-vendor", test: /node_modules[\\/](html5-qrcode|qrcode\.react)[\\/]/, priority: 20 },
            { name: "chart-vendor", test: /node_modules[\\/](recharts|d3-[a-z-]+|victory-vendor)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    exclude: ["e2e/**", "edutrack-api/**", "node_modules/**", "dist/**"],
  },
  }
})
