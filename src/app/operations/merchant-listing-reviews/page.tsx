import { notFound } from "next/navigation";
import { isMerchantReviewer, merchantReviewEnabled } from "@/lib/merchant-application";
import { merchantDraftsEnabled } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MerchantListingReviewQueue } from "./MerchantListingReviewQueue";

export default async function MerchantListingReviewPage() {
  if (!merchantReviewEnabled() || !merchantDraftsEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !isMerchantReviewer(user.id)) notFound();
  return <MerchantListingReviewQueue subject={user.id} />;
}
