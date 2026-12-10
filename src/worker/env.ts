export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_CODE?: string;
}

export interface SessionUser {
  id: number;
  email: string;
  totpEnabled: boolean;
  tokenHash: string;
}

export interface AppBindings {
  Bindings: Env;
  Variables: { user: SessionUser; ipKey: string };
}
