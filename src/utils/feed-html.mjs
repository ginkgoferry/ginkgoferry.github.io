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
