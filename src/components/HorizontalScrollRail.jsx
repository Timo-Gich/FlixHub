import { useCallback, useEffect, useRef, useState } from 'react';

export default function HorizontalScrollRail({
  label,
  contentLength,
  className,
  children,
  prominentControls = false,
}) {
  const railRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollArrows = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    setCanScrollLeft(rail.scrollLeft > 0);
    setCanScrollRight(rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;

    updateScrollArrows();
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateScrollArrows);
    observer?.observe(rail);
    Array.from(rail.children).forEach((child) => observer?.observe(child));

    window.addEventListener('resize', updateScrollArrows);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollArrows);
    };
  }, [contentLength, updateScrollArrows]);

  const scrollRail = (direction) => {
    const rail = railRef.current;
    if (!rail) return;
    rail.scrollBy({ left: direction * rail.clientWidth * 0.8, behavior: 'smooth' });
  };

  const controlClassName = prominentControls
    ? 'absolute top-1/2 z-[60] flex h-[68px] min-h-11 w-11 min-w-11 -translate-y-1/2 items-center justify-center border border-ink-border bg-black/75 text-white opacity-[.55] shadow transition-[opacity,background-color] duration-200 hover:bg-black/90 hover:opacity-100 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand'
    : 'pointer-events-none absolute top-1/2 z-[60] hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-ink-border bg-ink-raised/90 text-white opacity-0 shadow transition group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 hover:bg-brand md:flex';

  return (
    <div className="group/rail relative">
      <div
        ref={railRef}
        onScroll={updateScrollArrows}
        className={className}
      >
        {children}
      </div>

      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollRail(-1)}
          aria-label={`Scroll ${label} row left`}
          title="Scroll left"
          className={`${controlClassName} ${prominentControls ? 'left-0 rounded-r-lg' : 'left-0 rounded-full'}`}
        >
          <svg viewBox="0 0 24 24" className={prominentControls ? 'h-8 w-8' : 'h-5 w-5'} fill="none" stroke="currentColor"
               strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
      )}

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollRail(1)}
          aria-label={`Scroll ${label} row right`}
          title="Scroll right"
          className={`${controlClassName} ${prominentControls ? 'right-0 rounded-l-lg' : 'right-0 rounded-full'}`}
        >
          <svg viewBox="0 0 24 24" className={prominentControls ? 'h-8 w-8' : 'h-5 w-5'} fill="none" stroke="currentColor"
               strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
