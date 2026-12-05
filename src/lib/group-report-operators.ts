const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function groupReportReviewEnabled() {
  return process.env.ESCAPADE_GROUP_REPORT_REVIEW_ENABLED === "true";
}

export function isGroupReportOperator(subject: string) {
  return uuid.test(subject) && (process.env.ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS ?? "")
    .split(",").some(entry => entry.trim().toLowerCase() === subject.toLowerCase());
}
