import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessToken } from "@/lib/auth/jwt";
import { canRoleAccessPath } from "@/lib/auth/rbac";
import {
  ACCESS_TOKEN_COOKIE,
  AUTH_HEADER_TOKEN_VERSION,
  AUTH_HEADER_USER_ID,
  AUTH_HEADER_USER_ROLE,
  PUBLIC_API_ROUTES,
  PUBLIC_PAGE_ROUTES,
} from "@/lib/auth/constants";

function isPublicRoute(pathname: string): boolean {
  if (PUBLIC_PAGE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return true;
  }
  return PUBLIC_API_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function sanitizeIncomingHeaders(request: NextRequest): Headers {
  const headers = new Headers(request.headers);
  // Strip any client-supplied internal auth headers to prevent spoofing.
  headers.delete(AUTH_HEADER_USER_ID);
  headers.delete(AUTH_HEADER_USER_ROLE);
  headers.delete(AUTH_HEADER_TOKEN_VERSION);
  return headers;
}

function buildUnauthorizedApiResponse(message: string): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message,
      },
    },
    { status: 401 }
  );
}

function buildForbiddenApiResponse(message: string): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: "FORBIDDEN",
        message,
      },
    },
    { status: 403 }
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");
  const cleanHeaders = sanitizeIncomingHeaders(request);

  // Extract token from HTTP-only cookie or Authorization: Bearer header (API clients)
  const cookieToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const authHeader = request.headers.get("authorization");
  const bearerToken =
    authHeader?.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : undefined;
  const rawToken = bearerToken || cookieToken;

  const sessionPayload = rawToken ? await verifyAccessToken(rawToken) : null;

  // Redirect already-authenticated users away from /login or root /
  if (pathname === "/login") {
    if (sessionPayload && !request.nextUrl.searchParams.has("reason")) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    const response = NextResponse.next({ request: { headers: cleanHeaders } });
    if (request.nextUrl.searchParams.get("reason") === "session_invalid") {
      response.cookies.delete(ACCESS_TOKEN_COOKIE);
    }
    return response;
  }

  if (pathname === "/") {
    const target = sessionPayload ? "/dashboard" : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }

  // Allow public routes without requiring authentication
  if (isPublicRoute(pathname)) {
    return NextResponse.next({ request: { headers: cleanHeaders } });
  }

  // Reject unauthenticated requests to protected routes
  if (!sessionPayload) {
    if (isApiRoute) {
      return buildUnauthorizedApiResponse("Authentication required or token expired");
    }

    const loginUrl = new URL("/login", request.url);
    const redirectTo = `${pathname}${search}`;
    if (redirectTo && redirectTo !== "/login") {
      loginUrl.searchParams.set("redirect", redirectTo);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Enforce route-level RBAC matrix
  if (!canRoleAccessPath(sessionPayload.role, pathname)) {
    if (isApiRoute) {
      return buildForbiddenApiResponse(
        `Role '${sessionPayload.role}' does not have access to '${pathname}'`
      );
    }
    return NextResponse.redirect(new URL("/unauthorized", request.url));
  }

  // Propagate verified identity headers to downstream Server Components / API Routes
  cleanHeaders.set(AUTH_HEADER_USER_ID, sessionPayload.sub);
  cleanHeaders.set(AUTH_HEADER_USER_ROLE, sessionPayload.role);
  cleanHeaders.set(AUTH_HEADER_TOKEN_VERSION, String(sessionPayload.tokenVersion));

  return NextResponse.next({
    request: {
      headers: cleanHeaders,
    },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, robots.txt, sitemap.xml
     * - public/images static assets
     */
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|images/).*)",
  ],
};
