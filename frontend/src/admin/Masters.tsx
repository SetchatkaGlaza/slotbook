import { Camera, Palmtree, Plus, Star, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { plural, WD_MON } from "../lib/format";
import type { ABooking } from "../lib/types";
import { Btn, inputBase, TimeSelect, Drawer, Field, inputCls, MAvatar, PageHead, Skeleton, Toggle, useToast } from "./ui";

type Rule = { weekday: number; start: string; end: string; break_start: string; break_end: string };
type Ov = { id: number; day: string; off: boolean; start: string; end: string; note: string };
type M = {
  id: number; name: string; title: string; bio: string; photo: string; color: string; experience: number; tg_chat_id: string;
  active: boolean; sort: number; rating: number | null; reviews: number; rules: Rule[]; services: number[]; overrides: Ov[];
};

export default function Masters() {
  const [list, setList] = useState<M[] | null>(null);
  const [open, setOpen] = useState<M | "new" | null>(null);
  const load = useCallback(() => api<{ masters: M[] }>("/api/admin/masters").then((r) => { setList(r.masters); return r.masters; }), []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHead title="Мастера и графики" sub="Недельный график, перерывы, выходные и отпуска. Mini App показывает только рабочее время">
        <Btn kind="primary" onClick={() => setOpen("new")}><Plus size={16} /> Мастер</Btn>
      </PageHead>
      {!list ? <Skeleton h={400} /> : (
        <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((m) => (
            <button key={m.id} onClick={() => setOpen(m)} className={`overflow-hidden rounded-3xl border border-line bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-pop ${m.active ? "" : "opacity-55"}`}>
              <div className="flex items-center gap-4 p-5">
                <MAvatar name={m.name} photo={m.photo} color={m.color} size={64} />
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-extrabold">{m.name}</p>
                  <p className="truncate text-[13px] text-muted">{m.title}</p>
                  <p className="mt-1 flex items-center gap-3 text-[12.5px] font-semibold">
                    {m.rating ? <span className="inline-flex items-center gap-1"><Star size={13} className="fill-amber-400 text-amber-400" />{m.rating.toFixed(2)} · {m.reviews}</span> : <span className="text-muted">нет оценок</span>}
                    <span className="text-muted">{m.services.length} {plural(m.services.length, "услуга", "услуги", "услуг")}</span>
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 border-t border-line px-5 py-3">
                {WD_MON.map((d, i) => {
                  const r = m.rules.find((x) => x.weekday === i);
                  return (
                    <div key={d} className={`rounded-lg py-1.5 text-center ${r ? "bg-brand-soft text-brand" : "bg-canvas text-muted"}`}>
                      <p className="text-[11px] font-bold">{d}</p>
                      <p className="text-[10px] font-semibold tnum">{r ? r.start.replace(":00", "") + "-" + r.end.replace(":00", "") : "вых"}</p>
                    </div>
                  );
                })}
              </div>
              {m.overrides.length > 0 && (
                <p className="flex items-center gap-1.5 border-t border-line px-5 py-2.5 text-[12.5px] font-semibold text-amber-700">
                  <Palmtree size={14} /> {m.overrides.length} {plural(m.overrides.length, "исключение", "исключения", "исключений")} в графике
                </p>
              )}
            </button>
          ))}
        </div>
      )}
      {open && (
        <MasterDrawer m={open === "new" ? null : open} onClose={() => setOpen(null)}
          onSaved={async (id) => { const l = await load(); const nm = l.find((x) => x.id === id); if (nm) setOpen(nm); }} onDeleted={() => { setOpen(null); load(); }} />
      )}
    </div>
  );
}

const DEFAULT_RULE = (wd: number): Rule => ({ weekday: wd, start: "10:00", end: "19:00", break_start: "", break_end: "" });

function MasterDrawer({ m, onClose, onSaved, onDeleted }: { m: M | null; onClose: () => void; onSaved: (id: number) => void; onDeleted: () => void }) {
  const [f, setF] = useState({ name: m?.name ?? "", title: m?.title ?? "", bio: m?.bio ?? "", color: m?.color ?? "#7c6cf2", experience: m?.experience ?? 1, tg_chat_id: m?.tg_chat_id ?? "", active: m?.active ?? true, sort: m?.sort ?? 0 });
  const [rules, setRules] = useState<(Rule | null)[]>(() => Array.from({ length: 7 }, (_, i) => m?.rules.find((r) => r.weekday === i) ?? null));
  const [ov, setOv] = useState({ day: "", day_to: "", off: true, start: "10:00", end: "16:00", note: "Отпуск" });
  const [conflicts, setConflicts] = useState<ABooking[]>([]);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();

  async function save() {
    if (!f.name.trim()) return toast("Укажите имя", "error");
    setBusy(true);
    try {
      let id = m?.id;
      if (id) await api(`/api/admin/masters/${id}`, { method: "PATCH", json: f });
      else id = (await api<{ id: number }>("/api/admin/masters", { json: f })).id;
      await api(`/api/admin/masters/${id}/rules`, { method: "PUT", json: rules.filter(Boolean) });
      toast("Сохранено");
      onSaved(id!);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function upload(fl: File) {
    if (!m) return;
    const fd = new FormData();
    fd.append("file", fl);
    try {
      await api(`/api/admin/masters/${m.id}/photo`, { method: "POST", body: fd });
      toast("Фото обновлено");
      onSaved(m.id);
    } catch (e) { toast((e as Error).message, "error"); }
  }

  async function addOv() {
    if (!m || !ov.day) return toast("Выберите дату", "error");
    try {
      const r = await api<{ conflicts: ABooking[] }>(`/api/admin/masters/${m.id}/overrides`, { json: ov });
      setConflicts(r.conflicts);
      toast(r.conflicts.length ? `Добавлено. На эти дни есть ${r.conflicts.length} записей - их нужно перенести` : "Исключение добавлено");
      onSaved(m.id);
    } catch (e) { toast((e as Error).message, "error"); }
  }

  async function delOv(id: number) {
    await api(`/api/admin/overrides/${id}`, { method: "DELETE" });
    if (m) onSaved(m.id);
  }

  async function del() {
    if (!m || !confirm(`Удалить мастера ${m.name}? Если у него были визиты, он будет скрыт, а статистика сохранится.`)) return;
    try { await api(`/api/admin/masters/${m.id}`, { method: "DELETE" }); toast("Готово"); onDeleted(); } catch (e) { toast((e as Error).message, "error"); }
  }

  const setRule = (i: number, k: keyof Rule, v: string) => setRules((r) => r.map((x, j) => (j === i && x ? { ...x, [k]: v } : x)));

  return (
    <Drawer title={m?.name ?? "Новый мастер"} onClose={onClose} width={640}
      footer={<>{m && <Btn kind="danger" onClick={del} className="mr-auto"><Trash2 size={15} /></Btn>}<Btn onClick={onClose}>Закрыть</Btn><Btn kind="primary" busy={busy} onClick={save}>Сохранить</Btn></>}>
      <div className="flex items-center gap-4">
        <div className="relative">
          <MAvatar name={f.name || "?"} photo={m?.photo} color={f.color} size={76} />
          {m && (
            <button onClick={() => file.current?.click()} className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-ink text-white"><Camera size={14} /></button>
          )}
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </div>
        <div className="grid flex-1 gap-2">
          <input className={inputCls} placeholder="Имя и фамилия" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className={inputCls} placeholder="Должность: «Мастер маникюра»" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </div>
      </div>
      <Field label="О мастере (видят клиенты)" className="mt-4"><textarea className={`${inputBase} w-full h-20 py-2`} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Field label="Стаж, лет"><input type="number" min={0} className={inputCls} value={f.experience} onChange={(e) => setF({ ...f, experience: Number(e.target.value) })} /></Field>
        <Field label="Цвет в календаре"><input type="color" className={`${inputCls} p-1`} value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field>
        <Field label="Telegram chat_id" hint="команда /id в боте"><input className={inputCls} value={f.tg_chat_id} onChange={(e) => setF({ ...f, tg_chat_id: e.target.value })} placeholder="необязательно" /></Field>
      </div>
      <div className="mt-3"><Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Принимает записи" hint="Выключите, если мастер ушёл или временно не работает" /></div>

      <h3 className="mb-2 mt-6 text-[15px] font-extrabold">Недельный график</h3>
      <div className="space-y-1.5">
        {rules.map((r, i) => (
          <div key={i} className={`flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2 ${r ? "border-line" : "border-dashed border-line bg-canvas"}`}>
            <label className="flex w-16 cursor-pointer items-center gap-2 text-[14px] font-bold">
              <input type="checkbox" checked={!!r} onChange={(e) => setRules((x) => x.map((y, j) => (j === i ? (e.target.checked ? DEFAULT_RULE(i) : null) : y)))} className="h-4 w-4 accent-[var(--color-brand)]" />
              {WD_MON[i]}
            </label>
            {r ? (
              <>
                <TimeSelect value={r.start} onChange={(v) => setRule(i, "start", v)} className="h-8 w-[92px] px-2" />
                <span className="text-muted">-</span>
                <TimeSelect value={r.end} onChange={(v) => setRule(i, "end", v)} className="h-8 w-[92px] px-2" />
                <span className="ml-2 text-[12px] text-muted">перерыв</span>
                <TimeSelect value={r.break_start} onChange={(v) => setRule(i, "break_start", v)} empty="—" className="h-8 w-[92px] px-2" />
                <TimeSelect value={r.break_end} onChange={(v) => setRule(i, "break_end", v)} empty="—" className="h-8 w-[92px] px-2" />
              </>
            ) : <span className="text-[13px] text-muted">выходной</span>}
          </div>
        ))}
      </div>

      {m && (
        <>
          <h3 className="mb-2 mt-6 text-[15px] font-extrabold">Выходные, отпуск, другие часы</h3>
          <div className="rounded-2xl border border-line p-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="С"><input type="date" className={inputCls} value={ov.day} onChange={(e) => setOv({ ...ov, day: e.target.value })} /></Field>
              <Field label="По (необязательно)"><input type="date" className={inputCls} value={ov.day_to} onChange={(e) => setOv({ ...ov, day_to: e.target.value })} /></Field>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select className={`${inputBase} h-10 w-44`} value={ov.off ? "off" : "hours"} onChange={(e) => setOv({ ...ov, off: e.target.value === "off" })}>
                <option value="off">Не работает</option><option value="hours">Работает по-другому</option>
              </select>
              {!ov.off && <>
                <TimeSelect value={ov.start} onChange={(v) => setOv({ ...ov, start: v })} className="h-10 w-[88px]" />
                <TimeSelect value={ov.end} onChange={(v) => setOv({ ...ov, end: v })} className="h-10 w-[88px]" />
              </>}
              <input className={`${inputCls} min-w-0 flex-1`} placeholder="Причина" value={ov.note} onChange={(e) => setOv({ ...ov, note: e.target.value })} />
              <Btn kind="soft" onClick={addOv}><Plus size={15} /> Добавить</Btn>
            </div>
          </div>
          {conflicts.length > 0 && (
            <div className="mt-2 rounded-2xl bg-amber-50 p-3 text-[13px] text-amber-800">
              <p className="font-bold">На эти дни уже есть записи - перенесите их в календаре:</p>
              {conflicts.map((b) => <p key={b.id}>#{b.id} · {b.start.replace("T", " ")} · {b.client.name} · {b.service.name}</p>)}
            </div>
          )}
          <div className="mt-2 space-y-1">
            {m.overrides.map((o) => (
              <div key={o.id} className="flex items-center gap-3 rounded-xl bg-canvas px-3 py-2 text-[13.5px]">
                <span className="w-24 font-semibold tnum">{o.day.slice(8, 10)}.{o.day.slice(5, 7)}.{o.day.slice(0, 4)}</span>
                <span className="flex-1">{o.off ? "Не работает" : `${o.start}-${o.end}`}{o.note && <span className="text-muted"> · {o.note}</span>}</span>
                <button onClick={() => delOv(o.id)} className="text-muted hover:text-rose-600"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}
