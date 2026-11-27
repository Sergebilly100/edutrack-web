# IvoirEdu : application web (`edutrack-web`)

> Application React 18 + Vite de la plateforme **IvoirEdu** (installable, PWA, utilisable hors ligne pour le pointage). Le code garde le préfixe `edutrack-` ; le produit s'appelle IvoirEdu.
> Vue d'ensemble : [README du dépôt](../README.md) · documentation : [`../docs`](../docs/README.md) · API : [`../edutrack-api`](../edutrack-api/README.md).

## Ce que contient l'application

Une seule application sert cinq publics, selon le rôle de l'utilisateur connecté :

| Public | Écrans | Où dans le code |
|---|---|---|
| **Direction et personnel** | Tableau de bord, validations horaires, inscriptions, élèves, professeurs, emploi du temps, salles, structure scolaire, évaluations, conduite, bulletins, finance, salaires, abonnements, paramètres, import | `src/modules/*` |
| **Professeur** (mobile) | Aujourd'hui, mes cours (pointage en 3 étapes), notes, calcul des moyennes, compte | `modules/attendance`, `modules/academic`, `modules/dashboard` |
| **Parent** (mobile) | Accueil, absences, emploi du temps, notes, bulletins, frais, compte | `modules/parent-portal` |
| **Équipe IvoirEdu** | Console `/admin` : écoles, revenus, SMS, maintenance | `modules/admin` |
| **Public** | Page de présentation du produit et demande de démo | `modules/marketing` |

Transversal : **aide intégrée** (centre d'aide, visites guidées, `src/shared/aide`), **file hors ligne** (`src/shared/store/offline*.ts`), permissions côté interface (`usePermissions`, jamais un menu sans le droit correspondant), design tokens (aucune valeur de couleur ou d'espacement codée en dur).

## Démarrer en local

```bash
cp .env.example .env     # VITE_API_URL pointe vers l'API locale (http://localhost:3000/api/v1)
npm install
npm run dev              # http://localhost:5173  (l'API doit tourner : voir edutrack-api)
```

Sur `localhost` il n'y a pas de sous-domaine : l'école est désignée par `VITE_DEFAULT_TENANT_SCHEMA` (par défaut `school_sainte_marie`, créée par `npm run db:seed` côté API). Hors `localhost`, l'école est résolue par le domaine ou sous-domaine (`VITE_TENANT_*`).

Pour une démonstration sur une école fictive : `VITE_DEFAULT_TENANT_SCHEMA=<schéma> VITE_FORCE_TENANT_SCHEMA=true VITE_TENANT_SUBDOMAIN='' npm run dev -- --port 5175 --strictPort`, **avec l'API lancée par `npm run demo:api`** (services simulés) : [guide de démo](../docs/demo/README.md).

## Variables d'environnement

Toutes les variables `VITE_*` sont **écrites dans le bundle au build : elles sont publiques**, n'y mettre aucun secret. Exemple commenté : `.env.example`. `.env.production` (suivi par Git) ne contient que des valeurs publiques.

| Variable | Rôle |
|---|---|
| `VITE_API_URL` | URL de l'API avec `/api/v1`. **Le build de production échoue** si elle est absente, en HTTP, locale ou privée |
| `VITE_DEFAULT_TENANT_SCHEMA`, `VITE_FORCE_TENANT_SCHEMA` | École utilisée sur `localhost` (et forçage pour une démo) |
| `VITE_TENANT_BASE_DOMAINS`, `VITE_TENANT_ENV_PREFIXES`, `VITE_TENANT_HOST_MAPPINGS`, `VITE_TENANT_SUBDOMAIN` | Résolution de l'école par domaine |
| `VITE_PUBLIC_SITE_HOSTS` | Domaines qui affichent la page de présentation (aussi disponible sur `/site`) |
| `VITE_SUPPORT_EMAIL`, `VITE_VAPID_PUBLIC_KEY` | Adresse d'aide affichée ; clé publique du Web Push (identique à celle de l'API) |

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` · `npm run build` · `npm run preview` | Développement, build de production (PWA : service worker + manifestes), prévisualisation sur `localhost:4173` |
| `npm run typecheck` · `npm run lint` · `npm test` | Vérifications obligatoires avant tout commit (≈ 1 800 tests Vitest à côté des sources, `__tests__/`) |
| `npm run size` | **Budgets** : chargement initial (260 Kio gzip au plus), précache, taille des paquets. Mesure actuelle : 241 Kio |
| `npm run e2e` | Parcours Playwright (`e2e/`) contre une vraie API ; `e2e:qa` pour la configuration de recette |
| `npm run docs:aide` | Régénère les guides « écran par écran » de `../docs/guides` depuis l'aide intégrée |

## Règles à retenir

- **Composants shadcn/ui** : ajouter par `npx shadcn@latest add`, ne jamais recoder un composant.
- **Mutations** : toujours par un fichier `*.api.ts` et TanStack Query ; celles qui doivent marcher sans réseau passent par la file hors ligne (enregistrement des processors au démarrage, voir `src/shared/store/offline-processors.ts`).
- **Poids** : le chargement initial est un critère de livraison (professeurs sur téléphones Android de 2 Go). Les modules lourds sont chargés à la demande (aide, API de rejeu hors ligne, pages) ; ne pas importer un module d'API dans le point d'entrée.
- **Aide** : tout nouvel écran apporte son fichier `*.aide.ts` (résumé, 3 à 6 étapes par tâche, 2 à 4 points « à savoir ») ; les tests d'aide vérifient la structure.
- **Tests** : un test qui dépend de l'heure ou de la date du jour doit figer l'horloge.

## Documentation liée

[Architecture](../docs/technique/architecture.md) · [guides utilisateur](../docs/guides/README.md) · [design system](../archives/DESIGN.md) · [règles de code](../archives/AGENTS.md).
