import { expect, it } from 'vitest';
import { tools } from '@/tools/registry';
import { searchTools } from './catalog';

it('matches bilingual titles, full-width letters and terms from the description', () => {
  expect(searchTools(tools, ' ＪＳＯＮ   格式化 ')[0]?.id).toBe('json-formatter');
  expect(searchTools(tools, 'BASE64 raw bytes')[0]?.id).toBe('base64');
});

it('respects the scope and the order of favorites without changing the source', () => {
  const scope = tools.filter((tool) => tool.category === 'data').reverse();
  const saved = scope.map((tool) => tool.id);
  expect(searchTools(scope, 'Base64')).toHaveLength(0);
  expect(searchTools(scope, '  ').map((tool) => tool.id)).toEqual(saved);
  searchTools(scope, 'json', () => 1);
  expect(scope.map((tool) => tool.id)).toEqual(saved);
});

it('prioritizes an exact name even when other matches are favorites', () => {
  expect(searchTools(tools, 'json', (tool) => (tool.id === 'json-diff' ? 1 : 0))[0]?.id).toBe(
    'json-diff'
  );
  expect(searchTools(tools, 'Base64', (tool) => (tool.id === 'base64' ? 0 : 20))[0]?.id).toBe(
    'base64'
  );
});
