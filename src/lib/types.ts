export type GrabBooking = {
  id: string;
  dateTime: string;
  type: string;
  taxiType?: string | null;
  receiptType?: string | null;
  currency: string;
  amount: number | string;
  pickUpLocation?: string | null;
  dropOffLocation?: string | null;
};

export type TransactionRow = {
  id: string;
  owner: string;
  date_time: string;
  type: string;
  taxi_type: string | null;
  receipt_type: string | null;
  currency: string;
  amount: string | number;
  pick_up_location: string | null;
  drop_off_location: string | null;
  source: string;
  synced_at: string;
};

export type Totals = {
  today: number;
  week: number;
  month: number;
  all: number;
  count: number;
};

export type TypeBreakdown = {
  type: string;
  amount: number;
  count: number;
};
