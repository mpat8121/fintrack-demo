export const config = {
  digitrafficBaseUrl: process.env.DIGITRAFFIC_BASE_URL ?? 'https://rata.digitraffic.fi/api/v1',
  digitrafficUser: process.env.DIGITRAFFIC_USER ?? 'rail-telemetry-demo',
  /** EventBridge can't schedule more often than once a minute, so one invocation can poll N times. */
  pollsPerInvocation: Number(process.env.POLLS_PER_INVOCATION ?? 2),
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 30_000),
  httpTimeoutMs: 10_000,
} as const;
