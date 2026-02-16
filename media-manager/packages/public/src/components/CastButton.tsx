interface CastButtonProps {
  isAvailable: boolean;
  isConnected: boolean;
  deviceName: string | null;
  onRequestSession: () => void;
  onEndSession: () => void;
  className?: string;
}

export function CastButton({
  isAvailable,
  isConnected,
  deviceName,
  onRequestSession,
  onEndSession,
  className = '',
}: CastButtonProps) {
  if (!isAvailable) {
    return null;
  }

  const handleClick = () => {
    if (isConnected) {
      onEndSession();
    } else {
      onRequestSession();
    }
  };

  return (
    <button
      onClick={handleClick}
      className={`cast-button ${isConnected ? 'cast-button--connected' : ''} ${className}`}
      title={isConnected ? `Casting to ${deviceName}` : 'Cast to device'}
      aria-label={isConnected ? `Stop casting to ${deviceName}` : 'Cast to device'}
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="currentColor"
        className={isConnected ? 'text-blue-400' : 'text-gray-300 hover:text-white'}
      >
        {isConnected ? (
          // Connected cast icon (with waves filled)
          <path d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
        ) : (
          // Disconnected cast icon
          <path d="M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z" />
        )}
      </svg>
      {isConnected && (
        <span className="cast-button__indicator" />
      )}
    </button>
  );
}
