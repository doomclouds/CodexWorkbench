import type { LinkObjectProps } from './contracts.js';
import './media-object.css';

function paperScheme(paper: string | undefined) {
  const color = paper?.trim().toLowerCase() ?? '';
  if (color === 'white' || color === 'black') {
    return color === 'white' ? 'light' : 'dark';
  }

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/u.exec(color)?.[1];
  const rgb = /^rgb\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)\s*\)$/u.exec(color);
  const expanded = hex?.length === 3 ? hex.replace(/./gu, '$&$&') : hex;
  const channels = expanded
    ? [0, 2, 4].map((offset) => Number.parseInt(expanded.slice(offset, offset + 2), 16))
    : rgb?.slice(1).map(Number);

  if (!channels) {
    return undefined;
  }

  const luminance = channels.reduce((sum, channel, index) => {
    const scale = Math.min(255, channel) / 255;
    const linear = scale <= 0.04045 ? scale / 12.92 : ((scale + 0.055) / 1.055) ** 2.4;
    return sum + linear * ([0.2126, 0.7152, 0.0722][index] ?? 0);
  }, 0);

  return luminance >= 0.18 ? 'light' : 'dark';
}

export function safeHttpLink(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const url = URL.parse(value);
  if (!url || url.username || url.password) {
    return undefined;
  }

  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
}

export function ExternalLinkIcon({ size = 17 }: { readonly size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6m0-6-9 9m6 1v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

export function LinkObject({
  label,
  href,
  paper,
  interactive = true,
  showDetails = true,
}: LinkObjectProps) {
  const url = safeHttpLink(href);
  const title = label || '链接';
  const address = url ? URL.parse(url)?.host : href;

  return (
    <div
      className="luming-media-link"
      data-link-paper-scheme={paperScheme(paper)}
      style={{ backgroundColor: paper }}
      title={showDetails ? undefined : title}
    >
      <span className="luming-media-link__icon" aria-hidden="true">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="m10 13 4-4m-6 7-1 1a3.5 3.5 0 1 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 7a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 1 0-5-5l-1 1" />
        </svg>
      </span>
      {showDetails && (
        <div className="luming-media-link__content">
          <strong>{title}</strong>
          {address && <span title={href}>{address}</span>}
        </div>
      )}
      {showDetails && url && interactive && (
        <a
          className="luming-media-link__target"
          aria-label="打开链接"
          href={url}
          title={href}
          target="_blank"
          rel="noopener noreferrer"
          data-canvas-native=""
        >
          <ExternalLinkIcon />
        </a>
      )}
    </div>
  );
}
