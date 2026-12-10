import Link from "next/link";
import { merchantDraftsEnabled } from "@/lib/merchant-listing-draft";
import { notFound } from "next/navigation";
import { isMerchantReviewer, merchantReviewEnabled } from "@/lib/merchant-application";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MerchantReviewQueue } from "./MerchantReviewQueue";

export default async function MerchantReviewPage() {
  if (!merchantReviewEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !isMerchantReviewer(user.id)) notFound();
  return <>
    <MerchantReviewQueue subject={user.id} />
    {merchantDraftsEnabled() && <div className="mx-auto max-w-2xl px-4 pb-6">
      <Link className="btn-secondary" href="/operations/merchant-listing-reviews">Review submitted listings</Link>
    </div>}
  </>;
}
