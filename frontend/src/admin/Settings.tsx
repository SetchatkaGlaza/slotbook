import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Btn, Card, Field, inputCls, inputBase, PageHead, Skeleton, Toggle, useToast } from "./ui";

type S = Record<string, string | number | boolean>;

export default function Settings() {
  const [s, setS] = useState<S | null>(null);
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { api<{ settings: S; demo_mode: boolean }>("/api/admin/settings").then((r) => { setS(r.settings); setDemo(r.demo_mode); }); }, []);
  if (!s) return <Skeleton h={500} />;
  const set = (k: string, v: string | number | boolean) => setS({ ...s, [k]: v });
  const num = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value));

  async function save() {
    setBusy(true);
    try {
      const { tg_bot_token: _t, tg_admin_chat_ids: _c, mini_app_url: _m, ...rest } = s!;
      void _t; void _c; void _m;
      await api("/api/admin/settings", { method: "PATCH", json: rest });
      toast("Настройки сохранены");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (!confirm("Пересоздать демо-салон? Все записи, клиенты и изменения будут заменены демо-данными.")) return;
    await api("/api/admin/demo/reset", { method: "POST" });
    toast("Демо-данные пересозданы");
    setTimeout(() => location.reload(), 600);
  }

  return (
    <div>
      <PageHead title="Настройки" sub="Данные салона и правила онлайн-записи">
        <Btn kind="primary" busy={busy} onClick={save}>Сохранить</Btn>
      </PageHead>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-[16px] font-extrabold">Салон</h2>
          <div className="grid gap-4">
            <Field label="Название"><input className={inputCls} value={String(s.salon_name)} onChange={(e) => set("salon_name", e.target.value)} /></Field>
            <Field label="Адрес" hint="Показывается в Mini App и в сообщениях бота, по нему строится маршрут"><input className={inputCls} value={String(s.salon_address)} onChange={(e) => set("salon_address", e.target.value)} /></Field>
            <Field label="Телефон"><input className={inputCls} value={String(s.salon_phone)} onChange={(e) => set("salon_phone", e.target.value)} /></Field>
            <Field label="О салоне"><textarea className={`${inputBase} w-full h-20 py-2`} value={String(s.salon_about)} onChange={(e) => set("salon_about", e.target.value)} /></Field>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-[16px] font-extrabold">Правила записи</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Шаг сетки времени, мин" hint="10:00, 10:15, 10:30…"><input type="number" min={5} step={5} className={inputCls} value={Number(s.slot_step)} onChange={num("slot_step")} /></Field>
            <Field label="Запись не раньше чем через, мин" hint="Чтобы мастер успел подготовиться"><input type="number" min={0} step={15} className={inputCls} value={Number(s.min_lead_min)} onChange={num("min_lead_min")} /></Field>
            <Field label="Запись открыта на, дней вперёд"><input type="number" min={1} max={120} className={inputCls} value={Number(s.horizon_days)} onChange={num("horizon_days")} /></Field>
            <Field label="Пауза между клиентами, мин" hint="Уборка и дезинфекция"><input type="number" min={0} step={5} className={inputCls} value={Number(s.buffer_min)} onChange={num("buffer_min")} /></Field>
            <Field label="Отмена и перенос клиентом не позже чем за, ч" className="col-span-2" hint="Позже - только по телефону салона"><input type="number" min={0} className={inputCls} value={Number(s.cancel_deadline_h)} onChange={num("cancel_deadline_h")} /></Field>
          </div>
          <div className="mt-5 space-y-4">
            <Toggle checked={!!s.auto_confirm} onChange={(v) => set("auto_confirm", v)} label="Подтверждать записи автоматически" hint="Если выключить, запись ждёт кнопки «Подтвердить» у администратора в Telegram или в админке" />
            <Toggle checked={!!s.require_phone} onChange={(v) => set("require_phone", v)} label="Телефон обязателен" />
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-[16px] font-extrabold">Сообщения клиентам</h2>
          <div className="space-y-4">
            <Toggle checked={!!s.remind_24} onChange={(v) => set("remind_24", v)} label="Напоминание за сутки" hint="С кнопками «Приду», «Перенести», «Отменить»" />
            <Toggle checked={!!s.remind_2} onChange={(v) => set("remind_2", v)} label="Напоминание за 2 часа" />
            <Toggle checked={!!s.ask_review} onChange={(v) => set("ask_review", v)} label="Просить оценку после визита" hint="Через 2 часа после окончания. Низкие оценки приходят администратору" />
          </div>
        </Card>
        {demo && (
          <Card>
            <h2 className="text-[16px] font-extrabold">Демо-режим</h2>
            <p className="mt-1 text-[13.5px] text-muted">
              Включён вход тестовым клиентом из браузера и эмулятор Telegram. Для рабочего салона выключите <code className="rounded bg-canvas px-1">DEMO_MODE</code> в .env.
            </p>
            <Btn kind="danger" className="mt-4" onClick={reset}><RotateCcw size={15} /> Пересоздать демо-данные</Btn>
          </Card>
        )}
      </div>
    </div>
  );
}
