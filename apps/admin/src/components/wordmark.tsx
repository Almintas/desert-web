import { SHOP_NAME } from '@desert-web/shared';

/**
 * A compact shop logo (like apps/web components/wordmark.tsx, without the macaron dot
 * and the small line): Bodoni Moda, "Vincento" above "Macarons". The space between the lines stays
 * in the text, so screen readers read "Vincento Macarons".
 */
export function Wordmark() {
  const words = SHOP_NAME.split(/\s+/).filter(Boolean);
  return (
    <p className="brand">
      {words.map((word, i) => (
        <span key={word} className="brand-line">
          {word}
          {i < words.length - 1 ? ' ' : null}
        </span>
      ))}
    </p>
  );
}
