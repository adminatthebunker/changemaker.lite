type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
type SpinnerColor = 'purple' | 'white' | 'green' | 'orange' | 'current';

interface LoadingSpinnerProps {
  /** Size of the spinner. Defaults to 'md' */
  size?: SpinnerSize;
  /** Color of the spinner. Defaults to 'purple' */
  color?: SpinnerColor;
  /** Additional CSS classes */
  className?: string;
}

const sizeClasses: Record<SpinnerSize, string> = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-8 w-8',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
};

const colorClasses: Record<SpinnerColor, string> = {
  purple: 'border-purple-500',
  white: 'border-white',
  green: 'border-green-500',
  orange: 'border-orange-500',
  current: 'border-current',
};

/**
 * Reusable loading spinner component
 *
 * @example
 * // Simple usage
 * <LoadingSpinner />
 *
 * // With size and color
 * <LoadingSpinner size="lg" color="white" />
 *
 * // Inline with text
 * <span className="flex items-center gap-2">
 *   <LoadingSpinner size="xs" color="current" />
 *   Loading...
 * </span>
 */
export function LoadingSpinner({ size = 'md', color = 'purple', className = '' }: LoadingSpinnerProps) {
  return (
    <div
      className={`animate-spin rounded-full border-b-2 ${sizeClasses[size]} ${colorClasses[color]} ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

/**
 * SVG-based spinner for inline button usage (matches the original SVG pattern)
 * Use this when you need the SVG directly (e.g., inside buttons with specific styling)
 */
export function LoadingSpinnerSVG({ size = 'sm', className = '' }: { size?: SpinnerSize; className?: string }) {
  const svgSizeClasses: Record<SpinnerSize, string> = {
    xs: 'w-3 h-3',
    sm: 'w-4 h-4',
    md: 'w-6 h-6',
    lg: 'w-8 h-8',
    xl: 'w-12 h-12',
  };

  return (
    <svg
      className={`animate-spin ${svgSizeClasses[size]} ${className}`}
      fill="none"
      viewBox="0 0 24 24"
      role="status"
      aria-label="Loading"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

export default LoadingSpinner;
