FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY build.mjs ./
COPY cliente cliente
COPY compartido compartido
COPY servidor servidor
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production COLMENA_DATOS=/datos
USER node
EXPOSE 3000
CMD ["node", "servidor/index.js"]
