import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { fetchOne } from "../db";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";
const EXPIRES_IN = "4h";
const MFA_PENDING_EXPIRES_IN = "5m";

export type AdminJwtPayload = {
  id: number;
  username: string;
};

export interface AuthenticatedRequest extends Request {
  adminUser?: AdminJwtPayload;
}

function getMfaPendingSecret(): string {
  return crypto
    .createHash("sha256")
    .update(`mfa-pending:${JWT_SECRET}`, "utf8")
    .digest("hex");
}

export function generateJwt(
  payload: object,
  options?: jwt.SignOptions
): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: EXPIRES_IN, ...options });
}

export function generateMfaPendingToken(payload: AdminJwtPayload): string {
  return jwt.sign(
    {
      id: payload.id,
      username: payload.username,
      purpose: "mfa_pending",
    },
    getMfaPendingSecret(),
    { expiresIn: MFA_PENDING_EXPIRES_IN }
  );
}

export async function verifyMfaPendingToken(
  token: string
): Promise<AdminJwtPayload | null> {
  if (!token) return null;

  const revoked = await fetchOne(
    "SELECT 1 FROM REVOKED_TOKENS WHERE TOKEN = ?",
    [token]
  );
  if (revoked) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, getMfaPendingSecret());
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      decoded.purpose !== "mfa_pending" ||
      typeof decoded.id !== "number" ||
      typeof decoded.username !== "string"
    ) {
      return null;
    }

    return {
      id: decoded.id,
      username: decoded.username,
    };
  } catch {
    return null;
  }
}

export const verifyToken = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ message: "トークンがありません" });
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "トークンがありません" });
  }

  // ブラックリストチェック
  const revoked = await fetchOne(
    "SELECT 1 FROM REVOKED_TOKENS WHERE TOKEN = ?",
    [token]
  );
  if (revoked) {
    return res.status(401).json({ message: "このトークンは失効しています" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET); // 検証
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      typeof decoded.id === "number" &&
      typeof decoded.username === "string"
    ) {
      (req as AuthenticatedRequest).adminUser = {
        id: decoded.id,
        username: decoded.username,
      };
    }
    next();
  } catch (err) {
    return res.status(403).json({ message: "無効なトークンです" });
  }
};
