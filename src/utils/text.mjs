/**
 * Markdown body -> plain text. Images retain meaningful alt text and links
 * retain their visible labels, but destination URLs are never counted as body
 * copy. Search can retain code; summaries skip fenced code by default.
 *
 * @param {string} body
 * @param {{ includeCode?: boolean }} [options]
 */
export function markdownToPlainText(body, { includeCode = false } = {}) {
  const protectedCode = [];
  const protect = (value) => {
    const index = protectedCode.push(value) - 1;
    return `\uE000${index}\uE001`;
  };

  let text = protectFencedCode(String(body ?? ''), includeCode, protect);
  // Inline code is visible prose even when full fenced listings are omitted.
  text = text.replace(/(`+)([\s\S]*?)\1/g, (_whole, _ticks, code) => {
    let value = code.replace(/[\r\n]+/g, ' ');
    if (/^\s[\s\S]*\s$/.test(value) && /\S/.test(value)) value = value.slice(1, -1);
    return protect(value);
  });

  text = text
    .replace(/^ {0,3}\[[^\]]+\]:\s+\S+.*$/gm, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  text = visibleMarkdownLabels(text)
    .replace(/<((?:https?:\/\/|mailto:)[^>]+)>/gi, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\^[^\]]+\]/g, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-+*]|\d+[.)])\s+/gm, '')
    .replace(/^\s{0,3}(?:[-*_]\s*){3,}$/gm, ' ')
    .replace(/\\([\\`*{}\[\]()#+\-.!_>])/g, '$1')
    .replace(/[\[\]`*_~|#]/g, ' ');

  text = decodeEntities(text).replace(/\uE000(\d+)\uE001/g, (_whole, index) => (
    protectedCode[Number(index)] ?? ''
  ));
  return text.replace(/\s+/g, ' ').trim();
}

function protectFencedCode(source, includeCode, protect) {
  const output = [];
  const lines = source.match(/.*(?:\r?\n|$)/g)?.filter(Boolean) ?? [];
  let fence = null;
  let code = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r?\n$/, '');
    if (!fence) {
      const opening = line.match(/^ {0,3}(`{3,}|~{3,})[^\r\n]*$/);
      if (!opening) {
        output.push(rawLine);
        continue;
      }
      fence = { char: opening[1][0], length: opening[1].length };
      code = [];
      continue;
    }

    const closing = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
    if (closing && closing[1][0] === fence.char && closing[1].length >= fence.length) {
      if (includeCode) output.push(` ${protect(code.join('\n'))} `);
      else output.push(' ');
      fence = null;
      code = [];
    } else {
      code.push(line);
    }
  }
  // CommonMark treats an unclosed fence as extending to EOF.
  if (fence) output.push(includeCode ? ` ${protect(code.join('\n'))} ` : ' ');
  return output.join('');
}

function visibleMarkdownLabels(source) {
  let output = '';
  for (let index = 0; index < source.length;) {
    const image = source[index] === '!' && source[index + 1] === '[';
    if (!image && source[index] !== '[') {
      output += source[index];
      index += 1;
      continue;
    }
    const labelStart = index + (image ? 2 : 1);
    const labelEnd = matchingDelimiter(source, labelStart - 1, '[', ']');
    if (labelEnd === -1) {
      output += source[index];
      index += 1;
      continue;
    }

    let end = labelEnd + 1;
    if (source[end] === '(') {
      const destinationEnd = matchingDelimiter(source, end, '(', ')');
      if (destinationEnd === -1) {
        output += source[index];
        index += 1;
        continue;
      }
      end = destinationEnd + 1;
    } else if (source[end] === '[') {
      const referenceEnd = matchingDelimiter(source, end, '[', ']');
      if (referenceEnd === -1) {
        output += source[index];
        index += 1;
        continue;
      }
      end = referenceEnd + 1;
    } else if (image) {
      // A shortcut image reference still renders the alt label.
      end = labelEnd + 1;
    } else {
      output += source.slice(index, labelEnd + 1);
      index = labelEnd + 1;
      continue;
    }

    output += source.slice(labelStart, labelEnd);
    index = end;
  }
  return output;
}

function matchingDelimiter(source, start, opening, closing) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '\\') {
      index += 1;
      continue;
    }
    if (source[index] === opening) depth += 1;
    else if (source[index] === closing) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function decodeEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(?:#(x[\da-f]+|\d+)|([a-z]+));/gi, (whole, numeric, name) => {
    if (numeric) {
      const hex = numeric[0].toLowerCase() === 'x';
      const point = Number.parseInt(hex ? numeric.slice(1) : numeric, hex ? 16 : 10);
      try {
        return String.fromCodePoint(point);
      } catch {
        return '\uFFFD';
      }
    }
    return named[name.toLowerCase()] ?? whole;
  });
}
