using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Localization;
using SecretSpots.Features.Common.Localization;

namespace SecretSpots.Features.Common.Results;

public record Error(string Code, string Message, int StatusCode)
{
    // Extra problem-details fields for errors the frontend renders itself (e.g. a date to format
    // in the user's own time zone).
    public IReadOnlyDictionary<string, object?>? Extensions { get; init; }

    public static Error NotFound(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status404NotFound);

    public static Error Forbidden(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status403Forbidden);

    public static Error BadRequest(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status400BadRequest);

    public static Error Conflict(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status409Conflict);

    public static Error Unauthorized(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status401Unauthorized);

    public static Error TooManyRequests(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status429TooManyRequests);

    public static Error ServiceUnavailable(string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code].Value, StatusCodes.Status503ServiceUnavailable);
}
