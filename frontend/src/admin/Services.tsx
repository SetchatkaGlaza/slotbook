import { EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { duration, rub } from "../lib/format";
import { CAT_TINT, ICONS } from "../miniapp/ui";
import { Btn, inputBase, Card, Field, inputCls, MAvatar, Modal, PageHead, Skeleton, Toggle, useToast } from "./ui";

type Link = { master_id: number; price: number | null; duration: number | null };
type Svc = { id: number; category_id: number; name: string; description: string; duration: number; price: number; price_from: boolean; active: boolean; sort: number; masters: Link[] };
type Cat = { id: number; name: string; icon: string; sort: number; services: Svc[] };
type M = { id: number; name: string; photo: string; color: string; active: boolean };

export default function Services() {
  const [cats, setCats] = useState<Cat[] | null>(null);
  const [masters, setMasters] = useState<M[]>([]);
  const [edit, setEdit] = useState<Partial<Svc> | null>(null);
  const [catEdit, setCatEdit] = useState<Partial<Cat> | null>(null);
  const toast = useToast();
  const load = useCallback(() => api<{ categories: Cat[] }>("/api/admin/catalog").then((r) => setCats(r.categories)), []);
  useEffect(() => { load(); api<{ masters: M[] }>("/api/admin/masters").then((r) => setMasters(r.masters.filter((m) => m.active))); }, [load]);

  async function delCat(c: Cat) {
    if (!confirm(`Удалить категорию «${c.name}»?`)) return;
    try { await api(`/api/admin/categories/${c.id}`, { method: "DELETE" }); toast("Категория удалена"); load(); } catch (e) { toast((e as Error).message, "error"); }
  }

  return (
    <div>
      <PageHead title="Услуги и цены" sub="Цена и длительность у мастера могут отличаться от базовых">
        <Btn onClick={() => setCatEdit({ name: "", icon: "sparkles", sort: (cats?.length ?? 0) })}><Plus size={16} /> Категория</Btn>
        <Btn kind="primary" onClick={() => setEdit({ category_id: cats?.[0]?.id, name: "", description: "", duration: 60, price: 1000, price_from: false, active: true, masters: [] })}><Plus size={16} /> Услуга</Btn>
      </PageHead>
      {!cats ? <Skeleton h={500} /> : (
        <div className="space-y-4">
          {cats.map((c) => {
            const I = ICONS[c.icon] ?? ICONS.sparkles;
            return (
              <Card key={c.id} pad={false} className="overflow-hidden">
                <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${CAT_TINT[c.icon] ?? "#6d5efc"}22`, color: CAT_TINT[c.icon] }}><I size={18} /></span>
                  <h2 className="flex-1 text-[16px] font-extrabold">{c.name} <span className="ml-1 text-[13px] font-semibold text-muted">{c.services.length}</span></h2>
                  <button onClick={() => setCatEdit(c)} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-100"><Pencil size={15} /></button>
                  <button onClick={() => delCat(c)} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                </div>
                <div className="divide-y divide-line">
                  {c.services.map((s) => (
                    <button key={s.id} onClick={() => setEdit(s)} className={`flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-canvas/60 ${s.active ? "" : "opacity-50"}`}>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.name} {!s.active && <span className="ml-1 inline-flex items-center gap-1 text-[12px] text-muted"><EyeOff size={12} />скрыта</span>}</p>
                        <p className="truncate text-[12.5px] text-muted">{s.description}</p>
                      </div>
                      <div className="flex -space-x-2">
                        {s.masters.map((l) => { const m = masters.find((x) => x.id === l.master_id); return m ? <span key={m.id} className="rounded-full ring-2 ring-white"><MAvatar name={m.name} photo={m.photo} color={m.color} size={28} /></span> : null; })}
                      </div>
                      <span className="w-24 text-right text-[13px] text-muted">{duration(s.duration)}</span>
                      <span className="w-24 text-right font-bold tnum">{s.price_from ? "от " : ""}{rub(s.price)}</span>
                    </button>
                  ))}
                  {!c.services.length && <p className="px-5 py-4 text-[13.5px] text-muted">В категории пока нет услуг</p>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {edit && cats && <ServiceModal svc={edit} cats={cats} masters={masters} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {catEdit && <CategoryModal cat={catEdit} onClose={() => setCatEdit(null)} onSaved={() => { setCatEdit(null); load(); }} />}
    </div>
  );
}

function ServiceModal({ svc, cats, masters, onClose, onSaved }: { svc: Partial<Svc>; cats: Cat[]; masters: M[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Svc>>(svc);
  const [links, setLinks] = useState<Link[]>(svc.masters ?? []);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k: keyof Svc, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  function toggleMaster(id: number) {
    setLinks((l) => (l.some((x) => x.master_id === id) ? l.filter((x) => x.master_id !== id) : [...l, { master_id: id, price: null, duration: null }]));
  }
  function setLink(id: number, k: "price" | "duration", v: string) {
    setLinks((l) => l.map((x) => (x.master_id === id ? { ...x, [k]: v === "" ? null : Number(v) } : x)));
  }
  async function save() {
    if (!f.name?.trim()) return toast("Укажите название", "error");
    setBusy(true);
    try {
      const body = { ...f, masters: links };
      if (f.id) await api(`/api/admin/services/${f.id}`, { method: "PUT", json: body });
      else await api("/api/admin/services", { json: body });
      toast("Услуга сохранена");
      onSaved();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function del() {
    if (!f.id || !confirm("Удалить услугу? Если по ней были записи, она будет скрыта.")) return;
    const r = await api<{ hidden?: boolean }>(`/api/admin/services/${f.id}`, { method: "DELETE" });
    toast(r.hidden ? "По услуге есть записи - она скрыта из Mini App" : "Услуга удалена");
    onSaved();
  }

  return (
    <Modal title={f.id ? "Услуга" : "Новая услуга"} onClose={onClose} width={620}
      footer={<>{f.id && <Btn kind="danger" onClick={del} className="mr-auto"><Trash2 size={15} /> Удалить</Btn>}<Btn onClick={onClose}>Отмена</Btn><Btn kind="primary" busy={busy} onClick={save}>Сохранить</Btn></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Название" className="sm:col-span-2"><input className={inputCls} value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Описание для клиента" className="sm:col-span-2"><textarea className={`${inputBase} w-full h-16 py-2`} value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label="Категория">
          <select className={inputCls} value={f.category_id} onChange={(e) => set("category_id", Number(e.target.value))}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Длительность, мин"><input type="number" min={5} step={5} className={inputCls} value={f.duration ?? 60} onChange={(e) => set("duration", Number(e.target.value))} /></Field>
          <Field label="Цена, ₽"><input type="number" min={0} step={50} className={inputCls} value={f.price ?? 0} onChange={(e) => set("price", Number(e.target.value))} /></Field>
        </div>
        <Toggle checked={!!f.price_from} onChange={(v) => set("price_from", v)} label="Цена «от»" hint="Итог зависит от длины волос, дизайна и т.п." />
        <Toggle checked={f.active !== false} onChange={(v) => set("active", v)} label="Показывать в Mini App" />
      </div>
      <h3 className="mb-2 mt-5 text-[14px] font-bold">Кто выполняет</h3>
      <div className="space-y-2">
        {masters.map((m) => {
          const l = links.find((x) => x.master_id === m.id);
          return (
            <div key={m.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border px-3 py-2 ${l ? "border-brand/40 bg-brand-soft/40" : "border-line"}`}>
              <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                <input type="checkbox" checked={!!l} onChange={() => toggleMaster(m.id)} className="h-4 w-4 accent-[var(--color-brand)]" />
                <MAvatar name={m.name} photo={m.photo} color={m.color} size={30} />
                <span className="text-[14px] font-semibold">{m.name}</span>
              </label>
              {l && (
                <div className="flex items-center gap-2 text-[12.5px] text-muted">
                  <input type="number" placeholder={String(f.price ?? "")} value={l.price ?? ""} onChange={(e) => setLink(m.id, "price", e.target.value)} className={`${inputBase} h-8 w-24`} title="Своя цена" />₽
                  <input type="number" placeholder={String(f.duration ?? "")} value={l.duration ?? ""} onChange={(e) => setLink(m.id, "duration", e.target.value)} className={`${inputBase} h-8 w-20`} title="Своя длительность" />мин
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[12px] text-muted">Пустые поля - базовая цена и длительность. Свои значения удобны для топ-мастеров.</p>
    </Modal>
  );
}

function CategoryModal({ cat, onClose, onSaved }: { cat: Partial<Cat>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(cat.name ?? "");
  const [icon, setIcon] = useState(cat.icon ?? "sparkles");
  const toast = useToast();
  async function save() {
    try {
      const body = { name, icon, sort: cat.sort ?? 0 };
      if (cat.id) await api(`/api/admin/categories/${cat.id}`, { method: "PATCH", json: body });
      else await api("/api/admin/categories", { json: body });
      onSaved();
    } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Modal title={cat.id ? "Категория" : "Новая категория"} onClose={onClose} width={420} footer={<><Btn onClick={onClose}>Отмена</Btn><Btn kind="primary" onClick={save}>Сохранить</Btn></>}>
      <Field label="Название"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <p className="mb-1.5 mt-4 text-[13px] font-semibold">Иконка</p>
      <div className="flex gap-2">
        {Object.entries(ICONS).map(([k, I]) => (
          <button key={k} onClick={() => setIcon(k)} className={`grid h-11 w-11 place-items-center rounded-xl border-2 ${icon === k ? "border-brand" : "border-transparent bg-canvas"}`} style={{ color: CAT_TINT[k] }}><I size={20} /></button>
        ))}
      </div>
    </Modal>
  );
}
