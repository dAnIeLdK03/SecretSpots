using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Domain;
using SecretSpots.Features.Auth;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;
using SecretSpots.Features.Common.Storage;

namespace SecretSpots.Features.Admin;

public static class DeleteUser
{
    public record Command(Guid UserId) : IRequest<Result<Unit>>;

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
            var user = await db.Users.SingleOrDefaultAsync(u => u.Id == command.UserId, cancellationToken);
            if (user is null)
            {
                return Result<Unit>.Failure(Error.NotFound(AdminMessageKeys.UserNotFound, localizer));
            }

            // Admins must be demoted first — so one compromised admin account can't wipe out the
            // others in a single step. Also covers an admin targeting their own account.
            if (user.Role == UserRole.Admin)
            {
                return Result<Unit>.Failure(Error.Forbidden(AdminMessageKeys.CannotDeleteAdmin, localizer));
            }

            await AccountDeletionCleanup.DeleteAsync(db, photoStorage, user, logger, cancellationToken);

            logger.LogInformation(AdminLogMessages.UserDeleted, user.Id, userContext.UserId);

            return Result<Unit>.Success(Unit.Value);
        }
    }
}
