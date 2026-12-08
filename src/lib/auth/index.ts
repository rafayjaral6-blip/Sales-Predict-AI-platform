import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';

const baseUrl =
  process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

export const auth = betterAuth({
  appName: 'SalesPredict AI',
  baseURL: baseUrl,
  secret: process.env.BETTER_AUTH_SECRET || 'dev-only-change-better-auth-secret-in-production',
  database: drizzleAdapter(db, {
    provider: 'pg',
    usePlural: true,
    schema,
  }),
  advanced: {
    database: {
      generateId: 'uuid',
    },
    useSecureCookies: process.env.NODE_ENV === 'production',
  },
  trustedOrigins: [
    baseUrl,
    'http://localhost:3000',
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ],
  user: {
    additionalFields: {
      role: {
        type: 'string',
        required: false,
        defaultValue: 'user',
        input: false,
      },
      activeCompanyId: {
        type: 'string',
        required: false,
        input: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
    requireEmailVerification: false,
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      // Production email provider (e.g., Resend/Postmark/SMTP) can be hooked here.
      // Never log secrets or tokens in production logs.
      if (process.env.NODE_ENV !== 'production') {
        console.info(`[SalesPredict Auth] Password reset requested for ${user.email}: ${url}`);
      }
    },
  },
  emailVerification: {
    sendOnSignUp: false,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      if (process.env.NODE_ENV !== 'production') {
        console.info(`[SalesPredict Auth] Email verification link for ${user.email}: ${url}`);
      }
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
