import { useState } from "react";
import { Link } from "react-router";
import Logo from "../components/Logo";
import { adminToken, request } from "../lib/api";
import { Btn, Field, inputCls } from "./ui";

export default function Login({ onDone }: { onDone: () => void }) {
  const [login, setLogin] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await request<{ token: string }>("/api/admin/login", { json: { login, password } });
      adminToken.set(r.token);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-screen place-items-center bg-canvas px-4">
      <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <form onSubmit={submit} className="page-in relative w-full max-w-[400px] rounded-3xl border border-line bg-white p-8 shadow-pop">
        <Link to="/"><Logo /></Link>
        <h1 className="mt-6 text-[24px] font-extrabold tracking-tight">Вход в админку салона</h1>
        <p className="mt-1 text-[14px] text-muted">Календарь, записи, мастера и настройки бота</p>
        <div className="mt-6 space-y-4">
          <Field label="Логин"><input className={inputCls} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" /></Field>
          <Field label="Пароль"><input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        </div>
        {error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-700">{error}</p>}
        <Btn type="submit" kind="primary" busy={busy} className="mt-6 h-11 w-full">Войти</Btn>
        <p className="mt-4 text-center text-[12.5px] text-muted">Демо-доступ уже подставлен: admin / admin123</p>
      </form>
    </div>
  );
}
