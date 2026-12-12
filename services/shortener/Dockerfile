# Se construye con el contexto en services/ para poder copiar common/:
#   docker build -f services/shortener/Dockerfile services/
FROM node:22-alpine

ENV NODE_ENV=production \
    SERVICE_NAME=shortener
WORKDIR /app

# Dependencias primero (aprovecha la caché de capas de Docker)
COPY shortener/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY common ./common
COPY shortener/src ./shortener/src
COPY shortener/openapi.yaml ./shortener/openapi.yaml

# Usuario sin privilegios (ya existe en la imagen oficial)
USER node
EXPOSE 3000 9464
CMD ["node", "shortener/src/index.js"]
