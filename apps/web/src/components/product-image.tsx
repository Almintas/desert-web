import { cloudinaryImageUrl, type PublicProductImageDto } from '@desert-web/shared';

const WIDTHS = [320, 480, 640, 960];
/** Card: 1 column up to 600 px, 2 up to 960 px, 3 wider, no wider than ~370 px (see globals.css). */
const SIZES =
  '(max-width: 599px) min(calc(100vw - 32px), 480px), (max-width: 959px) calc(50vw - 40px), 370px';

interface Props {
  image: PublicProductImageDto | undefined;
  alt: string;
  /** In the first row: loaded right away, the first one with high priority. */
  eager: boolean;
  priority: boolean;
  /** The `sizes` attribute, if the image is not card-sized (e.g. on the order page). */
  sizes?: string;
}

/** The main image 4:3, Cloudinary picks the format and size (srcset). */
export function ProductImage({ image, alt, eager, priority, sizes = SIZES }: Props) {
  if (!image) {
    return (
      <div className="product-image placeholder" aria-hidden="true">
        <span>🧁</span>
      </div>
    );
  }
  const src = (w: number) =>
    cloudinaryImageUrl(image.url, { width: w, height: Math.round((w * 3) / 4) });
  return (
    <img
      className="product-image"
      src={src(640)}
      srcSet={WIDTHS.map((w) => `${src(w)} ${w}w`).join(', ')}
      sizes={sizes}
      width={640}
      height={480}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
    />
  );
}
