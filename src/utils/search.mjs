/** Unicode 兼容归一化让全角/半角与大小写搜索使用同一口径。 */
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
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
  const at = post.normalizedBody.indexOf(term);
  if (at < 0) return null;
  const start = Math.max(0, at - 18);
  const end = Math.min(post.body.length, at + term.length + 52);
  return [
    `${start > 0 ? '…' : ''}${post.body.slice(start, at)}`,
    post.body.slice(at, at + term.length),
    `${post.body.slice(at + term.length, end)}${end < post.body.length ? '…' : ''}`,
  ];
}
