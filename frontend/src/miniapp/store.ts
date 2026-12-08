import { createContext, useContext } from "react";
import type { Boot, MasterT, ServiceT } from "../lib/types";

export type RouteName = "home" | "services" | "masters" | "my" | "master" | "pickMaster" | "pickTime" | "confirm" | "success" | "booking";
export type Route = { name: RouteName; p?: Record<string, unknown> };

/** Черновик записи, который собирается по шагам. masterId: null - «любой мастер». */
export type Draft = {
  serviceId?: number;
  masterId?: number | null;
  fixedMaster?: number;     // пришли из профиля мастера
  date?: string;
  time?: string;
  slotMasters?: number[];   // кто свободен в выбранное время
  moveId?: number;          // перенос существующей записи
};

export type Ctx = {
  boot: Boot;
  reload: () => Promise<void>;
  push: (r: Route) => void;
  back: () => void;
  reset: (r: Route) => void;
  draft: Draft;
  setDraft: (d: Draft | ((d: Draft) => Draft)) => void;
  toast: (msg: string, kind?: "error" | "ok") => void;
  service: (id?: number) => ServiceT | undefined;
  master: (id?: number | null) => MasterT | undefined;
};

export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

export function offerFor(svc: ServiceT | undefined, masterId?: number | null) {
  if (!svc) return undefined;
  if (masterId) return svc.offers.find((o) => o.master_id === masterId);
  const prices = svc.offers.map((o) => o.price);
  const durs = svc.offers.map((o) => o.duration);
  return { master_id: 0, price: Math.min(...prices), duration: Math.min(...durs), maxPrice: Math.max(...prices) };
}
