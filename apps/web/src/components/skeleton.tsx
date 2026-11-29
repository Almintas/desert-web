import type { CSSProperties } from 'react';

/** Pilka įkėlimo juosta (loading.tsx). `width`: CSS plotis, pvz., '60%' ar '8rem'. */
export function SkeletonLine({
  width = '100%',
  className = '',
  style,
}: {
  width?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={`skeleton skeleton-line${className ? ` ${className}` : ''}`}
      style={{ width, ...style }}
    />
  );
}

/** Prekės kortelės skeletas: tokio pat dydžio kaip tikra kortelė (nuotrauka 4:3 ir tekstas). */
export function ProductCardSkeleton() {
  return (
    <li className="product-card">
      <span className="product-image skeleton skeleton-image" />
      <div className="product-body">
        <SkeletonLine width="70%" className="skeleton-heading" />
        <SkeletonLine width="40%" />
        <SkeletonLine width="30%" />
        <span className="skeleton skeleton-button" />
      </div>
    </li>
  );
}
