import "server-only";

export function getHealthStatus() {
  return { status: "ok", service: "hireflow-web", timestamp: new Date().toISOString() };
}
