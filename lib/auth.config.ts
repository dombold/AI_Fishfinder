import type { NextAuthConfig } from 'next-auth'

/** Extra fields returned by our credentials / WebAuthn authorize() alongside the standard User. */
type AppUserFields = {
  sounderType?: string
  seasicknessTolerance?: number
  loginMethod?: string
}

export const authConfig = {
  trustHost: true,
  session: { strategy: 'jwt' as const, maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: '/' },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id
        token.username = user.name
        const appUser = user as typeof user & AppUserFields
        token.sounderType = appUser.sounderType
        token.seasicknessTolerance = appUser.seasicknessTolerance
        if (appUser.loginMethod) token.loginMethod = appUser.loginMethod
      }
      return token
    },
    async session({ session, token }) {
      session.user.id = (token.userId ?? token.sub) as string
      session.user.name = token.username as string
      Object.assign(session.user, {
        sounderType: token.sounderType,
        seasicknessTolerance: token.seasicknessTolerance,
        loginMethod: token.loginMethod,
      })
      return session
    },
  },
} satisfies NextAuthConfig
