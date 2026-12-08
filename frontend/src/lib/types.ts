export type Offer = { master_id: number; price: number; duration: number };
export type ServiceT = {
  id: number; category_id: number; name: string; description: string; duration: number; price: number;
  price_from: boolean; active: boolean; offers: Offer[]; min_price: number;
};
export type CategoryT = { id: number; name: string; icon: string; services: ServiceT[] };
export type MasterT = {
  id: number; name: string; title: string; bio: string; photo: string; color: string; experience: number;
  rating: number | null; reviews: number; services: number[];
};
export type BookingT = {
  id: number; status: string; start: string; end: string; price: number; comment: string;
  service: { id: number; name: string; category_id: number };
  master: { id: number; name: string; photo: string; color: string; title: string };
  client_confirmed: boolean; review: { rating: number; text: string } | null; past: boolean;
  can_change?: boolean; ics?: string;
};
export type Me = { id: number; first_name: string; last_name: string; name: string; username: string; phone: string };
export type Boot = {
  salon: { salon_name: string; salon_address: string; salon_phone: string; salon_about: string };
  rules: { cancel_deadline_h: number; require_phone: boolean; horizon_days: number; auto_confirm: boolean };
  me: Me; demo: boolean; categories: CategoryT[]; masters: MasterT[]; upcoming: BookingT[]; today: string;
};

// админка
export type AClient = Me & { tg_id: number | null; note: string; is_demo: boolean; bot_started: boolean; created_at: string };
export type ABooking = BookingT & {
  client: AClient; source: string; cancelled_by: string; cancel_reason: string; moved_count: number;
  reminded: number[]; created_at: string;
};
