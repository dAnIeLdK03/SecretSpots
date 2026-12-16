# The API's production image (Render builds it from this file, see render.yaml). Built with the
# .NET 10 SDK and run on the .NET 10 runtime it targets.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Project files first, so the restore layer is reused until a dependency changes.
COPY Directory.Build.props Directory.Packages.props BannedSymbols.txt nuget.config ./
COPY src/SecretSpots.Domain/SecretSpots.Domain.csproj src/SecretSpots.Domain/
COPY src/SecretSpots.Features/SecretSpots.Features.csproj src/SecretSpots.Features/
COPY src/SecretSpots.ServiceDefaults/SecretSpots.ServiceDefaults.csproj src/SecretSpots.ServiceDefaults/
COPY src/SecretSpots.Api/SecretSpots.Api.csproj src/SecretSpots.Api/
RUN dotnet restore src/SecretSpots.Api/SecretSpots.Api.csproj

COPY src/ src/
RUN dotnet publish src/SecretSpots.Api/SecretSpots.Api.csproj -c Release --no-restore -o /app

# Ubuntu-based (the .NET 10 default), so ICU is there for the bg/en cultures (InvariantGlobalization is off).
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER app
ENTRYPOINT ["dotnet", "SecretSpots.Api.dll"]
