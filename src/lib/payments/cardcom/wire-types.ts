// Cardcom v11 wire shapes, pinned against the live OpenAPI schema
// (https://secure.cardcom.solutions/swagger/v11/swagger.json). Only the fields we use are
// declared. NOTE: Cardcom spells the nested result objects with a "z" — TranzactionInfo /
// TranzactionId — while other endpoints use "Transaction"; the casing below matches the
// LowProfile result exactly. These types never leak past CardcomProvider.

/** Request body for POST /api/v11/LowProfile/Create. */
export interface CardcomCreateRequest {
  TerminalNumber: number;
  ApiName: string;
  Operation: "ChargeOnly";
  ReturnValue: string;
  Amount: number;
  ISOCoinId: number;
  Language: string;
  ProductName: string;
  SuccessRedirectUrl: string;
  FailedRedirectUrl: string;
  WebHookUrl: string;
  Document: CardcomDocumentRequest;
}

export interface CardcomDocumentRequest {
  DocumentTypeToCreate: string;
  Name: string;
  Email: string;
  IsSendByEmail: boolean;
  Products: CardcomProductLine[];
}

export interface CardcomProductLine {
  Description: string;
  Quantity: number;
  UnitCost: number;
}

/** Response body from POST /api/v11/LowProfile/Create. */
export interface CardcomCreateResponse {
  ResponseCode: number;
  Description?: string;
  LowProfileId?: string;
  Url?: string;
}

/** Response body from POST /api/v11/LowProfile/GetLpResult. */
export interface CardcomLowProfileResult {
  ResponseCode: number;
  Description?: string;
  LowProfileId?: string;
  TranzactionId?: number;
  ReturnValue?: string;
  TranzactionInfo?: CardcomTranzactionInfo;
  DocumentInfo?: CardcomDocumentInfo;
}

export interface CardcomTranzactionInfo {
  Amount?: number;
  TranzactionId?: number;
}

export interface CardcomDocumentInfo {
  DocumentNumber?: number;
  DocumentUrl?: string;
}

/**
 * Request body for POST /api/v11/Transactions/RefundByTransactionId. Unlike LowProfile/Create
 * (API-name auth), the refund endpoint authenticates with ApiName + ApiPassword.
 * - A **credit/refund (זיכוי)**: `CancelOnly=false` + `PartialSum` = the exact amount to return
 *   (paid − cancellation fee). Card networks decline a credit on an un-settled same-day charge.
 * - A **void/cancel (ביטול עסקה)**: `CancelOnly=true`, no `PartialSum` — reverses the WHOLE original
 *   charge. The only path that clears a same-day charge, but it can't return a partial amount.
 */
export interface CardcomRefundRequest {
  ApiName: string;
  ApiPassword: string;
  TransactionId: number;
  /** Exact amount for a partial credit. Omitted for a void (which reverses the full charge). */
  PartialSum?: number;
  /** When true, void the whole transaction instead of issuing a credit. */
  CancelOnly: boolean;
  AllowMultipleRefunds: boolean;
}

/** Response body from POST /api/v11/Transactions/RefundByTransactionId. */
export interface CardcomRefundResponse {
  ResponseCode: number;
  Description?: string;
  // The refund's own transaction id. Cardcom's exact field name here is not pinned in the public
  // swagger (see pre-launch checklist); accept the casings the API is known to use.
  NewTranzactionId?: number;
  TranzactionId?: number;
}
