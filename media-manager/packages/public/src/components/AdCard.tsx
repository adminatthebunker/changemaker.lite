import { useEffect, useRef, useCallback } from 'react';
import { useApi } from '../hooks/useApi';
import { MAKE_ACCOUNT_VARIANTS } from '../constants/makeAccountAds';
import type { PublicAd } from '../types';

interface AdCardProps {
  ad: PublicAd;
  onRegisterClick: () => void;
}

export function AdCard({ ad, onRegisterClick }: AdCardProps) {
  const { post } = useApi();
  const hasRecordedImpression = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Record impression when ad becomes visible
  useEffect(() => {
    if (hasRecordedImpression.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && !hasRecordedImpression.current) {
            hasRecordedImpression.current = true;
            recordImpression();
          }
        });
      },
      { threshold: 0.5 } // At least 50% visible
    );

    if (cardRef.current) {
      observer.observe(cardRef.current);
    }

    return () => observer.disconnect();
  }, [ad.id]);

  const recordImpression = async () => {
    try {
      await post(`/api/public/ads/${ad.id}/impression`, {});
    } catch (error) {
      // Silently fail - impression tracking is non-critical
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

  // Render Make Account ad
  if (ad.type === 'make_account' && ad.variant) {
    const variant = MAKE_ACCOUNT_VARIANTS[ad.variant];
    if (!variant) return null;

    return (
      <div
        ref={cardRef}
        className="group cursor-pointer rounded-none md:rounded-xl overflow-hidden hover:ring-2 hover:ring-purple-500 transition-all"
        onClick={handleClick}
      >
        {/* Visual area - matches VideoCard aspect ratio */}
        <div className={`relative aspect-video bg-gradient-to-br ${variant.gradient}`}>
          {/* Background pattern */}
          <div className="absolute inset-0 opacity-10">
            <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <defs>
                <pattern id={`pattern-${ad.id}`} x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
                  <circle cx="10" cy="10" r="2" fill="currentColor" />
                </pattern>
              </defs>
              <rect width="100" height="100" fill={`url(#pattern-${ad.id})`} />
            </svg>
          </div>

          {/* Content centered in visual area */}
          <div className="absolute inset-0 p-3 flex flex-col items-center justify-center z-10">
            {/* Icon */}
            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center mb-2">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={variant.icon} />
              </svg>
            </div>

            {/* Title */}
            <h3 className="text-base font-bold text-white text-center">{variant.title}</h3>
            <p className="text-white/80 text-xs text-center mb-2">{variant.headline}</p>

            {/* Benefits - compact */}
            <div className="space-y-0.5">
              {variant.benefits.slice(0, 2).map((benefit, i) => (
                <div key={i} className="flex items-center gap-1 text-white/90 text-xs">
                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  <span>{benefit}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ad badge */}
          <div className="absolute top-2 right-2 px-2 py-0.5 bg-black/30 text-white/70 text-xs rounded backdrop-blur-sm z-20">
            Ad
          </div>
        </div>

        {/* Info section - matches VideoCard structure */}
        <div className={`p-3 md:p-4 bg-gradient-to-br ${variant.gradient}`}>
          <button className="w-full py-1.5 bg-white/20 hover:bg-white/30 text-white text-sm font-medium rounded-lg transition-colors">
            {variant.buttonText}
          </button>
        </div>
      </div>
    );
  }

  // Render Custom ad
  return (
    <div
      ref={cardRef}
      className="group cursor-pointer bg-gray-900 rounded-none md:rounded-xl overflow-hidden hover:ring-2 hover:ring-purple-500 transition-all"
      onClick={handleClick}
    >
      <div className="relative aspect-video overflow-hidden bg-gray-800">
        {ad.imagePath ? (
          <img
            src={ad.imagePath}
            alt={ad.title || 'Advertisement'}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-800">
            <svg className="w-16 h-16 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />

        {/* Ad badge */}
        <div className="absolute top-2 right-2 px-2 py-0.5 bg-black/50 text-white/80 text-xs rounded backdrop-blur-sm">
          Ad
        </div>

        {/* External link indicator */}
        {ad.linkUrl && (
          <div className="absolute bottom-2 right-2 p-1.5 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </div>
        )}
      </div>

      {/* Info section to match VideoCard */}
      <div className="p-3 md:p-4">
        {ad.title && (
          <p className="text-sm text-gray-300 truncate">{ad.title}</p>
        )}
        <p className="text-xs text-gray-500">Sponsored</p>
      </div>
    </div>
  );
}
