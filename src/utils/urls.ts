/** 对动态路径的每个段分别编码，既保留嵌套文章，又不会让 #/? 变成 URL 语法。 */
export function postPath(id: string): string {
  const encoded = id
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `/posts/${encoded}/`;
}

export function categoryPath(category: string): string {
  return `/categories/${encodeURIComponent(category)}/`;
}

export function tagPath(tag: string): string {
  return `/tags/${encodeURIComponent(tag)}/`;
}
