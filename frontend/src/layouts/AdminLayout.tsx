import Sidebar from "@/components/admin/AdminSidebar";
import "@/styles/admin/AdminSidebar.css";
import { Outlet } from "react-router-dom";

export default function AdminLayout() {
  return (
    <div className="admin-layout">
      <Sidebar />
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
