# Se construye con el contexto en services/ para poder copiar common/:
#   docker build -f services/stats/Dockerfile services/
FROM node:22-alpine

ENV NODE_ENV=production \
    SERVICE_NAME=stats
WORKDIR /app

# Dependencias primero (aprovecha la caché de capas de Docker)
COPY stats/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY common ./common
COPY stats/src ./stats/src

# Usuario sin privilegios (ya existe en la imagen oficial)
USER node
EXPOSE 3000 9464
CMD ["node", "stats/src/index.js"]
