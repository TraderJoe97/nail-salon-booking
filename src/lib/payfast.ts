import crypto from "node:crypto";

/**
 * Hardened PayFast (South Africa ZAR) integration ported cleanly to TypeScript.
 * - Generates MD5-signed checkout form payloads (Deposit OR Full Amount).
 * - Verifies ITN webhooks strictly server-side (signature + merchant + amount + /eng/query/validate).
 */

export interface PayFastConfig {
  isSandbox: boolean;
  merchantId: string;
  merchantKey: string;
  passphrase: string;
  processUrl: string;
  validateUrl: string;
}

export function getPayFastConfig(): PayFastConfig {
  const isSandbox = (process.env.PAYFAST_SANDBOX ?? "true").toLowerCase() !== "false";
  return {
    isSandbox,
    merchantId: process.env.PAYFAST_MERCHANT_ID ?? "10000100",
    merchantKey: process.env.PAYFAST_MERCHANT_KEY ?? "46f0cd694581a",
    passphrase: process.env.PAYFAST_PASSPHRASE ?? "",
    processUrl: isSandbox
      ? "https://sandbox.payfast.co.za/eng/process"
      : "https://www.payfast.co.za/eng/process",
    validateUrl: isSandbox
      ? "https://sandbox.payfast.co.za/eng/query/validate"
      : "https://www.payfast.co.za/eng/query/validate",
  };
}

/**
 * PayFast uses PHP-style urlencode (spaces as '+', uppercase hex escapes).
 */
function pfUrlEncode(value: string): string {
  return encodeURIComponent(value.trim())
    .replace(/%20/g, "+")
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function buildPayFastParameterString(
  data: Record<string, string>,
  passphrase?: string
): string {
  const pairs: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (key === "signature") continue;
    if (value !== undefined && value !== null && value !== "") {
      pairs.push(`${key}=${pfUrlEncode(value)}`);
    }
  }
  if (passphrase && passphrase.trim() !== "") {
    pairs.push(`passphrase=${pfUrlEncode(passphrase)}`);
  }
  return pairs.join("&");
}

export function generatePayFastSignature(
  data: Record<string, string>,
  passphrase?: string
): string {
  const paramString = buildPayFastParameterString(data, passphrase);
  return crypto.createHash("md5").update(paramString).digest("hex");
}

export interface CreatePayFastCheckoutParams {
  paymentReference: string; // m_payment_id
  bookingId: string; // custom_str1
  manageToken: string; // custom_str2
  paymentMode: "DEPOSIT" | "FULL"; // custom_str3
  amountCents: number;
  itemName: string;
  itemDescription: string;
  clientName: string;
  clientEmail?: string | null;
  clientPhoneE164?: string | null;
  appBaseUrl: string;
}

export function createPayFastCheckoutPayload(params: CreatePayFastCheckoutParams) {
  const cfg = getPayFastConfig();
  const nameParts = params.clientName.trim().split(/\s+/);
  const firstName = nameParts[0] || "Client";
  const lastName = nameParts.slice(1).join(" ") || "Guest";

  const baseUrl = params.appBaseUrl.replace(/\/$/, "");
  const fields: Record<string, string> = {
    merchant_id: cfg.merchantId,
    merchant_key: cfg.merchantKey,
    return_url: `${baseUrl}/manage/${params.manageToken}?payment=processing`,
    cancel_url: `${baseUrl}/manage/${params.manageToken}?payment=cancelled`,
    notify_url: `${baseUrl}/api/webhooks/payfast`,
    name_first: firstName,
    name_last: lastName,
    ...(params.clientEmail ? { email_address: params.clientEmail } : {}),
    ...(params.clientPhoneE164
      ? { cell_number: params.clientPhoneE164.replace(/^\+27/, "0").replace(/\D/g, "") }
      : {}),
    m_payment_id: params.paymentReference,
    amount: (params.amountCents / 100).toFixed(2),
    item_name: params.itemName.slice(0, 100),
    item_description: params.itemDescription.slice(0, 255),
    custom_str1: params.bookingId,
    custom_str2: params.manageToken,
    custom_str3: params.paymentMode,
  };

  const signature = generatePayFastSignature(fields, cfg.passphrase);

  return {
    processUrl: cfg.processUrl,
    isSandbox: cfg.isSandbox,
    fields: {
      ...fields,
      signature,
    },
  };
}

export interface VerifiedPayFastItn {
  valid: boolean;
  reason?: string;
  paymentReference: string;
  payfastPaymentId: string;
  paymentStatus: string;
  amountGrossCents: number;
  bookingId: string;
  paymentMode: string;
}

/**
 * Strict server-side PayFast ITN verification:
 * 1. Signature verification using ordered form fields + passphrase
 * 2. Merchant ID match
 * 3. Amount match (within 1 cent tolerance)
 * 4. Optional server-to-server confirmation against PayFast /eng/query/validate
 */
export async function verifyPayFastItn(params: {
  rawFormEntries: Array<[string, string]>;
  expectedAmountCents?: number;
  skipRemoteValidate?: boolean;
}): Promise<VerifiedPayFastItn> {
  const cfg = getPayFastConfig();
  const data: Record<string, string> = {};
  for (const [k, v] of params.rawFormEntries) {
    data[k] = v;
  }

  const receivedSignature = (data.signature ?? "").toLowerCase();
  const computedSignature = generatePayFastSignature(data, cfg.passphrase).toLowerCase();

  const amountGrossCents = Math.round(parseFloat(data.amount_gross ?? "0") * 100);
  const baseResult = {
    paymentReference: data.m_payment_id ?? "",
    payfastPaymentId: data.pf_payment_id ?? "",
    paymentStatus: (data.payment_status ?? "").toUpperCase(),
    amountGrossCents,
    bookingId: data.custom_str1 ?? "",
    paymentMode: data.custom_str3 ?? "DEPOSIT",
  };

  if (!receivedSignature || receivedSignature !== computedSignature) {
    return { valid: false, reason: "Invalid PayFast signature", ...baseResult };
  }

  if (data.merchant_id && data.merchant_id !== cfg.merchantId) {
    return { valid: false, reason: "Merchant ID mismatch", ...baseResult };
  }

  if (
    typeof params.expectedAmountCents === "number" &&
    Math.abs(amountGrossCents - params.expectedAmountCents) > 1
  ) {
    return {
      valid: false,
      reason: `Amount mismatch: expected ${params.expectedAmountCents}, got ${amountGrossCents}`,
      ...baseResult,
    };
  }

  if (!params.skipRemoteValidate) {
    const paramString = buildPayFastParameterString(data, cfg.passphrase);
    const response = await fetch(cfg.validateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: paramString,
    });
    const text = (await response.text()).trim();
    if (text !== "VALID") {
      return {
        valid: false,
        reason: `PayFast remote validation returned: ${text}`,
        ...baseResult,
      };
    }
  }

  return { valid: true, ...baseResult };
}
