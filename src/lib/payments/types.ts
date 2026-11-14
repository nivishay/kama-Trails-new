// Provider-neutral payment contract (DECISIONS #5/#45). Business code depends only on
// these shapes; the Cardcom specifics live behind CardcomProvider, so switching or adding a
// provider is one new class and a go-live credentials swap — nothing else changes.

/** A booking reduced to exactly what a checkout needs — no DB or framework coupling. */
export interface CheckoutRequest {
  /** Correlates the provider's result back to our booking (Cardcom ReturnValue, #38). */
  bookingId: string;
  /** The amount required to confirm, in shekels (#35) — full total in v1 (#40). */
  amount: number;
  customerName: string;
  customerEmail: string;
  /** Receipt line description, e.g. "השתתפות בטיול …" — addresses the חשבונית (#36). */
  description: string;
  successUrl: string;
  failedUrl: string;
  webhookUrl: string;
}

export interface CheckoutSession {
  /** Hosted payment page the browser is redirected to. */
  redirectUrl: string;
  /** Provider session id (Cardcom LowProfileId) — stored on the booking to re-verify (#38). */
  sessionId: string;
}

/** Reference to a receipt/חשבונית the provider issued (#36). */
export interface PaymentDocument {
  number: number;
  url: string;
}

/** The verified, normalized result of a payment session, pulled from the provider (#37). */
export interface PaymentResult {
  /** True only when the charge itself completed successfully. */
  success: boolean;
  /** Echo of the session that was queried. */
  sessionId: string;
  /** The provider's echoed correlation id — our booking id (#38). */
  bookingId: string | null;
  /** The charge id → payments.provider_ref (Cardcom TranzactionId, #38). */
  providerRef: string | null;
  /** Charged amount in shekels — the webhook checks this equals deposit_amount (#37). */
  amount: number | null;
  /** Issued receipt reference, if the provider created one (#36). */
  document: PaymentDocument | null;
}

/** Ask the provider to return money for a prior charge (DECISIONS #15 — admin, manual). */
export interface RefundRequest {
  /** The original succeeded charge's provider transaction id (`payments.provider_ref`). */
  providerRef: string;
  /** Amount to return, in shekels. May be less than the original charge (a partial refund). */
  amount: number;
  /**
   * True only when `amount` equals the FULL original charge (no cancellation fee kept). Lets the
   * provider fall back to a void/cancel if a credit is declined (card networks refuse crediting an
   * un-settled same-day charge). A void reverses the whole charge, so it is only valid for a full
   * refund — never set this for a partial refund, or the void would also return the kept fee.
   */
  voidFallback?: boolean;
}

/** Normalized outcome of a refund attempt. */
export interface RefundResult {
  /** True only when the provider confirmed the money was returned. */
  success: boolean;
  /** The refund transaction's id at the provider, when one was returned. */
  providerRef: string | null;
  /** True when the money was returned by voiding the original charge rather than a credit. */
  voided?: boolean;
}

export interface PaymentProvider {
  /** Open a hosted-page payment session for a booking. Maps to Cardcom LowProfile/Create. */
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  /** Pull the authoritative result of a session. Maps to Cardcom LowProfile/GetLpResult. */
  getResult(sessionId: string): Promise<PaymentResult>;
  /** Return money for a prior charge. Maps to Cardcom Transactions/RefundByTransactionId. */
  refund(request: RefundRequest): Promise<RefundResult>;
}
