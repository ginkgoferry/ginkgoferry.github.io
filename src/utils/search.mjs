/** Unicode 兼容归一化让全角/半角与大小写搜索使用同一口径。 */
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function prepareSearchEntries(entries) {
  return entries.map((post) => ({
    ...post,
    normalizedTitle: normalizeSearchText(post.title),
    normalizedDescription: normalizeSearchText(post.description),
    normalizedCategory: normalizeSearchText(post.category),
    normalizedTags: post.tags.map(normalizeSearchText),
    normalizedBody: normalizeSearchText(post.body),
  }));
}

function scoreTerm(post, term) {
  let score = 0;
  let found = false;

  if (post.normalizedTitle === term) {
    score += 120;
    found = true;
  } else if (post.normalizedTitle.startsWith(term)) {
    score += 85;
    found = true;
  } else if (post.normalizedTitle.includes(term)) {
    score += 65;
    found = true;
  }

  if (post.normalizedCategory === term) {
    score += 55;
    found = true;
  } else if (post.normalizedCategory.includes(term)) {
    score += 35;
    found = true;
  }

  if (post.normalizedTags.some((tag) => tag === term)) {
    score += 55;
    found = true;
  } else if (post.normalizedTags.some((tag) => tag.includes(term))) {
    score += 35;
    found = true;
  }

  if (post.normalizedDescription.includes(term)) {
    score += 25;
    found = true;
  }
  if (post.normalizedBody.includes(term)) {
    score += 10;
    found = true;
  }

  return found ? score : -1;
}

/**
 * 空格分隔的词采用 AND 语义；标题、分类与精确标签权重大于摘要和正文。
 * 同分时按发布日期倒序，再按标题排序，构建与浏览器结果保持确定性。
 */
export function searchEntries(entries, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  const terms = [...new Set(query.split(' ').filter(Boolean))].slice(0, 8);
  if (!terms.length) return [];

  return entries
    .map((post) => {
      let score = 0;
      for (const term of terms) {
        const termScore = scoreTerm(post, term);
        if (termScore < 0) return null;
        score += termScore;
      }

      if (terms.length > 1) {
        if (post.normalizedTitle.includes(query)) score += 80;
        else if (post.normalizedDescription.includes(query)) score += 30;
        else if (post.normalizedBody.includes(query)) score += 12;
      }

      const bodyTerm = terms.find((term) => post.normalizedBody.includes(term)) ?? null;
      return { post, score, bodyTerm };
    })
    .filter(Boolean)
    .sort((a, b) =>
      b.score - a.score
      || b.post.date.localeCompare(a.post.date)
      || a.post.title.localeCompare(b.post.title, 'zh-CN'),
    );
}

export function snippetParts(post, term) {
  if (!term) return null;
  const mapped = normalizedBodyMap(post);
  const at = mapped.text.indexOf(term);
  if (at < 0) return null;
  const matchStart = mapped.starts[at];
  const matchEnd = mapped.ends[at + term.length - 1];
  if (matchStart === undefined || matchEnd === undefined) return null;
  const before = Array.from(post.body.slice(0, matchStart));
  const after = Array.from(post.body.slice(matchEnd));
  const prefix = before.slice(-18).join('');
  const suffix = after.slice(0, 52).join('');
  return [
    `${before.length > 18 ? '…' : ''}${prefix}`,
    post.body.slice(matchStart, matchEnd),
    `${suffix}${after.length > 52 ? '…' : ''}`,
  ];
}

const bodyMapCache = new WeakMap();
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

/**
 * NFKC can expand one visible character into several search characters (for
 * example “ﬃ” → “ffi”). Keep a map back to the original UTF-16 offsets so the
 * highlighted snippet never slices the wrong text.
 */
function normalizedBodyMap(post) {
  const cached = bodyMapCache.get(post);
  if (cached) return cached;

  const source = String(post.body ?? '');
  let segments;
  if (segmenter) {
    segments = Array.from(segmenter.segment(source), ({ segment, index }) => ({
      segment,
      start: index,
      end: index + segment.length,
    }));
  } else {
    let offset = 0;
    segments = Array.from(source, (segment) => {
      const start = offset;
      offset += segment.length;
      return { segment, start, end: offset };
    });
  }

  let text = '';
  const starts = [];
  const ends = [];
  let pendingSpace = null;
  for (const { segment, start, end } of segments) {
    const normalized = segment.normalize('NFKC').toLowerCase();
    for (const character of normalized) {
      if (/\s/u.test(character)) {
        pendingSpace ??= { start, end };
        pendingSpace.end = end;
        continue;
      }
      if (pendingSpace && text) {
        text += ' ';
        starts.push(pendingSpace.start);
        ends.push(pendingSpace.end);
      }
      pendingSpace = null;
      text += character;
      for (let i = 0; i < character.length; i += 1) {
        starts.push(start);
        ends.push(end);
      }
    }
  }

  const result = { text, starts, ends };
  bodyMapCache.set(post, result);
  return result;
}
