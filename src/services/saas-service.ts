import { canAccessFeature, FeatureKey, SubscriptionTier } from "@/lib/feature-flags";

export function getCurrentTier(): SubscriptionTier {
  // The approved PRD prohibits consumer subscriptions; all accounts remain free.
  return "free";
}

export function isFeatureEnabled(feature: FeatureKey): boolean {
  return canAccessFeature(getCurrentTier(), feature);
}

