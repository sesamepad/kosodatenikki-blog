import { AuthProvider } from "@/auth/AuthProvider";
import CookieConsent from "@/components/common/CookieConsent";
import PublicRoutes from "@/routes/PublicRoutes";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

const AdminRoutes = lazy(() => import("@/routes/AdminRoutes"));

export default function AppRouter() {
  return (
    <AuthProvider>
      {/* CMP + AdSense 同意管理 */}
      <CookieConsent />

      <Routes>
        {/* 管理画面ルート（一般閲覧者バンドルから分離） */}
        <Route
          path="/admin/*"
          element={
            <Suspense fallback={<div>読み込み中...</div>}>
              <AdminRoutes />
            </Suspense>
          }
        />
        {/* 一般ユーザー向けルート */}
        <Route path="/*" element={<PublicRoutes />} />
      </Routes>
    </AuthProvider>
  );
}
