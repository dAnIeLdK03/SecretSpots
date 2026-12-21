using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Options;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Configuration;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.CheckIns;

public static class CheckInsEndpoints
{
    public static IEndpointRouteBuilder MapCheckInsEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/spots/{spotId:guid}/checkins", async (
                Guid spotId, CreateCheckIn.RequestBody body, ISender sender, CancellationToken cancellationToken) =>
            {
                var command = new CreateCheckIn.Command(spotId, body.PhotoUrl, body.Latitude, body.Longitude);
                var result = await sender.Send(command, cancellationToken);
                return result.ToOkOrProblem();
            })
            .WithTags("CheckIns")
            .RequireAuthorization()
            .RequireNoRestriction(UserRestrictions.CheckIns)
            .Produces<CheckInResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status500InternalServerError)
            .Accepts<CreateCheckIn.RequestBody>("application/json");

        app.MapGet("/checkins/me", async (
                int? page, int? pageSize, IOptions<CheckInOptions> checkInOptions,
                ISender sender, CancellationToken cancellationToken) =>
            {
                var (resolvedPage, resolvedPageSize) = checkInOptions.Value.ResolvePaging(page, pageSize);
                var query = new GetMyCheckIns.Query(resolvedPage, resolvedPageSize);
                var result = await sender.Send(query, cancellationToken);
                return Results.Ok(result);
            })
            .WithTags("CheckIns")
            .RequireAuthorization()
            .Produces<PagedResponse<MyCheckInResponse>>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status500InternalServerError);

        return app;
    }
}
