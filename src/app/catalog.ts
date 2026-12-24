import { tools, type Tool, type Category } from '@/tools/registry';
import { translate } from '@/i18n';
export type Scope = 'all' | 'favorites' | 'recent' | Category;
export const scopeLabel = (scope: Scope) =>
  scope === 'all'
    ? 'common.allTools'
    : scope === 'favorites' || scope === 'recent'
      ? 'common.' + scope
      : 'categories.' + scope;
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().trim();
// 仅索引静态元数据，用户输入和工具草稿不进入索引。
const index = new Map(
  tools.map((tool) => {
    const names = [tool.id, translate('zh-CN', tool.titleKey), translate('en', tool.titleKey)].map(
      normalize
    );
    const text = normalize(
      [
        ...names,
        ...tool.keywords,
        translate('zh-CN', tool.descriptionKey),
        translate('en', tool.descriptionKey),
      ].join(' ')
    );
    return [tool.id, { names, text }];
  })
);

export function searchTools(source: Tool[], query: string, preference?: (tool: Tool) => number) {
  const phrase = normalize(query);
  const terms = phrase.split(/\s+/);
  return source
    .flatMap((tool) => {
      const entry = index.get(tool.id);
      if (!entry || !terms.every((term) => entry.text.includes(term))) return [];
      const rank = !phrase
        ? 0
        : entry.names.includes(phrase)
          ? 2
          : entry.names.some((name) => name.includes(phrase))
            ? 1
            : 0;
      return [{ tool, rank, priority: preference?.(tool) ?? 0 }];
    })
    .sort((a, b) => b.rank - a.rank || b.priority - a.priority)
    .map((item) => item.tool);
}
