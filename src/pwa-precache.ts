/**
 * Audit F-T5-08 : le précache PWA (≈ 4 Mo, 226 fichiers) était le même pour tous les profils,
 * y compris les écrans lourds réservés à la direction et au super-admin, téléchargés à
 * l'installation par chaque parent et chaque professeur (3G).
 *
 * Ces écrans ne sont plus précachés : ils se chargent à la demande, en ligne, comme avant pour
 * le reste du web. Le hors-ligne des professeurs (pointage QR, appel, sortie) n'est pas touché :
 * `scripts/check-precache.mjs` vérifie après le build qu'aucun fichier exclu n'est chargé par la
 * coque de l'application ou par un écran professeur, et que le lecteur QR reste précaché.
 */
export const PRECACHE_EXCLUDED_CHUNKS = [
  "SettingsPage",
  "FinancePage",
  "RecoveryPage",
  "ImportPage",
  "StudentDetailPage",
  "SalariesPage",
  "SubscriptionsPage",
  "SubscriptionRevenuePage",
  "AdminPage",
  "AdminSchoolDetailPage",
  "AdminRevenuePage",
  "AdminRevenuSmsPage",
  "AdminSmsPage",
  "AdminPlansPage",
  "AdminMaintenancePage",
  "AdminAccountPage",
  "chart-vendor",
] as const

export const precacheGlobIgnores = (): string[] => [
  "**/node_modules/**/*",
  ...PRECACHE_EXCLUDED_CHUNKS.map((name) => `**/assets/${name}-*.js`),
]
