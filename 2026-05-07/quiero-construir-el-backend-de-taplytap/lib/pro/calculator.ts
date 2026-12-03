export const CAPTURE_RATE = 0.3;
export const RETURN_RATE = 0.1;
export const WEEKS_PER_MONTH = 4.3;

const MAX_INPUT = 100000;

export type Estimate = {
  contactsPerMonth: number;
  extraVisitsPerMonth: number;
  extraRevenueMxn: number;
};

function sanitize(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, MAX_INPUT);
}

export function estimate(input: { customersPerWeek: number; ticketMxn: number }): Estimate {
  const customersPerWeek = sanitize(input.customersPerWeek);
  const ticketMxn = sanitize(input.ticketMxn);
  const contactsPerMonth = Math.round(customersPerWeek * WEEKS_PER_MONTH * CAPTURE_RATE);
  const extraVisitsPerMonth = Math.round(contactsPerMonth * RETURN_RATE);
  return {
    contactsPerMonth,
    extraVisitsPerMonth,
    extraRevenueMxn: extraVisitsPerMonth * ticketMxn,
  };
}
