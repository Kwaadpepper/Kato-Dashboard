export type SessionToken = string & { readonly __brand: unique symbol };

export interface Session {
    token: SessionToken;
    expiresAt: Date;
}
