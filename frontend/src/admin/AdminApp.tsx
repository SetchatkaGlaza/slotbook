import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router";
import { adminToken } from "../lib/api";
import Bookings from "./Bookings";
import BotPage from "./BotPage";
import Calendar from "./Calendar";
import Clients from "./Clients";
import Dashboard from "./Dashboard";
import Layout from "./Layout";
import Login from "./Login";
import Masters from "./Masters";
import Services from "./Services";
import Settings from "./Settings";
import Stats from "./Stats";

export default function AdminApp() {
  const [authed, setAuthed] = useState(!!adminToken.get());
  useEffect(() => {
    document.title = "Админка салона · SlotBook";
    const f = () => setAuthed(false);
    window.addEventListener("sb-logout", f);
    return () => window.removeEventListener("sb-logout", f);
  }, []);
  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  return (
    <Layout onLogout={() => { adminToken.clear(); setAuthed(false); }}>
      <Routes>
        <Route index element={<Dashboard />} />
        <Route path="calendar" element={<Calendar />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="clients" element={<Clients />} />
        <Route path="services" element={<Services />} />
        <Route path="masters" element={<Masters />} />
        <Route path="stats" element={<Stats />} />
        <Route path="bot" element={<BotPage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Layout>
  );
}
