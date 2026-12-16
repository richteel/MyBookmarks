# syntax=docker/dockerfile:1

# 1. Build the browser app. Vite writes it to src/MyBookmarks.Server/wwwroot.
FROM node:26-alpine AS client
ARG VERSION=0.0.0-dev
WORKDIR /repo/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
# The page shows its own version on the Admin page, so it can tell when it's older than the server.
RUN VITE_APP_VERSION=${VERSION} npm run build

# 2. Publish the server with the browser app included.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
ARG VERSION=0.0.0-dev
WORKDIR /repo
# .editorconfig marks the EF Core migrations as generated code, so the analyzers skip them.
COPY global.json Directory.Build.props .editorconfig ./
COPY src/MyBookmarks.Server/MyBookmarks.Server.csproj src/MyBookmarks.Server/
RUN dotnet restore src/MyBookmarks.Server/MyBookmarks.Server.csproj
COPY src/ src/
COPY --from=client /repo/src/MyBookmarks.Server/wwwroot src/MyBookmarks.Server/wwwroot
RUN dotnet publish src/MyBookmarks.Server/MyBookmarks.Server.csproj \
    -c Release -o /app --no-restore -p:Version=${VERSION} \
 && mkdir -p /data

# 3. Run on a small, shell-less image as a non-root user.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled
WORKDIR /app
COPY --from=server /app ./
# The runtime image has no shell, so the data folder is created in the build stage.
# 1654 is the image's non-root "app" user.
COPY --from=server --chown=1654:1654 /data /data
ENV ASPNETCORE_HTTP_PORTS=8080;9090 \
    Storage__DataDirectory=/data \
    Metrics__Port=9090 \
    ReverseProxy__TrustForwardedHeaders=true
VOLUME /data
# 8080: the app. 9090: Prometheus metrics, for the cluster only.
EXPOSE 8080 9090
ENTRYPOINT ["dotnet", "MyBookmarks.Server.dll"]
