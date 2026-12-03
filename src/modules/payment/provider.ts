import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { PaymentRecordStatus, PaymentType } from '@/db/types';

const DEFAULT_MOCK_WEBHOOK_SECRET = 'sob7-mock-webhook-secret-dev-only';

function resolveDefaultMockSecret(): string {
  return process.env.MOCK_PAYMENT_WEBHOOK_SECRET || DEFAULT_MOCK_WEBHOOK_SECRET;
}

export interface CreateChargeInput {
  bookingCode: string;
  paymentId: string;
  providerRef: string;
  type: PaymentType;
  amount: number;
  customerName: string;
  customerPhone: string;
  expiresAt: Date;
}

export interface CreateChargeResult {
  provider: 'manual_transfer' | 'mock' | 'midtrans';
  providerRef: string;
  paymentUrl: string;
  expiresAt: Date;
  rawPayload: Record<string, unknown>;
}

export interface WebhookVerifyResult {
  valid: boolean;
  provider: 'mock' | 'midtrans';
  eventId?: string;
  providerRef?: string;
  amount?: number;
  transactionStatus?: Extract<PaymentRecordStatus, 'PAID' | 'FAILED' | 'EXPIRED' | 'PENDING'>;
  rawPayload?: Record<string, unknown>;
  reason?: string;
}

export interface ProviderStatusResult {
  providerRef: string;
  status: Extract<PaymentRecordStatus, 'PAID' | 'FAILED' | 'EXPIRED' | 'PENDING'>;
  amount?: number;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: 'manual_transfer' | 'mock' | 'midtrans';
  createCharge(input: CreateChargeInput): Promise<CreateChargeResult>;
  verifyWebhookSignature(headers: Headers, rawBody: string): Promise<WebhookVerifyResult>;
  getStatus(providerRef: string): Promise<ProviderStatusResult>;
}

/**
 * Provider Transfer Bank Manual ke rekening Owner (konfirmasi admin setelah upload bukti transfer).
 */
export class ManualTransferProvider implements PaymentProvider {
  readonly name = 'manual_transfer' as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const paymentUrl = `/booking/${input.bookingCode}/bayar${
      input.type === 'PELUNASAN' ? '?type=PELUNASAN' : ''
    }`;
    return {
      provider: 'manual_transfer',
      providerRef: input.providerRef,
      paymentUrl,
      expiresAt: input.expiresAt,
      rawPayload: {
        mode: 'manual-bank-transfer',
        channel: 'BANK_TRANSFER',
        bookingCode: input.bookingCode,
        type: input.type,
        amount: input.amount,
      },
    };
  }

  async verifyWebhookSignature(): Promise<WebhookVerifyResult> {
    return {
      valid: false,
      provider: 'mock',
      reason: 'Pembayaran transfer manual diverifikasi langsung oleh admin.',
    };
  }

  async getStatus(providerRef: string): Promise<ProviderStatusResult> {
    return {
      providerRef,
      status: 'PENDING',
      rawPayload: { providerRef, status: 'PENDING', source: 'manual_transfer' },
    };
  }
}

function safeCompareHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function signMockWebhookPayload(
  rawBody: string,
  secret: string = resolveDefaultMockSecret(),
): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

/**
 * Provider simulasi pembayaran lokal. HANYA aktif pada mode development/test.
 */
export class MockProvider implements PaymentProvider {
  readonly name = 'mock' as const;

  constructor(
    private readonly secret: string = resolveDefaultMockSecret(),
    private readonly statusLookup?: (providerRef: string) => Promise<ProviderStatusResult | null>,
  ) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('MockProvider tidak boleh dijalankan pada lingkungan production.');
    }
  }

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const paymentUrl = `/booking/${input.bookingCode}/bayar?simulasi=1&ref=${encodeURIComponent(
      input.providerRef,
    )}`;
    return {
      provider: 'mock',
      providerRef: input.providerRef,
      paymentUrl,
      expiresAt: input.expiresAt,
      rawPayload: {
        mode: 'qris-simulator',
        channel: 'QRIS',
        bookingCode: input.bookingCode,
        type: input.type,
        amount: input.amount,
      },
    };
  }

  async verifyWebhookSignature(headers: Headers, rawBody: string): Promise<WebhookVerifyResult> {
    const signature = headers.get('x-mock-signature')?.trim() ?? '';
    if (!signature) {
      return { valid: false, provider: 'mock', reason: 'Header x-mock-signature wajib diisi.' };
    }

    const expected = signMockWebhookPayload(rawBody, this.secret);
    if (!safeCompareHex(signature, expected)) {
      return { valid: false, provider: 'mock', reason: 'Signature webhook tidak valid.' };
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return { valid: false, provider: 'mock', reason: 'Payload JSON tidak valid.' };
    }

    const eventId = String(payload.event_id ?? '');
    const providerRef = String(payload.order_id ?? payload.provider_ref ?? '');
    const amount = Number(payload.gross_amount ?? payload.amount ?? NaN);
    const rawStatus = String(payload.transaction_status ?? 'PAID').toUpperCase();

    if (!eventId || !providerRef || !Number.isFinite(amount)) {
      return { valid: false, provider: 'mock', reason: 'Field wajib webhook tidak lengkap.' };
    }

    const mappedStatus: WebhookVerifyResult['transactionStatus'] =
      rawStatus === 'PAID' || rawStatus === 'SETTLEMENT'
        ? 'PAID'
        : rawStatus === 'EXPIRED' || rawStatus === 'EXPIRE'
          ? 'EXPIRED'
          : rawStatus === 'FAILED' || rawStatus === 'DENY' || rawStatus === 'CANCEL'
            ? 'FAILED'
            : 'PENDING';

    return {
      valid: true,
      provider: 'mock',
      eventId,
      providerRef,
      amount: Math.trunc(amount),
      transactionStatus: mappedStatus,
      rawPayload: payload,
    };
  }

  async getStatus(providerRef: string): Promise<ProviderStatusResult> {
    if (this.statusLookup) {
      const found = await this.statusLookup(providerRef);
      if (found) return found;
    }
    return {
      providerRef,
      status: 'PENDING',
      rawPayload: { providerRef, status: 'PENDING', source: 'mock' },
    };
  }
}

/**
 * Midtrans Sandbox Provider. HANYA menggunakan endpoint dan kunci Sandbox (SB-Mid-...).
 */
export class MidtransProvider implements PaymentProvider {
  readonly name = 'midtrans' as const;
  private readonly snapBaseUrl = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
  private readonly apiBaseUrl = 'https://api.sandbox.midtrans.com/v2';

  constructor(
    private readonly serverKey: string,
    private readonly clientKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!serverKey.startsWith('SB-Mid-') || !clientKey.startsWith('SB-Mid-')) {
      throw new Error(
        'MidtransProvider hanya mengizinkan kunci mode SANDBOX (awalan SB-Mid-). Kunci produksi dilarang.',
      );
    }
  }

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.serverKey}:`).toString('base64')}`;
  }

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const body = {
      transaction_details: {
        order_id: input.providerRef,
        gross_amount: input.amount,
      },
      customer_details: {
        first_name: input.customerName,
        phone: input.customerPhone,
      },
      expiry: {
        unit: 'minutes',
        duration: Math.max(1, Math.ceil((input.expiresAt.getTime() - Date.now()) / 60_000)),
      },
    };

    const res = await this.fetchImpl(this.snapBaseUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: this.authHeader(),
      },
      body: JSON.stringify(body),
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(`Midtrans Sandbox error (${res.status}): ${JSON.stringify(data)}`);
    }

    return {
      provider: 'midtrans',
      providerRef: input.providerRef,
      paymentUrl: String(data.redirect_url ?? `/booking/${input.bookingCode}/bayar`),
      expiresAt: input.expiresAt,
      rawPayload: data,
    };
  }

  async verifyWebhookSignature(_headers: Headers, rawBody: string): Promise<WebhookVerifyResult> {
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return { valid: false, provider: 'midtrans', reason: 'Payload JSON tidak valid.' };
    }

    const orderId = String(payload.order_id ?? '');
    const statusCode = String(payload.status_code ?? '');
    const grossAmount = String(payload.gross_amount ?? '');
    const signatureKey = String(payload.signature_key ?? '');
    const transactionStatusRaw = String(payload.transaction_status ?? '').toLowerCase();
    const eventId = String(
      payload.transaction_id ?? `${orderId}:${statusCode}:${transactionStatusRaw}`,
    );

    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return {
        valid: false,
        provider: 'midtrans',
        reason: 'Field wajib webhook Midtrans tidak lengkap.',
      };
    }

    const expected = createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}${this.serverKey}`)
      .digest('hex');

    if (!safeCompareHex(signatureKey, expected)) {
      return { valid: false, provider: 'midtrans', reason: 'Signature Midtrans tidak valid.' };
    }

    const parsedAmount = Number(grossAmount);
    const fraudStatus = String(payload.fraud_status ?? 'accept').toLowerCase();

    let mappedStatus: WebhookVerifyResult['transactionStatus'] = 'PENDING';
    if (
      transactionStatusRaw === 'settlement' ||
      (transactionStatusRaw === 'capture' && fraudStatus === 'accept')
    ) {
      mappedStatus = 'PAID';
    } else if (transactionStatusRaw === 'expire') {
      mappedStatus = 'EXPIRED';
    } else if (
      transactionStatusRaw === 'deny' ||
      transactionStatusRaw === 'cancel' ||
      transactionStatusRaw === 'failure'
    ) {
      mappedStatus = 'FAILED';
    }

    return {
      valid: true,
      provider: 'midtrans',
      eventId,
      providerRef: orderId,
      amount: Math.trunc(parsedAmount),
      transactionStatus: mappedStatus,
      rawPayload: payload,
    };
  }

  async getStatus(providerRef: string): Promise<ProviderStatusResult> {
    const res = await this.fetchImpl(
      `${this.apiBaseUrl}/${encodeURIComponent(providerRef)}/status`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: this.authHeader(),
        },
      },
    );
    const data = (await res.json()) as Record<string, unknown>;
    const txStatus = String(data.transaction_status ?? '').toLowerCase();
    const mapped: ProviderStatusResult['status'] =
      txStatus === 'settlement' || txStatus === 'capture'
        ? 'PAID'
        : txStatus === 'expire'
          ? 'EXPIRED'
          : txStatus === 'deny' || txStatus === 'cancel' || txStatus === 'failure'
            ? 'FAILED'
            : 'PENDING';

    return {
      providerRef,
      status: mapped,
      amount: data.gross_amount ? Math.trunc(Number(data.gross_amount)) : undefined,
      rawPayload: data,
    };
  }
}

export function resolvePaymentProvider(overrideEnv?: {
  NODE_ENV?: string;
  MIDTRANS_SERVER_KEY?: string;
  MIDTRANS_CLIENT_KEY?: string;
  MOCK_PAYMENT_WEBHOOK_SECRET?: string;
}): PaymentProvider {
  const serverKey = overrideEnv?.MIDTRANS_SERVER_KEY ?? process.env.MIDTRANS_SERVER_KEY;
  const clientKey = overrideEnv?.MIDTRANS_CLIENT_KEY ?? process.env.MIDTRANS_CLIENT_KEY;
  const nodeEnv = overrideEnv?.NODE_ENV ?? process.env.NODE_ENV ?? 'development';

  if (serverKey && clientKey) {
    return new MidtransProvider(serverKey, clientKey);
  }

  if (nodeEnv === 'production') {
    throw new Error(
      'MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY sandbox wajib dikonfigurasi pada production.',
    );
  }

  return new MockProvider(overrideEnv?.MOCK_PAYMENT_WEBHOOK_SECRET);
}
