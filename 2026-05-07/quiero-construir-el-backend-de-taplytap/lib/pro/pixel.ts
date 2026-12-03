type Fbq = (command: string, ...args: string[]) => void;

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

// Solo dispara el evento Lead; nunca se envían datos personales al pixel.
export function trackLead(): void {
  if (typeof window !== "undefined" && typeof window.fbq === "function") {
    window.fbq("track", "Lead");
  }
}
