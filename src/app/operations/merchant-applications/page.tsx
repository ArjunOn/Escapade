import { notFound } from "next/navigation";
import { isMerchantReviewer, merchantReviewEnabled } from "@/lib/merchant-application";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MerchantReviewQueue } from "./MerchantReviewQueue";

export default async function MerchantReviewPage() {
  if (!merchantReviewEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !isMerchantReviewer(user.id)) notFound();
  return <MerchantReviewQueue subject={user.id} />;
}
