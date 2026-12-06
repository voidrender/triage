/**
 * Replaces `{name}` placeholders with values from `vars`.
 * Placeholders without a matching value are left as they are.
 */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(vars, name) ? (vars[name] ?? placeholder) : placeholder,
  );
}
