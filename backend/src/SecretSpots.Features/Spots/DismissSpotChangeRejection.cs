using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.Spots;

// The creator has read the admin's rejection and wants the notice gone from the spot page.
public static class DismissSpotChangeRejection
{
    public record Command(Guid SpotId) : IRequest<Result<Unit>>;

    public class Handler(
        IAppDbContext db,
        IUserContext userContext,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<Unit>>
    {
        public async Task<Result<Unit>> Handle(Command command, CancellationToken cancellationToken)
        {
            var owned = await SpotOwnership.LoadOwnedAsync(db, command.SpotId, userContext, localizer, cancellationToken);
            if (!owned.IsSuccess)
            {
                return Result<Unit>.Failure(owned.Error);
            }

            var spot = owned.Value;

            // Every rejected request, not just the latest — otherwise an older one would take its place.
            // Nothing to remove is still a success: it was already dismissed, e.g. on another device.
            var rejected = await db.SpotChangeRequests
                .Where(r => r.SpotId == spot.Id && r.Status == SpotChangeRequestStatus.Rejected)
                .ToListAsync(cancellationToken);
            db.SpotChangeRequests.RemoveRange(rejected);
            await db.SaveChangesAsync(cancellationToken);

            logger.LogInformation(SpotsLogMessages.SpotChangeRejectionDismissed, spot.Id, userContext.UserId);

            return Result<Unit>.Success(Unit.Value);
        }
    }
}
