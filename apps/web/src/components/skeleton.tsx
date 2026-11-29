import type { CSSProperties } from 'react';

/** A grey loading bar (loading.tsx). `width`: CSS width, e.g. '60%' or '8rem'. */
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

/** Item card skeleton: the same size as a real card (4:3 image and text). */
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
