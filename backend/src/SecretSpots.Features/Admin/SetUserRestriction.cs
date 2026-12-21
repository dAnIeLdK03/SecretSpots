using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.Admin;

// Replaces whatever restriction the user currently has.
public static class SetUserRestriction
{
    public record RequestBody(IReadOnlyList<UserRestrictions> Restrictions, string Reason, DateTimeOffset? ExpiresAt);

    public record Command(Guid UserId, IReadOnlyList<UserRestrictions> Restrictions, string Reason, DateTimeOffset? ExpiresAt)
        : IRequest<Result<UserRestrictionResponse>>;

    public class Validator : AbstractValidator<Command>
    {
        public Validator(IStringLocalizer<SharedResources> localizer, TimeProvider timeProvider)
        {
            RuleFor(c => c.Restrictions)
                .NotEmpty().WithMessage(localizer[AdminMessageKeys.RestrictionsRequired].Value);

            RuleForEach(c => c.Restrictions)
                .IsInEnum().NotEqual(UserRestrictions.None).WithMessage(localizer[AdminMessageKeys.RestrictionInvalid].Value);

            RuleFor(c => c.Reason)
                .NotEmpty().WithMessage(localizer[AdminMessageKeys.RestrictionReasonRequired].Value)
                .MaximumLength(RejectionReasonRules.MaxLength)
                .WithMessage(localizer[AdminMessageKeys.RestrictionReasonTooLong, RejectionReasonRules.MaxLength].Value);

            RuleFor(c => c.ExpiresAt)
                .Must(expiresAt => expiresAt is null || expiresAt > timeProvider.GetUtcNow())
                .WithMessage(localizer[AdminMessageKeys.RestrictionExpiryInPast].Value);
        }
    }

    public class Handler(
        IAppDbContext db,
        IUserContext userContext,
        TimeProvider timeProvider,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<UserRestrictionResponse>>
    {
        public async Task<Result<UserRestrictionResponse>> Handle(Command command, CancellationToken cancellationToken)
        {
            var user = await db.Users.SingleOrDefaultAsync(u => u.Id == command.UserId, cancellationToken);
            if (user is null)
            {
                return Result<UserRestrictionResponse>.Failure(Error.NotFound(AdminMessageKeys.UserNotFound, localizer));
            }

            // Same rule as DeleteUser: admins must be demoted first. Also covers an admin targeting themselves.
            if (user.Role == UserRole.Admin)
            {
                return Result<UserRestrictionResponse>.Failure(Error.Forbidden(AdminMessageKeys.CannotRestrictAdmin, localizer));
            }

            var now = timeProvider.GetUtcNow();
            var flags = command.Restrictions.Aggregate(UserRestrictions.None, (all, flag) => all | flag);

            // Two saves: the unique index on unlifted rows needs the old one lifted before the new
            // one is inserted, and EF doesn't order the statements that way within one save.
            await using var transaction = await db.BeginTransactionAsync(cancellationToken);

            var previous = await db.UserRestrictions
                .Where(r => r.UserId == user.Id && r.LiftedAt == null)
                .ToListAsync(cancellationToken);
            foreach (var restriction in previous)
            {
                restriction.LiftedAt = now;
                restriction.LiftedByUserId = userContext.UserId;
            }

            await db.SaveChangesAsync(cancellationToken);

            var newRestriction = new UserRestriction
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Restrictions = flags,
                Reason = command.Reason.Trim(),
                ExpiresAt = command.ExpiresAt,
                CreatedByUserId = userContext.UserId,
            };
            db.UserRestrictions.Add(newRestriction);

            if (flags.HasFlag(UserRestrictions.SignIn))
            {
                await db.RefreshTokens
                    .Where(t => t.UserId == user.Id && t.RevokedAt == null)
                    .ExecuteUpdateAsync(t => t.SetProperty(x => x.RevokedAt, now), cancellationToken);
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            logger.LogInformation(AdminLogMessages.UserRestricted, user.Id, flags, userContext.UserId);

            return Result<UserRestrictionResponse>.Success(UserRestrictionResponse.From(newRestriction));
        }
    }
}
