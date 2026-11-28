'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';

/**
 * next/image con respaldo: si la version optimizada de la foto no carga
 * (por ejemplo, si Vercel responde 402 al superar el limite gratuito de
 * optimizacion), se muestra la foto original para que nunca quede vacia.
 */
export default function SafeImage({ onError, unoptimized, ...props }: ImageProps) {
  const [fallback, setFallback] = useState(false);

  return (
    <Image
      {...props}
      unoptimized={unoptimized || fallback}
      onError={(e) => {
        if (!fallback) setFallback(true);
        onError?.(e);
      }}
    />
  );
}
