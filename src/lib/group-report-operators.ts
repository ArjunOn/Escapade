import { isAllowlistedOperator } from "./operator-subject.ts";

export function groupReportReviewEnabled() {
  return process.env.ESCAPADE_GROUP_REPORT_REVIEW_ENABLED === "true";
}

export function isGroupReportOperator(subject: string) {
  return isAllowlistedOperator(subject, process.env.ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS);
}
