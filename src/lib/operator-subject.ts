export const operatorSubjectPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isAllowlistedOperator(subject: string, allowlist: string | undefined) {
  return operatorSubjectPattern.test(subject) && (allowlist ?? "")
    .split(",").some(entry => entry.trim().toLowerCase() === subject.toLowerCase());
}
