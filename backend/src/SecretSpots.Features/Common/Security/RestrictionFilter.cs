using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Localization;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;

namespace SecretSpots.Features.Common.Security;

public static class RestrictionFilter
{
    public static RouteHandlerBuilder RequireNoRestriction(this RouteHandlerBuilder builder, UserRestrictions restriction) =>
        builder.AddEndpointFilter(async (context, next) =>
        {
            var services = context.HttpContext.RequestServices;
            var userId = services.GetRequiredService<IUserContext>().UserIdOrNull;
            if (userId is null)
            {
                return await next(context);
            }

            var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
            var active = await UserRestrictionQueries.FindActiveAsync(
                services.GetRequiredService<IAppDbContext>(), userId.Value, now, context.HttpContext.RequestAborted);

            if (active is not null && (active.Restrictions & restriction) != 0)
            {
                var localizer = services.GetRequiredService<IStringLocalizer<SharedResources>>();
                var error = UserRestrictionQueries.ToError(active, RestrictionMessageKeys.ActionRestricted, localizer);
                return Result<Unit>.Failure(error).ToProblem();
            }

            return await next(context);
        });
}
