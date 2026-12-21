using System.Security.Cryptography;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Options;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.Auth;

// Shared by Register, Login, RefreshAccessToken and ExchangeExternalAuthCode — all of them end with
// "issue a fresh access + refresh token pair for this user", which makes this the one place a
// sign-in restriction has to be checked.
internal static class AuthTokenIssuer
{
    public static async Task<Result<AuthResult>> IssueAsync(
        IAppDbContext db,
        IJwtService jwtService,
        IOptions<JwtOptions> jwtOptions,
        TimeProvider timeProvider,
        IStringLocalizer<SharedResources> localizer,
        User user,
        bool rememberMe,
        CancellationToken cancellationToken)
    {
        var restriction = await UserRestrictionQueries.FindActiveAsync(db, user.Id, timeProvider.GetUtcNow(), cancellationToken);
        if (restriction is not null && restriction.Restrictions.HasFlag(UserRestrictions.SignIn))
        {
            return Result<AuthResult>.Failure(
                UserRestrictionQueries.ToError(restriction, RestrictionMessageKeys.SignInBlocked, localizer));
        }

        var (accessToken, accessTokenExpiresAt) = jwtService.GenerateAccessToken(user);

        // Only the hash is persisted — the raw value is a bearer secret usable on its own, so a
        // database leak must not hand out working refresh tokens.
        var rawRefreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var refreshToken = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Token = OpaqueTokenHasher.Hash(rawRefreshToken),
            ExpiresAt = timeProvider.GetUtcNow().AddDays(jwtOptions.Value.RefreshTokenDays),
            RememberMe = rememberMe,
        };

        db.RefreshTokens.Add(refreshToken);
        await db.SaveChangesAsync(cancellationToken);

        return Result<AuthResult>.Success(new AuthResult(
            accessToken, rawRefreshToken, accessTokenExpiresAt, refreshToken.ExpiresAt, rememberMe));
    }
}
