# syntax=docker/dockerfile:1

# 1. Build the browser app. Vite writes it to src/MyBookmarks.Server/wwwroot.
FROM node:24-alpine AS client
WORKDIR /repo/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2. Publish the server with the browser app included.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
ARG VERSION=0.0.0-dev
WORKDIR /repo
COPY global.json Directory.Build.props ./
COPY src/MyBookmarks.Server/MyBookmarks.Server.csproj src/MyBookmarks.Server/
RUN dotnet restore src/MyBookmarks.Server/MyBookmarks.Server.csproj
COPY src/ src/
COPY --from=client /repo/src/MyBookmarks.Server/wwwroot src/MyBookmarks.Server/wwwroot
RUN dotnet publish src/MyBookmarks.Server/MyBookmarks.Server.csproj \
    -c Release -o /app --no-restore -p:Version=${VERSION}

# 3. Run on a small, shell-less image as a non-root user.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled
WORKDIR /app
COPY --from=server /app ./
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "MyBookmarks.Server.dll"]
