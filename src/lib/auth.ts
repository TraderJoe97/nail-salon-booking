import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

/**
 * Auth.js v5 Admin Authentication:
 * - Google OAuth strictly allowlisted to ADMIN_ALLOWLIST_EMAILS (her Google email).
 * - Requests Google Calendar events scope simultaneously so Admin sign-in powers Calendar Sync!
 */

function getAllowlistedAdminEmails(): string[] {
  return (process.env.ADMIN_ALLOWLIST_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID ?? "demo-client-id",
      clientSecret: process.env.AUTH_GOOGLE_SECRET ?? "demo-client-secret",
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
          scope:
            "openid email profile https://www.googleapis.com/auth/calendar.events",
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user }) {
      const allowlist = getAllowlistedAdminEmails();
      if (allowlist.length === 0) {
        // In local dev without allowlist configured, block prod and allow dev warning
        return process.env.NODE_ENV !== "production";
      }
      const email = user.email?.toLowerCase() ?? "";
      return allowlist.includes(email);
    },
    async jwt({ token, account }) {
      if (account?.refresh_token) {
        token.googleRefreshToken = account.refresh_token;
      }
      if (account?.access_token) {
        token.googleAccessToken = account.access_token;
      }
      return token;
    },
    async session({ session, token }) {
      return {
        ...session,
        hasGoogleCalendarAccess: Boolean(
          token.googleRefreshToken || token.googleAccessToken
        ),
      };
    },
  },
  pages: {
    signIn: "/admin/login",
    error: "/admin/login",
  },
});

export async function requireAdminSession(): Promise<{
  ok: boolean;
  email?: string;
  demoMode?: boolean;
}> {
  if (!isAuthConfigured() && process.env.NODE_ENV !== "production") {
    return { ok: true, email: "demo-owner@velvetandgloss.co.za", demoMode: true };
  }
  const session = await auth();
  if (!session?.user?.email) {
    return { ok: false };
  }
  const allowlist = getAllowlistedAdminEmails();
  if (allowlist.length > 0 && !allowlist.includes(session.user.email.toLowerCase())) {
    return { ok: false };
  }
  return { ok: true, email: session.user.email };
}
