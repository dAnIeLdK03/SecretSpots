using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;
using SecretSpots.Features.Common.Storage;

namespace SecretSpots.Features.Auth;

public static class DeleteAccount
{
    // Password is required so a hijacked/leaked access token alone can't trigger this
    // irreversible operation — the same "re-authenticate before something destructive" step
    // GitHub/Google require. External-auth-only users (no PasswordHash) have nothing to
    // re-enter, so the Handler skips the check for them; they're already gated behind whatever
    // re-consent their provider's login flow requires to get a fresh access token.
    public record Command(string? Password) : IRequest<Result<Unit>>;

    public class Handler(
        IAppDbContext db,
        IUserContext userContext,
        IPhotoStorage photoStorage,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<Unit>>
    {
        public async Task<Result<Unit>> Handle(Command command, CancellationToken cancellationToken)
        {
            var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userContext.UserId, cancellationToken);
            if (user is null)
            {
                return Result<Unit>.Failure(Error.NotFound(AuthMessageKeys.UserNotFound, localizer));
            }

            if (user.PasswordHash is not null &&
                (string.IsNullOrEmpty(command.Password) || !BCrypt.Net.BCrypt.Verify(command.Password, user.PasswordHash)))
            {
                return Result<Unit>.Failure(Error.Unauthorized(AuthMessageKeys.InvalidCredentials, localizer));
            }

            await AccountDeletionCleanup.DeleteAsync(db, photoStorage, user, logger, cancellationToken);

            logger.LogInformation(AuthLogMessages.AccountDeleted, user.Id);

            return Result<Unit>.Success(Unit.Value);
        }
    }
}
