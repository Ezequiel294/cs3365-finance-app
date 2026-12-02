import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { UnauthorizedError } from './errors';

/** Who is calling: the Cognito `sub` claim, never a value from the body or query. */
export class AuthContext {
  private constructor(readonly userId: string) {}

  static fromEvent(event: unknown): AuthContext {
    const sub = (event as APIGatewayProxyEventV2WithJWTAuthorizer)?.requestContext?.authorizer?.jwt?.claims?.sub;
    if (typeof sub !== 'string' || sub.length === 0) throw new UnauthorizedError();
    return new AuthContext(sub);
  }
}
