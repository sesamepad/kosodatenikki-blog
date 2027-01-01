import { useIsMobile } from "@/hooks/useIsMobile";
import { markInternalNavigation } from "@/utils/referrer";
import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

const DesktopLayout = lazy(() => import("@/layouts/DesktopLayout"));
const MobileLayout = lazy(() => import("@/layouts/MobileLayout"));
const AboutPage = lazy(() => import("@/pages/common/AboutPage"));
const ContactPage = lazy(() => import("@/pages/common/ContactPage"));
const NotFoundPage = lazy(() => import("@/pages/common/NotFoundPage"));
const PostDetailPage = lazy(() => import("@/pages/common/PostDetailPage"));
const PreviewPostPage = lazy(() => import("@/pages/common/PreviewPostPage"));
const PrivacyPage = lazy(() => import("@/pages/common/PrivacyPage"));
const DesktopCategoryPostsPage = lazy(
  () => import("@/pages/desktop/DesktopCategoryPostsPage")
);
const DesktopHomePage = lazy(() => import("@/pages/desktop/DesktopHomePage"));
const DesktopSearchPostsPage = lazy(
  () => import("@/pages/desktop/DesktopSearchPostsPage")
);
const DesktopTagPostsPage = lazy(
  () => import("@/pages/desktop/DesktopTagPostsPage")
);
const MobileCategoryPostsPage = lazy(
  () => import("@/pages/mobile/MobileCategoryPostsPage")
);
const MobileHomePage = lazy(() => import("@/pages/mobile/MobileHomePage"));
const MobileSearchPostsPage = lazy(
  () => import("@/pages/mobile/MobileSearchPostsPage")
);
const MobileTagPostsPage = lazy(
  () => import("@/pages/mobile/MobileTagPostsPage")
);

export default function PublicRoutes() {
  const isMobile = useIsMobile();
  const location = useLocation();

  useEffect(() => {
    markInternalNavigation(location.pathname);
  }, [location.pathname]);

  const Layout = isMobile ? MobileLayout : DesktopLayout;

  return (
    <Suspense fallback={<div>読み込み中...</div>}>
      <Layout>
        <Suspense fallback={<div>読み込み中...</div>}>
          <Routes>
            <Route
              path="/"
              element={isMobile ? <MobileHomePage /> : <DesktopHomePage />}
            />
            <Route path="/post/:id" element={<PostDetailPage />} />
            <Route
              path="/post/:category_name/:id"
              element={<PostDetailPage />}
            />
            <Route path="/preview/:token" element={<PreviewPostPage />} />
            <Route
              path="/tags/:tagName"
              element={
                isMobile ? <MobileTagPostsPage /> : <DesktopTagPostsPage />
              }
            />
            <Route
              path="/category/:categoryName"
              element={
                isMobile ? (
                  <MobileCategoryPostsPage />
                ) : (
                  <DesktopCategoryPostsPage />
                )
              }
            />
            <Route
              path="/search"
              element={
                isMobile ? (
                  <MobileSearchPostsPage />
                ) : (
                  <DesktopSearchPostsPage />
                )
              }
            />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </Layout>
    </Suspense>
  );
}
