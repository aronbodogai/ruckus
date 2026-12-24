import { catalog } from '../shared/i18n';

export type TextKey = keyof typeof catalog.ui;
type Params = Record<string, number | string>;
const numbers = new Intl.NumberFormat('en');
const lists = new Intl.ListFormat('en', { type: 'conjunction' });

export const number = (value: number) => numbers.format(value);
export const list = (values: string[]) => lists.format(values);
export function fill(template: string, params: Params = {}) {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return typeof value === 'number' ? number(value) : value ?? match;
  });
}
export const text = (key: TextKey, params?: Params) => fill(catalog.ui[key], params);
export const chips = (count: number) => count === 1 ? text('chipOne') : text('chips', { count });
export { catalog };
