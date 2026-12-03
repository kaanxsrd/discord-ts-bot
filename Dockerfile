FROM oven/bun:1.4.2-alpine
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --production
USER bun
# The supervisor stops every bot cleanly on SIGTERM.
CMD ["bun", "run", "start"]
