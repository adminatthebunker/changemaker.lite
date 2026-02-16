import { useEffect, useRef, useCallback } from 'react';
import { useApi } from '../hooks/useApi';
import { MAKE_ACCOUNT_VARIANTS } from '../constants/makeAccountAds';
import type { PublicAd } from '../types';

interface QuickieAdItemProps {
  ad: PublicAd;
  isActive: boolean;
  onRegisterClick: () => void;
}

export function QuickieAdItem({ ad, isActive, onRegisterClick }: QuickieAdItemProps) {
  const { post } = useApi();
  const hasRecordedImpression = useRef(false);

  // Record impression when ad becomes active (scrolled into view)
  useEffect(() => {
    if (isActive && !hasRecordedImpression.current) {
      hasRecordedImpression.current = true;
      recordImpression();
    }
  }, [isActive]);

  const recordImpression = async () => {
    try {
      await post(`/api/public/ads/${ad.id}/impression`, {});
    } catch (error) {
      console.debug('Failed to record ad impression:', error);
    }
  };

  const recordClick = async () => {
    try {
      await post(`/api/public/ads/${ad.id}/click`, {});
    } catch (error) {
      console.debug('Failed to record ad click:', error);
    }
  };

  const handleClick = useCallback(async () => {
    await recordClick();

    if (ad.type === 'make_account') {
      onRegisterClick();
    } else if (ad.linkUrl) {
      window.open(ad.linkUrl, '_blank', 'noopener,noreferrer');
    }
  }, [ad, onRegisterClick]);

  // Render Make Account ad - full screen version
  if (ad.type === 'make_account' && ad.variant) {
    const variant = MAKE_ACCOUNT_VARIANTS[ad.variant];
    if (!variant) return null;

    return (
      <div
        className="h-full w-full snap-start snap-always flex items-center justify-center cursor-pointer"
        style={{ scrollSnapAlign: 'start' }}
        onClick={handleClick}
      >
        <div className={`relative w-full h-full bg-gradient-to-br ${variant.gradient} flex items-center justify-center`}>
          {/* Background pattern */}
          <div className="absolute inset-0 opacity-10">
            <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <defs>
                <pattern id={`pattern-quickie-${ad.id}`} x="0" y="0" width="10" height="10" patternUnits="userSpaceOnUse">
                  <circle cx="5" cy="5" r="1.5" fill="currentColor" />
                </pattern>
              </defs>
              <rect width="100" height="100" fill={`url(#pattern-quickie-${ad.id})`} />
            </svg>
          </div>

          {/* Content */}
          <div className="relative z-10 max-w-md w-full px-8 py-12 flex flex-col items-center text-center">
            {/* Icon */}
            <div className="w-20 h-20 bg-white/20 rounded-2xl flex items-center justify-center mb-6 backdrop-blur-sm">
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={variant.icon} />
              </svg>
            </div>

            {/* Title */}
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">{variant.title}</h2>
            <p className="text-xl text-white/80 mb-8">{variant.headline}</p>

            {/* Benefits */}
            <ul className="space-y-3 mb-8 w-full">
              {variant.benefits.map((benefit, i) => (
                <li key={i} className="flex items-center gap-3 text-white/90 text-lg justify-center">
                  <svg className="w-5 h-5 flex-shrink-0 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  {benefit}
                </li>
              ))}
            </ul>

            {/* CTA Button */}
            <button className="w-full max-w-xs py-4 bg-white/20 hover:bg-white/30 text-white text-lg font-semibold rounded-xl transition-colors backdrop-blur-sm border border-white/20">
              {variant.buttonText}
            </button>
          </div>

          {/* Ad badge */}
          <div className="absolute top-4 right-4 px-3 py-1 bg-black/30 text-white/70 text-sm rounded-full backdrop-blur-sm z-20">
            Ad
          </div>
        </div>
      </div>
    );
  }

  // Render Custom ad - full screen version
  return (
    <div
      className="h-full w-full snap-start snap-always flex items-center justify-center cursor-pointer"
      style={{ scrollSnapAlign: 'start' }}
      onClick={handleClick}
    >
      <div className="relative w-full h-full bg-gray-900">
        {/* Background image */}
        {ad.imagePath ? (
          <img
            src={ad.imagePath}
            alt={ad.title || 'Advertisement'}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-800 to-gray-900">
            <svg className="w-24 h-24 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Gradient overlay at bottom */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

        {/* Content at bottom */}
        <div className="absolute bottom-0 left-0 right-0 p-6 pb-20 md:pb-8">
          {ad.title && (
            <h3 className="text-2xl font-bold text-white mb-2 drop-shadow-lg">{ad.title}</h3>
          )}
          <p className="text-white/70 text-sm flex items-center gap-2">
            Sponsored
            {ad.linkUrl && (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            )}
          </p>
        </div>

        {/* Ad badge */}
        <div className="absolute top-4 right-4 px-3 py-1 bg-black/50 text-white/80 text-sm rounded-full backdrop-blur-sm z-20">
          Ad
        </div>
      </div>
    </div>
  );
}
