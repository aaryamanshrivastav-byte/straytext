import React from 'react';
import { Laptop, Smartphone, Tablet } from 'lucide-react';
import type { DeviceType } from '../../shared/protocol';
import { getAnimalDataUrl } from '../identity/animals';

interface AvatarProps {
  name: string;
  color: string;
  animalId?: string;
  dataUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: 'p2p' | 'online' | 'offline';
  deviceType?: DeviceType;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

const DOT_MAP = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-[1.5px]',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  animalId,
  dataUrl,
  size = 'md',
  status,
  deviceType,
  className = '',
}) => {
  const src = dataUrl || getAnimalDataUrl(animalId);

  const statusColor =
    status === 'p2p'
      ? 'bg-emerald-500'
      : status === 'online'
        ? 'bg-sky-500'
        : status === 'offline'
          ? 'bg-zinc-300 dark:bg-zinc-600'
          : '';

  return (
    <div className={`relative inline-flex shrink-0 select-none ${className}`}>
      <img
        src={src}
        alt={name}
        className={`${SIZE_MAP[size]} rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15`}
      />

      {deviceType && (size === 'md' || size === 'lg') && (
        <span
          title={deviceType}
          className="absolute -bottom-0.5 -left-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white text-zinc-600 shadow-xs ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-white/15"
        >
          {deviceType === 'mobile' ? (
            <Smartphone className="h-2.5 w-2.5" />
          ) : deviceType === 'tablet' ? (
            <Tablet className="h-2.5 w-2.5" />
          ) : (
            <Laptop className="h-2.5 w-2.5" />
          )}
        </span>
      )}

      {status && (
        <span
          className={`absolute right-0 bottom-0 rounded-full border-white dark:border-zinc-950 ${DOT_MAP[size]} ${statusColor}`}
          title={
            status === 'p2p'
              ? 'Online'
              : status === 'online'
                ? 'Nearby'
                : 'Offline'
          }
        />
      )}
    </div>
  );
};
