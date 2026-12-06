type AnalyticsProps = Record<string, string | number | boolean>;

type AnalyticsWindow = Window & {
  plausible?: (eventName: string, options?: { props: AnalyticsProps }) => void;
  umami?: { track?: (eventName: string, props?: AnalyticsProps) => void };
};

export function trackEvent(eventName: string, props?: AnalyticsProps): void {
  if (!import.meta.env.PROD) return;
  try {
    const host = window as AnalyticsWindow;
    if (typeof host.plausible === "function") host.plausible(eventName, props ? { props } : undefined);
    else host.umami?.track?.(eventName, props);
  } catch {
    /* Analityka jest opcjonalna. */
  }
}
