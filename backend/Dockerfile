FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
ARG GIT_SHA=dev
WORKDIR /src
COPY . .
RUN dotnet publish src/NexusFlow.Api/NexusFlow.Api.csproj -c Release -p:SourceRevisionId=${GIT_SHA} -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENTRYPOINT ["dotnet", "NexusFlow.Api.dll"]
