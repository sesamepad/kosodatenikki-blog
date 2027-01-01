import { ProtectedRoute } from "@/auth/ProtectedRoute";
import AdminLayout from "@/layouts/AdminLayout";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

const AdminLogin = lazy(() => import("@/pages/admin/AdminLogin"));
const Analytics = lazy(() => import("@/pages/admin/Analytics"));
const CreatePost = lazy(() => import("@/pages/admin/CreatePost"));
const Dashboard = lazy(() => import("@/pages/admin/Dashboard"));
const EditPost = lazy(() => import("@/pages/admin/EditPost"));
const LinkCheck = lazy(() => import("@/pages/admin/LinkCheck"));
const ManageCategories = lazy(() => import("@/pages/admin/ManageCategories"));
const ManageDrafts = lazy(() => import("@/pages/admin/ManageDrafts"));
const ManagePosts = lazy(() => import("@/pages/admin/ManagePosts"));
const ManageTags = lazy(() => import("@/pages/admin/ManageTags"));
const ManageTotp = lazy(() => import("@/pages/admin/ManageTotp"));

export default function AdminRoutes() {
  return (
    <Suspense fallback={<div>読み込み中...</div>}>
      <Routes>
        <Route path="/login" element={<AdminLogin />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="link-check" element={<LinkCheck />} />
          <Route path="create-post" element={<CreatePost />} />
          <Route path="edit-drafts" element={<ManageDrafts />} />
          <Route path="edit-post/:id" element={<EditPost />} />
          <Route path="manage-posts" element={<ManagePosts />} />
          <Route path="manage-categories" element={<ManageCategories />} />
          <Route path="manage-tags" element={<ManageTags />} />
          <Route path="security" element={<ManageTotp />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
