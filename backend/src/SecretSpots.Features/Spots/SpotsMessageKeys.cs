namespace SecretSpots.Features.Spots;

// Keys into the shared SharedResources.resx / SharedResources.bg.resx pair
// (Common/Localization) — Spots keeps only the constants, not the translations.
public static class SpotsMessageKeys
{
    public const string NameRequired = "Spots.NameRequired";
    public const string NameTooLong = "Spots.NameTooLong";
    public const string DescriptionRequired = "Spots.DescriptionRequired";
    public const string DescriptionTooLong = "Spots.DescriptionTooLong";
    public const string PhotoUrlRequired = "Spots.PhotoUrlRequired";
    public const string PhotoUrlInvalid = "Spots.PhotoUrlInvalid";
    public const string PhotoUrlsTooMany = "Spots.PhotoUrlsTooMany";
    public const string InvalidCategory = "Spots.InvalidCategory";
    public const string RadiusOutOfRange = "Spots.RadiusOutOfRange";
    public const string NotFound = "Spots.NotFound";
    public const string NotYourSpot = "Spots.NotYourSpot";
    public const string NoChanges = "Spots.NoChanges";
    public const string ChangeRequestNotFound = "Spots.ChangeRequestNotFound";
    public const string DeletionReasonRequired = "Spots.DeletionReasonRequired";
    public const string DeletionReasonTooLong = "Spots.DeletionReasonTooLong";
    public const string PageOutOfRange = "Spots.PageOutOfRange";
    public const string PageSizeOutOfRange = "Spots.PageSizeOutOfRange";
    public const string AdminsCannotCreateSpots = "Spots.AdminsCannotCreateSpots";
}
