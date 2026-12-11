import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { merchantOnboardingEnabled } from "@/lib/merchant-application";
import { canReadMerchantListings, merchantDraftsEnabled, merchantListingsEnabled, merchantReferralsEnabled } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MerchantApplicationForm } from "./MerchantApplicationForm";

export default async function MerchantApplicationPage() {
  if (!merchantOnboardingEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error) redirect("/login");
  return <>
    <MerchantApplicationForm subject={user.id} draftsEnabled={merchantDraftsEnabled()} publicationEnabled={merchantListingsEnabled()} referralsEnabled={merchantReferralsEnabled()} />
    {canReadMerchantListings(user.id) && <div className="mx-auto max-w-2xl px-4 pb-6">
      <Link className="btn-secondary" href="/merchant/listings">Browse merchant listings</Link>
    </div>}
  </>;
}
