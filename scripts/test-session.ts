import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { encodeSessionToken, verifySessionToken, SESSION_ISSUER, SESSION_AUDIENCE, SESSION_VERSION, SessionClaims } from "../src/lib/auth/session-token";

const claims: SessionClaims = {
  id: "b0000000-0000-0000-0000-000000000001",
  username: "admin",
  role: "super_admin" as const,
  organization_id: "a0000000-0000-0000-0000-000000000001",
  team_id: null,
  iss: SESSION_ISSUER,
  aud: SESSION_AUDIENCE,
  ver: SESSION_VERSION,
  jti: randomUUID(),
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 86400,
};

const token = encodeSessionToken(claims);
assert.deepEqual(verifySessionToken(token), { ...claims, is_verified: undefined });
assert.equal(verifySessionToken(token + "x"), null);
assert.equal(verifySessionToken(token, undefined, claims.exp), null);
console.log("Session round trip, tamper rejection and expiry passed");
