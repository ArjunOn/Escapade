import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canReadMerchantListings, listingCursorPattern, listPublishedMerchantListings } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function MerchantListingsPage({ searchParams }: { searchParams: Promise<{ after?: string | string[] }> }) {
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !canReadMerchantListings(user.id)) notFound();
  const { after } = await searchParams;
  const cursor = typeof after === "string" ? after : null;
  if (after !== undefined && (cursor === null || !listingCursorPattern.test(cursor))) notFound();
  const { listings, nextCursor } = await listPublishedMerchantListings(db, cursor);
  return <section className="mx-auto max-w-2xl space-y-4 px-4 py-6" aria-labelledby="merchant-catalog-heading">
    <h1 id="merchant-catalog-heading" className="text-2xl font-semibold">Merchant listings</h1>
    {listings.length ? <ul className="space-y-4">
      {listings.map(listing => <li key={listing.id} className="card space-y-2 p-4">
        <h2 className="font-semibold">{listing.title}</h2>
        <p className="whitespace-pre-wrap break-words">{listing.description}</p>
        {listing.referralUrl && <a className="underline" href={listing.referralUrl} rel="noreferrer">Visit merchant website</a>}
      </li>)}
    </ul> : <p>No published merchant listings.</p>}
    <div className="flex flex-wrap gap-2">
      {cursor && <Link className="btn-secondary" href="/merchant/listings">First listings</Link>}
      {nextCursor && <Link className="btn-secondary" href={{ pathname: "/merchant/listings", query: { after: nextCursor } }}>Next listings</Link>}
    </div>
  </section>;
}
