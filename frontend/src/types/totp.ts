export type TotpDevice = {
  id: number;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type TotpSetupResponse = {
  deviceId: number;
  deviceName: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
  manualSecret: string;
};

export type AdminLoginResponse = {
  mfaRequired?: boolean;
  mfaToken?: string;
  token?: string;
};
