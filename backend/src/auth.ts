import fastifyCookie from '@fastify/cookie';
import fastifyCsrfProtection from '@fastify/csrf-protection';
import formBody from '@fastify/formbody';
import { Authenticator } from '@fastify/passport';
import fastifySession from '@fastify/session';
import { TRPCError } from '@trpc/server';
import pgStore from 'connect-pg-simple';
import { FastifyInstance, FastifyPluginOptions, FastifyRequest, PassportUser } from 'fastify';
import { BaseClient, Strategy, TokenSet, UserinfoResponse } from 'openid-client';
import { Pool } from 'pg';

import { RoleClaim, UserRole } from '@shared/schema/userPermissions.js';

import { env } from './env.js';
import { logger } from './logging.js';
import { upsertUser } from './user.js';

interface SessionOpts {
  cookieSecret: string;
  cookieMaxAge: number;
}

interface OIDCOpts {
  loginPath: string;
  callbackPath: string;
  scope: string;
  client: BaseClient;
}

interface AuthPluginOpts extends FastifyPluginOptions {
  oidcOpts: OIDCOpts;
  sessionOpts: SessionOpts;
  pgPool: Pool;
  publicRouterPaths: Set<string>;
}

function safeRedirect(target?: string): string {
  if (!target || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) {
    return '/';
  }
  return target;
}

function getUserRole(roles: string[]): UserRole {
  if (roles.includes(env.adminGroup as string)) {
    return 'Hanna.Admin';
  } else if (roles.includes('Hanna_users') || roles.includes('Hanna_test_users')) {
    return 'Hanna.User';
  }
  logger.warn(
    `User role not identified at roles claim, received roles: ${JSON.stringify(roles, null, 2)}`,
  );
  return 'Hanna.User';
}

export function registerAuth(fastify: FastifyInstance, opts: AuthPluginOpts) {
  fastify.register(formBody);
  fastify.register(fastifyCookie);

  const PGStore = pgStore(fastifySession as any);
  const store = new PGStore({ schemaName: 'app', pool: opts.pgPool });
  fastify.register(fastifySession, {
    store: store as any,
    secret: opts.sessionOpts.cookieSecret,
    cookie: {
      httpOnly: true,
      secure: true,
      maxAge: opts.sessionOpts.cookieMaxAge,
      // OIDC auth flows require this so that redirect to callback url will get the cookie
      sameSite: 'none',
    },
  });

  fastify.register(fastifyCsrfProtection, { sessionPlugin: '@fastify/session' });

  const fastifyPassport = new Authenticator();
  fastify.register(fastifyPassport.initialize());
  fastify.register(fastifyPassport.secureSession());

  fastifyPassport.use(
    'oidc',
    new Strategy(
      {
        client: opts.oidcOpts.client,
        params: {
          scope: 'email openid profile roles',
        },
      },
      async function verify(
        tokenset: TokenSet,
        userinfo: UserinfoResponse & { roles?: RoleClaim[] },
        authDone: (err: Error | null, user?: PassportUser) => void,
      ) {
        // TEMPORARY: inspect available claims (e.g. phone number). Remove after testing.
        logger.info({ userinfo }, 'OIDC userinfo');
        logger.info({ idTokenClaims: tokenset.claims() }, 'OIDC ID token claims');

        const id = userinfo.sub;
        const role = getUserRole(userinfo?.roles ?? []);
        if (id) {
          const user = {
            id,
            name: String(userinfo.name),
            email: String(userinfo.upn),
            role,
          };
          // Update user to the database
          const dbUser = await upsertUser(user);
          if (dbUser) {
            authDone(null, dbUser);
          }
        } else {
          authDone(new Error('No identifier found in userinfo'));
        }
      },
    ),
  );

  fastifyPassport.registerUserSerializer(async (user: PassportUser) => {
    return JSON.stringify(user);
  });

  fastifyPassport.registerUserDeserializer(async (id) => {
    return id;
  });

  fastify.addHook('preValidation', async (req) => {
    if (req.routeOptions.url && opts.publicRouterPaths.has(req.routeOptions.url)) {
      return;
    }

    if (!req.user) {
      throw new TRPCError({ code: 'UNAUTHORIZED' });
    }
  });

  fastify.addHook('preValidation', (req, reply, done) => {
    if (req.method === 'POST' && req.url.startsWith('/trpc')) {
      fastify.csrfProtection(req, reply, done);
    } else {
      done();
    }
  });

  fastify.get('/api/v1/auth/user', async (req, reply) => {
    if (req.user) {
      const user = JSON.parse(req.user as any);
      return { ...user, csrfToken: reply.generateCsrf() };
    }
  });

  // Logout route
  fastify.get('/logout', async (req, res) => {
    return new Promise<void>((resolve) => {
      req.session.destroy((error) => {
        if (error) logger.error(error);

        if (req.session) {
          req
            .logOut()
            .then(() => {
              res.redirect(env.auth.logoutUrl);
              resolve();
            })
            .catch((error) => {
              logger.info(`Error logging out, ${error}`);
              res.redirect(env.auth.logoutUrl);
              resolve();
            });
        } else {
          res.redirect(env.auth.logoutUrl);
          resolve();
        }
      });
    });
  });

  fastify.get(
    opts.oidcOpts.loginPath,
    async function (req: FastifyRequest<{ Querystring: { redirect?: string } }>, res) {
      // Store the redirect URL in session data
      if (req.query.redirect) {
        req.session.set('redirectUrl', req.query.redirect);
      }

      await fastifyPassport.authenticate('oidc').call(this, req, res);
      return res;
    },
  );

  fastify.get(opts.oidcOpts.callbackPath, async function (req, res) {
    await fastifyPassport
      .authenticate('oidc', async (req, res, error, user) => {
        // Get redirect url here because the session is cleared after login
        const redirectPath = safeRedirect(req.session.get('redirectUrl'));
        // If there are errors in login (e.g. already used or expired code), redirect to the front page
        if (error || !user) {
          return res.redirect('/');
        }
        try {
          await req.login(user);
        } catch {
          return res.redirect('/');
        }

        res.generateCsrf();

        // Redirect to the original URL if one was found from session, otherwise to the home page
        return res.redirect(redirectPath);
      })
      .call(this, req, res);
    return res;
  });
}
