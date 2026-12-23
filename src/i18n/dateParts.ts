const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// "2177-01-01" -> { day: "1", month: "January", year: "2177" } (month name by language); anything else is returned whole as the day
export const dateParts = (iso: string, t: (s: string) => string): { day: string; month: string; year: string } => {
  const m = /^(\d+)-(\d+)-(\d+)$/.exec(iso);
  return m && MONTHS[+m[2] - 1]
    ? { day: String(+m[3]), month: t(MONTHS[+m[2] - 1]), year: String(+m[1]) }
    : { day: iso, month: "", year: "" };
};
