import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';

// Astro 的 Markdown 处理器会在用户插件之后再跑一次 rehype-raw。
// 因此 Feed 这里先主动解析 raw HTML，再立即套 GitHub 风格白名单；
// 后续流水线接触到的只会是已经净化过的 HAST 元素。
/** @type {any[]} */
export const feedRehypePlugins = [
  rehypeRaw,
  [rehypeSanitize, defaultSchema],
];

function decodeAttribute(value) {
  return value
    .replace(/&#(x[\da-f]+|\d+);/gi, (_whole, encoded) => {
      const hex = encoded[0].toLowerCase() === 'x';
      const point = Number.parseInt(hex ? encoded.slice(1) : encoded, hex ? 16 : 10);
      try {
        return String.fromCodePoint(point);
      } catch {
        return '\uFFFD';
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function encodeAttribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

const SAFE_PROTOCOLS = {
  src: new Set(['http:', 'https:']),
  href: new Set(['http:', 'https:', 'mailto:', 'tel:']),
};

/** Make feed links absolute and drop URL protocols that can execute content. */
export function absolutizeFeedHtml(code, postUrl) {
  return code.replace(
    /(^|[\s<])(src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gim,
    (_whole, prefix, attr, double, single, bare) => {
      const name = attr.toLowerCase();
      const raw = decodeAttribute(double ?? single ?? bare ?? '').trim();
      try {
        const url = new URL(raw, postUrl);
        if (!SAFE_PROTOCOLS[name].has(url.protocol)) return prefix;
        return `${prefix}${name}="${encodeAttribute(url.href)}"`;
      } catch {
        return prefix;
      }
    },
  );
}
