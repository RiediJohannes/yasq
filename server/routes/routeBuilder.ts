import type { Request, RequestHandler, Response, Router } from 'express';
import express from 'express';

import type { Playlist, Track } from '@yasq/shared';

import type { GameInstance } from '../src/models/gameInstance.js';
import { attachCommonRoutes } from './commonRoutes.js';
import { attachHostRoutes } from './hostRoutes.js';
import { attachMockRoutes } from './mockRoutes.js';

/** Validated properties extract from a {@link Request} */
export type Locals = Record<string, unknown>;

/** The loosest constraint possible: No properties expected or guaranteed to be in the locals */
export type NoLocals = Record<never, never>;
/** Validated properties guaranteed after successful authentication */
export type AuthLocals = { userId: string; token: string };
/** Valid reference to the {@link GameInstance} targeted by the request */
export type GameLocals = { game: GameInstance };

type ValidationStage<In, Out> = (req: Request, locals: In) => Out | Promise<Out>;
/** Adds new locals (validated request data `Out`) to the already accumulated ones (`In`). Implementors may throw an error if expected conditions are not satisfied. */
export type Extractor<In extends Locals, Out extends Locals> = ValidationStage<In, Out>;
/** Validates specific properties about the request or its locals. Implementors must throw an error if validation fails and return nothing if validation succeeds. */
export type Guard<In extends Locals> = ValidationStage<In, void>;
/** A request handler function that is guaranteed the locals `L` to be present on the `res` parameter */
export type TypedHandler<L extends Locals> = (req: Request, res: Response<unknown, L>) => unknown;

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Ensures that paths for endpoints always start with a slash and delimit their segments with single slashes. */
const joinPaths = (...parts: readonly string[]): string => {
  const joined = parts.join('/').replace(/\/{2,}/g, '/');
  return joined.length > 1 ? joined.replace(/\/+$/, '') : '/';
};

/**
 * An abstraction around an express {@link Router} to register various middleware {@link Guard Guards} and
 * {@link Extractor Extractors} that guarantee the presence of certain properties ({@link Locals}) on the
 * response object for subsequent request handlers.
 */
export class RouteBuilder<L extends Locals = NoLocals> {
  protected constructor(
    protected readonly router: Router,
    private readonly prefix: string,
    private readonly chain: readonly RequestHandler[]
  ) {}

  /**
   * Spawns a new {@link RouteBuilder sub-builder} that handles all requests starting with the given route prefix.
   * The newly created sub-builder inherits the current builder's prefix and middleware functions.
   */
  scope(prefix: string): RouteBuilder<L> {
    return new RouteBuilder<L>(this.router, joinPaths(this.prefix, prefix), this.chain);
  }

  /** Spawns a new {@link RouteBuilder sub-builder} that whose routes additionally run the given {@link Extractor} on each request. */
  extract<Out extends Locals>(extractor: Extractor<L, Out>): RouteBuilder<L & Out> {
    const extractorMiddleware: RequestHandler = async (req, res, next) => {
      const result = await extractor(req, res.locals as L);
      if (result) Object.assign(res.locals, result);
      next();
    };
    return this.extendWith<L & Out>(extractorMiddleware);
  }

  /** Spawns a new {@link RouteBuilder sub-builder} that validates all requests on its matching routes against the given {@link Guard}. */
  guard(check: Guard<L>): RouteBuilder<L> {
    const guardMiddleware: RequestHandler = async (req, res, next) => {
      await check(req, res.locals as L);
      next();
    };
    return this.extendWith<L>(guardMiddleware);
  }

  get(path: string, handler: TypedHandler<L>): void {
    this.add('get', path, handler);
  }
  post(path: string, handler: TypedHandler<L>): void {
    this.add('post', path, handler);
  }
  put(path: string, handler: TypedHandler<L>): void {
    this.add('put', path, handler);
  }
  patch(path: string, handler: TypedHandler<L>): void {
    this.add('patch', path, handler);
  }
  delete(path: string, handler: TypedHandler<L>): void {
    this.add('delete', path, handler);
  }

  /**
   * Spawns a new {@link RouteBuilder} that inherits the current config of this builder.
   * The new builder guarantees exactly the new locals `N` that the given `middleware` produces
   * to the requests it handles.
   */
  private extendWith<N extends Locals>(middleware: RequestHandler): RouteBuilder<N> {
    return new RouteBuilder<N>(this.router, this.prefix, [...this.chain, middleware]);
  }

  private add(method: HttpMethod, path: string, handler: TypedHandler<L>): void {
    this.router[method](joinPaths(this.prefix, path), ...this.chain, handler as RequestHandler);
  }
}

/** Abstracts away the process of setting up various REST endpoints for the YASQ server's public API */
export class ApiBuilder extends RouteBuilder {
  constructor(router: Router = express.Router()) {
    super(router, '', []);
  }

  setupCommonRoutes(instances: Record<string, GameInstance>, getTracks: () => Track[]): void {
    attachCommonRoutes(this, instances, getTracks);
  }

  setupHostRoutes(
    instances: Record<string, GameInstance>,
    getTracks: () => Track[],
    getPlaylists: () => Playlist[]
  ): void {
    attachHostRoutes(this, instances, getTracks, getPlaylists);
  }

  setupMockRoutes(
    instances: Record<string, GameInstance>,
    notifyGameSubscribers: (updatedGame: GameInstance) => void
  ): void {
    attachMockRoutes(this, instances, notifyGameSubscribers);
  }

  /** Finalizes the REST API building process and returns the produced express router. */
  build(): Router {
    return this.router;
  }
}
