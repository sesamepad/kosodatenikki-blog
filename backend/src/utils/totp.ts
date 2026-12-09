import * as OTPAuth from "otpauth";
import QRCode from "qrcode";

const TOTP_ISSUER = process.env.TOTP_ISSUER || "kosodatenikki.jp";
const TOTP_ALGORITHM = "SHA1";
const TOTP_DIGITS = 6;
const TOTP_PERIOD = 30;
const TOTP_WINDOW = 1;

export type TotpSetupPayload = {
  secretBase32: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
};

export type TotpVerifyResult =
  | { valid: true; matchedStep: number }
  | { valid: false };

function buildTotp(secretBase32: string, label: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export function normalizeTotpCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const normalized = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  return normalized;
}

export async function createTotpSetupPayload(
  username: string,
  deviceName: string
): Promise<TotpSetupPayload> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const secretBase32 = secret.base32;
  const label = `${username} (${deviceName})`;
  const totp = buildTotp(secretBase32, label);
  const otpauthUri = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
  });

  return {
    secretBase32,
    otpauthUri,
    qrCodeDataUrl,
  };
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: unknown,
  nowMs: number = Date.now()
): TotpVerifyResult {
  const code = normalizeTotpCode(rawCode);
  if (!code) {
    return { valid: false };
  }

  const totp = buildTotp(secretBase32, "admin");
  const delta = totp.validate({
    token: code,
    window: TOTP_WINDOW,
    timestamp: nowMs,
  });

  if (delta === null) {
    return { valid: false };
  }

  const currentStep = Math.floor(nowMs / 1000 / TOTP_PERIOD);
  return {
    valid: true,
    matchedStep: currentStep + delta,
  };
}
