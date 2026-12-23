declare module "../../cursor/identity.js" {
  export function requireIdentity(request: Request): Promise<Response | { sub: string; stage?: string; kind?: string }>;
  export function getIdentity(request: Request): Promise<{ verified: boolean; sub?: string; stage?: string }>;
}
