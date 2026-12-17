using FluentValidation;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SecretSpots.Features.Common.Configuration;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Mediator;
using SecretSpots.Features.Common.Results;
using SecretSpots.Features.Common.Security;
using SecretSpots.Features.Common.Storage;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.Processing;

namespace SecretSpots.Features.Photos;

public static class UploadPhoto
{
    public record Command(IFormFile File) : IRequest<Result<UploadPhotoResponse>>;

    public class Validator : AbstractValidator<Command>
    {
        public Validator(IStringLocalizer<SharedResources> localizer, IOptions<PhotoOptions> photoOptions)
        {
            // Cascade(Stop) is required here — unlike built-in validators (MaximumLength etc.),
            // which no-op on null, these are custom Must() predicates that would NullReferenceException
            // on a null File if they still ran after NotNull() already failed.
            RuleFor(c => c.File)
                .Cascade(CascadeMode.Stop)
                .NotNull().WithMessage(localizer[PhotoMessageKeys.FileRequired].Value)
                .Must(f => f.Length > 0).WithMessage(localizer[PhotoMessageKeys.FileRequired].Value)
                .Must(f => f.Length <= photoOptions.Value.MaxFileSizeBytes)
                    .WithMessage(localizer[PhotoMessageKeys.FileTooLarge].Value);
        }
    }

    public class Handler(
        IPhotoStorage photoStorage,
        IOptions<PhotoOptions> photoOptions,
        IUserContext userContext,
        IStringLocalizer<SharedResources> localizer,
        ILogger<Handler> logger)
        : IRequestHandler<Command, Result<UploadPhotoResponse>>
    {
        // Only the formats phones/browsers actually upload. ImageSharp's default configuration also
        // decodes TIFF, BMP, GIF, etc., and its TIFF decoder has known memory-safety bugs that are
        // only fixed in license-key-gated versions — anything else is rejected as an invalid image.
        private static readonly DecoderOptions UploadDecoderOptions = new()
        {
            Configuration = new Configuration(
                new JpegConfigurationModule(),
                new PngConfigurationModule(),
                new WebpConfigurationModule()),
        };

        public async Task<Result<UploadPhotoResponse>> Handle(Command command, CancellationToken cancellationToken)
        {
            Image image;
            try
            {
                await using var uploadStream = command.File.OpenReadStream();

                // Identify reads only the header, not the full pixel grid, so a small-but-crafted
                // file (e.g. a PNG claiming a huge width/height) can be dimension-checked before
                // the memory-heavy full decode below ever runs.
                var info = await Image.IdentifyAsync(UploadDecoderOptions, uploadStream, cancellationToken);
                if (info is null)
                {
                    return Result<UploadPhotoResponse>.Failure(Error.BadRequest(PhotoMessageKeys.InvalidImage, localizer));
                }

                if ((long)info.Width * info.Height > photoOptions.Value.MaxDecodedPixels)
                {
                    return Result<UploadPhotoResponse>.Failure(Error.BadRequest(PhotoMessageKeys.ImageDimensionsTooLarge, localizer));
                }

                uploadStream.Position = 0;
                image = await Image.LoadAsync(UploadDecoderOptions, uploadStream, cancellationToken);
            }
            catch (ImageFormatException)
            {
                // Covers both "not an image at all" (UnknownImageFormatException) and "corrupt/
                // truncated image data" (InvalidImageContentException) — the authoritative check
                // is a real decode attempt, not trusting the client-supplied Content-Type/extension.
                return Result<UploadPhotoResponse>.Failure(Error.BadRequest(PhotoMessageKeys.InvalidImage, localizer));
            }

            using (image)
            {
                // Strips GPS/EXIF (and IPTC/XMP, which can also carry location or author data) —
                // a phone photo's embedded GPS coordinates are often far more precise than
                // anything this app intentionally shares, and every upload here ends up on a
                // publicly viewable spot/check-in, so this must not leak through untouched.
                image.Metadata.ExifProfile = null;
                image.Metadata.IptcProfile = null;
                image.Metadata.XmpProfile = null;

                var maxDimension = photoOptions.Value.MaxDimensionPixels;
                image.Mutate(x => x.Resize(new ResizeOptions
                {
                    // Only downscales if larger than maxDimension — never upscales a smaller image.
                    Mode = ResizeMode.Max,
                    Size = new Size(maxDimension, maxDimension),
                }));

                // Level2 encodes ~3x faster than the default Level4 for ~6% larger files.
                var encoder = new WebpEncoder
                {
                    Quality = photoOptions.Value.WebpQuality,
                    Method = WebpEncodingMethod.Level2,
                };

                using var outputStream = new MemoryStream();
                await image.SaveAsync(outputStream, encoder, cancellationToken);
                outputStream.Position = 0;

                // Prefixed with the uploader's own id so IsOwnPhotoUrl can enforce that a photo
                // URL submitted on a spot/check-in actually belongs to whoever is submitting it —
                // see the comment there for what this closes off.
                var key = $"{userContext.UserId}/{Guid.NewGuid()}.webp";
                var url = await photoStorage.UploadAsync(outputStream, "image/webp", key, cancellationToken);

                logger.LogInformation(PhotoLogMessages.PhotoUploaded, key, userContext.UserId);

                return Result<UploadPhotoResponse>.Success(new UploadPhotoResponse(url));
            }
        }
    }
}
