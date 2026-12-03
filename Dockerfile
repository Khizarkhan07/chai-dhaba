# Chai Dhaba Online: one long-running Node server (static files + WebSockets).
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY public ./public
# Hugging Face runs containers as a non-root user; let it write saved rooms.
RUN mkdir -p data && chown -R node:node /app
USER node
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server/server.js"]
