function encodedSegment(value: string, kind: string): string {
  const segment = value.normalize('NFC');
  if (!segment || segment === '.' || segment === '..' || /[\/\\\u0000-\u001f\u007f-\u009f]/u.test(segment)) {
    throw new Error(`${kind}包含不安全的路径段：${JSON.stringify(value)}`);
  }
  return encodeURIComponent(segment);
}

/** 对动态路径的每个段分别编码，既保留嵌套文章，又不会让 #/? 变成 URL 语法。 */
export function postPath(id: string): string {
  const encoded = id
    .split('/')
    .map((segment) => encodedSegment(segment, '文章 ID'))
    .join('/');
  return `/posts/${encoded}/`;
}

export function categoryPath(category: string): string {
  return `/categories/${encodedSegment(category, '分类')}/`;
}

export function tagPath(tag: string): string {
  return `/tags/${encodedSegment(tag, '标签')}/`;
}

export function ogImagePath(id: string): string {
  const encoded = id
    .split('/')
    .map((segment) => encodedSegment(segment, '文章 ID'))
    .join('/');
  return `/og/${encoded}.png`;
}
