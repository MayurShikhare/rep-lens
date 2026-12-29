FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY analysis/package.json analysis/package-lock.json ./analysis/
RUN cd analysis && npm ci
COPY analysis/src ./analysis/src
COPY analysis/scripts/download-model.mjs ./analysis/scripts/download-model.mjs
RUN node analysis/scripts/download-model.mjs
COPY server ./server
COPY shared ./shared
COPY skills ./skills
COPY AI_Engineer_Hiring_Assignment_261129_205339.pdf ./
RUN mkdir -p /app/.data && chown -R node:node /app/.data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
USER node
EXPOSE 3001
CMD ["node", "--import", "tsx", "server/index.ts"]
