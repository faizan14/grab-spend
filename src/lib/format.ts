const thb = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  maximumFractionDigits: 0,
});

const thbExact = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatThb(amount: number, exact = false): string {
  return (exact ? thbExact : thb).format(amount);
}

export function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function labelType(type: string): string {
  const map: Record<string, string> = {
    transport: "Transport",
    food: "Food",
    mart: "Mart",
    express: "Express",
    other: "Other",
  };
  return map[type.toLowerCase()] ?? type;
}
