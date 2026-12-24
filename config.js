/* ListingMint runtime config — public links only (no secrets, no personal details). */
window.LISTINGMINT_CONFIG = {
  /* Pro checkout links (Gumroad):
   *   Monthly = recurring membership ($9/month, cancel anytime)
   *   Lifetime = one-time purchase ($29) */
  CHECKOUT_URL_MONTHLY: 'https://goodpicklab.gumroad.com/l/listingmint-pro-monthly',
  CHECKOUT_URL_LIFETIME: 'https://goodpicklab.gumroad.com/l/listingmint-pro-lifetime',
  /* Optional single fallback link used only when a plan-specific link above is empty. */
  CHECKOUT_URL: '',
  /* Gumroad product IDs — a license key from either product unlocks ListingMint Pro.
   * Verified in the browser with POST https://api.gumroad.com/v2/licenses/verify */
  PRO_PRODUCT_ID_MONTHLY: 'CzoD003z1uFkgSPXsOCaRA==',
  PRO_PRODUCT_ID_LIFETIME: 'C9y-omvt9z6PmX9F_xBP2w==',
  PRO_VERIFY_URL: 'https://api.gumroad.com/v2/licenses/verify',
};
