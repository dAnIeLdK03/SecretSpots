using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Storage;
using SecretSpots.Features.Spots;

namespace SecretSpots.Features.Auth;

// Shared by DeleteAccount (a user deleting their own account) and Admin's DeleteUser — keeps the
// purge in one place so the two can't drift apart.
public static class AccountDeletionCleanup
{
    public static async Task DeleteAsync(
        IAppDbContext db,
        IPhotoStorage photoStorage,
        User user,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.BeginTransactionAsync(cancellationToken);

        // Owned spots first — they already have their own cascading cleanup
        // (comments, ratings, saved spots, check-ins, R2 photos).
        // IgnoreQueryFilters: deleting an account is a full purge, so soft-deleted spots go too.
        var ownedSpots = await db.Spots
            .IgnoreQueryFilters()
            .Where(s => s.CreatedByUserId == user.Id)
            .ToListAsync(cancellationToken);
        foreach (var spot in ownedSpots)
        {
            await SpotDeletionCleanup.DeleteAsync(db, photoStorage, spot, logger, cancellationToken);
        }

        // Ratings this user left on spots someone else owns — deleting them changes those
        // spots' denormalized AverageRating/RatingsCount (see RateSpot.Handler), so the
        // affected spot ids need to be gathered before the rows are gone.
        var ratedSpotIds = await db.Ratings
            .Where(r => r.UserId == user.Id)
            .Select(r => r.SpotId)
            .Distinct()
            .ToListAsync(cancellationToken);

        await db.Ratings.Where(r => r.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);

        foreach (var spotId in ratedSpotIds)
        {
            await RecomputeRatingStatsAsync(db, spotId, cancellationToken);
        }

        // Comments/saved spots/check-ins/notifications left on content that's still owned
        // by someone else (anything on this user's own spots is already gone from the
        // cascade above).
        await db.Comments.Where(c => c.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.SavedSpots.Where(s => s.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.CheckIns.Where(c => c.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.Notifications.Where(n => n.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);

        // Auth-related rows tied to this account.
        await db.RefreshTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.EmailVerificationTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.ExternalLogins.Where(l => l.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
        await db.ExternalAuthTransactions.Where(t => t.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);


        db.Users.Remove(user);
        await db.SaveChangesAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
    }

    // A user's last rating on a spot leaves zero rows behind, which GroupBy produces no
    // groups for — unlike RateSpot.Handler's inline version of this query (which only ever
    // adds/updates a rating, so the "zero remain" case can't occur there), this must handle
    // it explicitly rather than via SingleAsync.
    private static async Task RecomputeRatingStatsAsync(IAppDbContext db, Guid spotId, CancellationToken cancellationToken)
    {
        var spot = await db.Spots.SingleOrDefaultAsync(s => s.Id == spotId, cancellationToken);
        if (spot is null)
        {
            return;
        }

        var stats = await db.Ratings
            .Where(r => r.SpotId == spotId)
            .GroupBy(r => r.SpotId)
            .Select(g => new { Average = g.Average(r => r.Value), Count = g.Count() })
            .SingleOrDefaultAsync(cancellationToken);

        spot.AverageRating = stats?.Average ?? 0;
        spot.RatingsCount = stats?.Count ?? 0;
        await db.SaveChangesAsync(cancellationToken);
    }
}
