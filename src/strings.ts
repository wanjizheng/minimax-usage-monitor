/** Tiny `{0}`-style template helper. Pure. */

export function format(template: string, ...args: Array<string | number>): string {
  return template.replace(/\{(\d+)\}/g, (_match, index: string) => {
    const value = args[Number(index)];
    return value === undefined ? '' : String(value);
  });
}

export type Strings = Record<string, string>;
