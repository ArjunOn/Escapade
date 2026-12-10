import { notFound, redirect } from "next/navigation";
import { merchantOnboardingEnabled } from "@/lib/merchant-application";
import { merchantDraftsEnabled } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MerchantApplicationForm } from "./MerchantApplicationForm";

export default async function MerchantApplicationPage() {
  if (!merchantOnboardingEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error) redirect("/login");
  return <MerchantApplicationForm subject={user.id} draftsEnabled={merchantDraftsEnabled()} />;
}
