// Same footprint as FeaturedSpotCard, so the grid doesn't jump when the real cards arrive.
export function SpotCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex min-w-0 animate-pulse flex-col overflow-hidden rounded-xl border border-contour bg-card shadow-sm"
    >
      <div className="h-40 w-full shrink-0 bg-contour" />
      <div className="flex flex-col gap-2 p-4">
        <div className="h-4 w-3/4 rounded bg-contour" />
        <div className="h-3 w-1/3 rounded bg-contour" />
        <div className="mt-1 h-3 w-full rounded bg-contour" />
        <div className="h-3 w-2/3 rounded bg-contour" />
      </div>
    </div>
  );
}
