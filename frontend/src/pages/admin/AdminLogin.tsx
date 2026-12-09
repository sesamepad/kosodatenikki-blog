import "@/styles/admin/AdminLogin.css";
import type { AdminLoginResponse } from "@/types/totp";
import axios from "axios";
import type { FormEvent } from "react";
import { useState } from "react";
import { useAuth } from "../../auth/useAuth";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export default function AdminLogin() {
  const { login } = useAuth();
  const [step, setStep] = useState<"credentials" | "totp">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError("");
    setSubmitting(true);
    try {
      const res = await axios.post<AdminLoginResponse>(
        `${API_BASE_URL}/api/admin/login`,
        {
          username,
          password,
        }
      );

      if (res.data.mfaRequired && res.data.mfaToken) {
        setMfaToken(res.data.mfaToken);
        setTotpCode("");
        setStep("totp");
        return;
      }

      if (res.data.token) {
        login(res.data.token);
        return;
      }

      setError("ログインレスポンスが不正です");
    } catch (err) {
      console.error(err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setError(String(err.response.data.message));
      } else {
        setError("ユーザー名またはパスワードが正しくありません");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleTotpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!/^\d{6}$/.test(totpCode)) {
      setError("6桁の数字で認証コードを入力してください");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const res = await axios.post<{ token: string }>(
        `${API_BASE_URL}/api/admin/login/verify-totp`,
        {
          mfaToken,
          code: totpCode,
        }
      );
      login(res.data.token);
    } catch (err) {
      console.error(err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setError(String(err.response.data.message));
      } else {
        setError("認証コードの検証に失敗しました");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToCredentials = () => {
    setStep("credentials");
    setMfaToken("");
    setTotpCode("");
    setError("");
  };

  return (
    <div className="login-container">
      <div className="login-box">
        {step === "credentials" ? (
          <form onSubmit={handleCredentialsSubmit}>
            <h1 className="login-title">管理者ログイン</h1>

            {error && <div className="login-error">{error}</div>}

            <input
              type="text"
              className="login-input"
              placeholder="ユーザー名"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
            />

            <input
              type="password"
              className="login-input"
              placeholder="パスワード"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />

            <button
              type="submit"
              className="login-button"
              disabled={submitting}
            >
              {submitting ? "ログイン中..." : "ログイン"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleTotpSubmit}>
            <h1 className="login-title">二要素認証</h1>
            <p className="login-description">
              認証アプリに表示されている6桁の認証コードを入力してください。
            </p>

            {error && <div className="login-error">{error}</div>}

            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              className="login-input totp-code-input"
              placeholder="000000"
              value={totpCode}
              onChange={(e) =>
                setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              disabled={submitting}
            />

            <button
              type="submit"
              className="login-button"
              disabled={submitting || totpCode.length !== 6}
            >
              {submitting ? "認証中..." : "認証してログイン"}
            </button>

            <button
              type="button"
              className="login-secondary-button"
              onClick={handleBackToCredentials}
              disabled={submitting}
            >
              ログイン画面に戻る
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
