export const ACCESS_TOKEN_COOKIE = "erp_access_token";
export const REFRESH_TOKEN_COOKIE = "erp_refresh_token";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const AUTH_HEADER_USER_ID = "x-erp-user-id";
export const AUTH_HEADER_USER_ROLE = "x-erp-user-role";
export const AUTH_HEADER_TOKEN_VERSION = "x-erp-token-version";

export const ATTENDANCE_RISK_THRESHOLD_PERCENT = 75;

export const PUBLIC_PAGE_ROUTES = ["/login", "/unauthorized"] as const;

export const PUBLIC_API_ROUTES = [
  "/api/health",
  "/api/auth/login",
  "/api/auth/refresh",
  "/api/auth/logout",
] as const;

export const AUTH_ISSUER = "student-erp";
export const AUTH_AUDIENCE = "student-erp-client";
