import { notFound } from "next/navigation";
import { groupReportReviewEnabled, isGroupReportOperator } from "@/lib/group-report-operators";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { GroupReportQueue } from "./GroupReportQueue";

export default async function GroupReportReviewPage() {
  if (!groupReportReviewEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !isGroupReportOperator(user.id)) notFound();
  return <GroupReportQueue subject={user.id} />;
}
