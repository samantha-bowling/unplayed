
import React from 'react';

interface SteamLoaderProps {
  message?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'secondary'; 
}

export const SteamLoader = ({ 
  message = "Loading...", 
  size = 'md', 
  variant = 'primary' 
}: SteamLoaderProps) => {
  // Size mappings
  const sizeMap = {
    sm: {
      wrapper: 'h-8 w-8',
      circle: 'h-6 w-6',
      stroke: 2,
      text: 'text-xs mt-1'
    },
    md: {
      wrapper: 'h-12 w-12',
      circle: 'h-8 w-8',
      stroke: 2.5,
      text: 'text-sm mt-2'
    },
    lg: {
      wrapper: 'h-16 w-16',
      circle: 'h-12 w-12',
      stroke: 3,
      text: 'text-base mt-3'
    }
  };

  // Color variants
  const colorMap = {
    primary: {
      outer: 'stroke-unplayed-mint',
      inner: 'stroke-unplayed-pink/70',
      text: 'text-unplayed-mint'
    },
    secondary: {
      outer: 'stroke-unplayed-amber',
      inner: 'stroke-unplayed-mint/70',
      text: 'text-unplayed-amber'
    }
  };

  const currentSize = sizeMap[size];
  const currentColor = colorMap[variant];

  return (
    <div className="flex flex-col items-center justify-center">
      <div className={`relative ${currentSize.wrapper}`}>
        {/* Steam particle animation */}
        <div className="loader-steam absolute left-1/2 top-0">
          <div className={`h-2 w-2 rounded-full ${variant === 'primary' ? 'bg-unplayed-mint/40' : 'bg-unplayed-amber/40'}`}></div>
        </div>

        {/* Outer spinning circle */}
        <div className="absolute inset-0 animate-[spin_8s_linear_infinite]">
          <svg className="w-full h-full" viewBox="0 0 50 50">
            <circle
              className={`${currentColor.outer} fill-none`}
              cx="25"
              cy="25"
              r="20"
              strokeWidth={currentSize.stroke}
              strokeDasharray="40 140"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Inner spinning circle (opposite direction) */}
        <div className="absolute inset-0 animate-[spin_4s_linear_infinite_reverse]">
          <svg className="w-full h-full" viewBox="0 0 50 50">
            <circle
              className={`${currentColor.inner} fill-none`}
              cx="25"
              cy="25"
              r="15"
              strokeWidth={currentSize.stroke - 0.5}
              strokeDasharray="30 80"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Center pulsing dot */}
        <div
          className={`loader-dot absolute left-1/2 top-1/2 rounded-full ${variant === 'primary' ? 'bg-unplayed-mint' : 'bg-unplayed-amber'}`}
          style={{ width: `${currentSize.stroke * 2}px`, height: `${currentSize.stroke * 2}px` }}
        />
      </div>
      
      {/* Loading message with typing animation */}
      {message && (
        <div className={`loader-words ${currentSize.text} ${currentColor.text} font-mono`}>
          <span className="loader-typing inline-block overflow-hidden whitespace-nowrap">
            {message}
          </span>
        </div>
      )}
    </div>
  );
};

export default SteamLoader;
