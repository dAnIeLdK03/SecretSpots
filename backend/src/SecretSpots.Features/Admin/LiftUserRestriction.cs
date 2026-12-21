using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.Admin;

public static class LiftUserRestriction
{
    public record Command(Guid UserId) : IRequest<Result<Unit>>;

    public class Handler(
        IAppDbContext db,
        IUserContext userContext,
        TimeProvider timeProvider,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<Unit>>
    {
        public async Task<Result<Unit>> Handle(Command command, CancellationToken cancellationToken)
        {
            var now = timeProvider.GetUtcNow();
            var restriction = await UserRestrictionQueries.FindActiveAsync(db, command.UserId, now, cancellationToken);
            if (restriction is null)
            {
                return Result<Unit>.Failure(Error.NotFound(AdminMessageKeys.RestrictionNotFound, localizer));
            }

            restriction.LiftedAt = now;
            restriction.LiftedByUserId = userContext.UserId;
            await db.SaveChangesAsync(cancellationToken);

            logger.LogInformation(AdminLogMessages.UserRestrictionLifted, command.UserId, userContext.UserId);

            return Result<Unit>.Success(Unit.Value);
        }
    }
}
