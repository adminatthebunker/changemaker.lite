/**
 * Loading fallback component for React.lazy() Suspense boundaries.
 * Shows a centered spinner while lazy-loaded pages are being fetched.
 */
export function LoadingFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
        <p className="text-gray-400 text-sm">Loading...</p>
      </div>
    </div>
  );
}
