import { useState } from 'react';

function PosterLayers({ src, thumbnailSrc, alt, loading, imageClassName, fallback }) {
  const [thumbnailLoaded, setThumbnailLoaded] = useState(false);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const showFallback = !src || (imageFailed && (!thumbnailSrc || thumbnailFailed));
  const showSkeleton = !!src && !imageLoaded && !thumbnailLoaded && !showFallback;

  return (
    <>
      {showSkeleton && <span className="poster-shimmer absolute inset-0" aria-hidden="true" />}
      {thumbnailSrc && !thumbnailFailed && (
        <img
          src={thumbnailSrc}
          alt=""
          aria-hidden="true"
          loading={loading}
          decoding="async"
          onLoad={() => setThumbnailLoaded(true)}
          onError={() => setThumbnailFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-[opacity,filter,transform] duration-300 ${
            imageFailed && thumbnailLoaded
              ? 'scale-100 blur-0 opacity-100'
              : imageLoaded
                ? 'scale-105 blur-[8px] opacity-0'
                : thumbnailLoaded
                  ? 'scale-105 blur-[8px] opacity-100'
                  : 'scale-105 blur-[8px] opacity-0'
          }`}
        />
      )}
      {src && !imageFailed && (
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          onError={() => setImageFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 ${
            imageLoaded ? 'opacity-100' : ''
          } ${imageClassName}`}
        />
      )}
      {showFallback && (
        <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-brand/35 via-ink-raised to-ink">
          {fallback}
        </span>
      )}
    </>
  );
}

export default function PosterImage({
  src,
  thumbnailSrc,
  alt = '',
  loading = 'lazy',
  className = '',
  imageClassName = '',
  fallback = null,
  fill = false,
}) {
  return (
    <span
      className={`${fill ? 'absolute inset-0' : 'relative block aspect-[2/3]'} overflow-hidden bg-ink-raised ${className}`}
    >
      <PosterLayers
        key={`${src || ''}|${thumbnailSrc || ''}`}
        src={src}
        thumbnailSrc={thumbnailSrc}
        alt={alt}
        loading={loading}
        imageClassName={imageClassName}
        fallback={fallback}
      />
    </span>
  );
}
