using FluentValidation;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;
using SecretSpots.Features.Common.Storage;

namespace SecretSpots.Features.Spots;

// The creator asks for their spot to be deleted; an admin decides (ApproveSpotChangeRequest
// runs SpotDeletionCleanup). Replaces any request still pending for the spot, including an edit.
public static class SubmitSpotDeletion
{
    public const int MaxReasonLength = 500;

    // SpotId comes from the route, not the request body.
    public record RequestBody(string Reason);

    public record Command(Guid SpotId, string Reason) : IRequest<Result<SpotChangeRequestResponse>>;

    public class Validator : AbstractValidator<Command>
    {
        public Validator(IStringLocalizer<SharedResources> localizer)
        {
            RuleFor(c => c.Reason)
                .NotEmpty().WithMessage(localizer[SpotsMessageKeys.DeletionReasonRequired].Value)
                .MaximumLength(MaxReasonLength)
                .WithMessage(localizer[SpotsMessageKeys.DeletionReasonTooLong, MaxReasonLength].Value);
        }
    }

    public class Handler(
        IAppDbContext db,
        IUserContext userContext,
        IPhotoStorage photoStorage,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<SpotChangeRequestResponse>>
    {
        public async Task<Result<SpotChangeRequestResponse>> Handle(Command command, CancellationToken cancellationToken)
        {
            var owned = await SpotOwnership.LoadOwnedAsync(db, command.SpotId, userContext, localizer, cancellationToken);
            if (!owned.IsSuccess)
            {
                return Result<SpotChangeRequestResponse>.Failure(owned.Error);
            }

            var spot = owned.Value;

            // A deletion proposes nothing beyond its type, only explains itself.
            var (request, replacedPhotoUrls) = await PendingSpotChangeRequests.SubmitAsync(
                db, spot, userContext.UserId, SpotChangeRequestType.Deletion,
                r => r.RequestReason = command.Reason.Trim(), cancellationToken);

            await SpotPhotoCleanup.DeleteUnusedAsync(
                db, photoStorage, replacedPhotoUrls, spot.PhotoUrls, spot.Id, logger, cancellationToken);

            logger.LogInformation(SpotsLogMessages.SpotDeletionRequested, spot.Id, userContext.UserId);

            return Result<SpotChangeRequestResponse>.Success(SpotChangeRequestResponse.From(request));
        }
    }
}
