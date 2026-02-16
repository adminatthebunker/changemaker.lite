FROM node:20-slim AS builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy workspace root files first
COPY package.json pnpm-workspace.yaml ./
COPY pnpm-lock.yaml* ./

# Copy packages (public doesn't depend on shared, but include for consistency)
COPY packages/shared ./packages/shared
COPY packages/public ./packages/public

# Install dependencies
RUN pnpm install --frozen-lockfile || pnpm install

# Build args for Vite (must be set before build)
ARG VITE_API_URL=http://api:3001
ARG VITE_VIDEO_URL=http://localhost:8081
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_VIDEO_URL=$VITE_VIDEO_URL

# Build public
WORKDIR /app/packages/public
RUN pnpm build

# Production image
FROM nginx:alpine

COPY --from=builder /app/packages/public/dist /usr/share/nginx/html
COPY packages/public/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
