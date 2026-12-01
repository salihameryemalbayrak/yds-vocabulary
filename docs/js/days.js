// Day numbers in local time. `offset` lets you test other days (?day=+3 in the URL).
export function today(offset = 0) {
  const d = new Date();
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5) + offset;
}

export function dayToISO(day) {
  return new Date(day * 864e5).toISOString().slice(0, 10);
}
