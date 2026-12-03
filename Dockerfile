# Étape 1 : Build de l'application React (Vite)
# Sécurité (03/12/2026) : Node 24 (LTS maintenue) au lieu de 23.9 (sans correctifs).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci : installe exactement les versions du package-lock (build reproductible, échoue si le lock est désynchronisé).
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build

# Étape 2 : Serveur Nginx pour servir l'application
FROM nginx:alpine3.21

# Copier les fichiers buildés
COPY --from=build /app/dist /usr/share/nginx/html

# Copier la configuration Nginx comme template
RUN rm -rf /etc/nginx/conf.d/*
COPY default.conf /etc/nginx/templates/default.conf.template
# En-têtes de sécurité partagés par toutes les locations (inclus par default.conf).
COPY security-headers.conf /etc/nginx/snippets/security-headers.conf
       
# Installer gettext pour envsubst
RUN apk add --no-cache gettext

# Copier et rendre exécutable le script d'entrée
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Définir les variables d'environnement par défaut (optionnel)
ENV ApiUrl=http://localhost:5790

# Utiliser le script d'entrée
ENTRYPOINT ["/entrypoint.sh"]

