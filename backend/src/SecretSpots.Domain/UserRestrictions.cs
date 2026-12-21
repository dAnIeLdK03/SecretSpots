namespace SecretSpots.Domain;

[Flags]
public enum UserRestrictions
{
    None = 0,
    SignIn = 1,
    Comments = 2,
    CheckIns = 4,
    Ratings = 8,
    Spots = 16,
    Reports = 32,
    Assistant = 64,
}
