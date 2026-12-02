using System.Runtime.CompilerServices;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace SecretSpots.Features.Common.Configuration;

public static class RequiredOptions
{
    // Binds an options class like Configure<T> does. With validate on, the app refuses to start
    // when any of its `required` string properties is missing: `required` is only checked by the
    // compiler, so the configuration binder would otherwise leave it null and the first request
    // needing it (a login, a photo upload) would fail instead of the deploy.
    public static IServiceCollection AddRequiredOptions<TOptions>(
        this IServiceCollection services, IConfiguration configuration, string sectionName, bool validate)
        where TOptions : class
    {
        var options = services.AddOptions<TOptions>().Bind(configuration.GetSection(sectionName));
        if (!validate)
        {
            return services;
        }

        var required = typeof(TOptions).GetProperties()
            .Where(p => p.PropertyType == typeof(string) && p.IsDefined(typeof(RequiredMemberAttribute), inherit: true))
            .ToList();
        options
            .Validate(
                value => required.All(p => !string.IsNullOrWhiteSpace((string?)p.GetValue(value))),
                $"Missing configuration: {string.Join(", ", required.Select(p => $"{sectionName}:{p.Name}"))} must all be set.")
            .ValidateOnStart();
        return services;
    }
}
