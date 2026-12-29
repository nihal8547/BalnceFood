FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
RUN npm ci --ignore-scripts -w @daraj/admin -w @daraj/shared
COPY packages/shared packages/shared
COPY apps/admin apps/admin
RUN npm run build -w @daraj/admin

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/admin/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/admin/.next/static apps/admin/.next/static
COPY --from=build --chown=node:node /app/apps/admin/public apps/admin/public
USER node
EXPOSE 3000
CMD ["node", "apps/admin/server.js"]
