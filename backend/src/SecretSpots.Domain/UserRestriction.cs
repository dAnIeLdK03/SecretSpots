namespace SecretSpots.Domain;

// One row per restriction ever set, kept after it's lifted or expires as the moderation history.
// Active while LiftedAt is null and ExpiresAt (if any) is still in the future.
public class UserRestriction : IHasCreatedAt
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public UserRestrictions Restrictions { get; set; }
    public required string Reason { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LiftedAt { get; set; }
    public Guid? LiftedByUserId { get; set; }
}
