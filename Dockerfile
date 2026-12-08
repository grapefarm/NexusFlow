# Stage 1: Build React SPA (uses default baseURL '/api' for same-origin serving)
FROM node:24-alpine AS web-build
ARG VITE_DEMO_MODE=false
ENV VITE_DEMO_MODE=${VITE_DEMO_MODE}
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Publish .NET 10 Web API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
ARG GIT_SHA=dev
WORKDIR /src
COPY backend/ ./
RUN dotnet publish src/NexusFlow.Api/NexusFlow.Api.csproj -c Release -p:SourceRevisionId=${GIT_SHA} -o /app/publish

# Stage 3: Single-container runtime serving API + SPA static files from wwwroot
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=api-build /app/publish ./
COPY --from=web-build /web/dist ./wwwroot
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "export ASPNETCORE_URLS=http://0.0.0.0:${PORT:-8080} && exec dotnet NexusFlow.Api.dll"]
