import {createRemoteJWKSet, jwtVerify} from "jose";
import {digest, packageName, RequestError, validDigest, validToken} from "./play.mjs";
import {administration, moderation, removal} from "./ledger.mjs";
export {Membership} from "./ledger.mjs";

const firebaseKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const route = "/v1/membership";
const notificationRoute = "/v1/google-play-notifications";
const reasons = new Set(["spam","abuse","fraud","rights","other"]);
const invalid = () => new RequestError(400, "INVALID_REQUEST", "Invalid membership request.");

function token(request) {
  const header = request.headers.get("authorization");
  if (header?.startsWith("Bearer ") && header.length <= 5000) return header.slice(7);
  return "";
}

function configuredEmails(value) {
  return new Set(String(value || "").split(",").map(email => email.trim().toLowerCase()).filter(Boolean));
}

export async function identity(request, env, keys=firebaseKeys) {
  const project = env.FIREBASE_PROJECT;
  const idToken = token(request);
  if (!project || !idToken) return null;
  try {
    const {payload} = await jwtVerify(idToken, keys, {
      algorithms:["RS256"], issuer:"https://securetoken.google.com/" + project,
      audience:project, maxTokenAge:"1h", requiredClaims:["exp","iat","sub","auth_time"]
    });
    if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128 ||
        !Number.isSafeInteger(payload.auth_time) || payload.auth_time <= 0 ||
        payload.auth_time > Date.now() / 1000 || payload.firebase?.tenant) return null;
    const verified = payload.email_verified === true && typeof payload.email === "string" && !!payload.email;
    const email = verified ? payload.email.trim().toLowerCase() : "";
    const owner = env.ADMIN_EMAIL?.trim().toLowerCase();
    const admin = verified && !!owner && email === owner;
    const tester = verified && configuredEmails(env.TESTER_EMAILS).has(email);
    return {reader:await digest(payload.sub), verified, admin, tester, login:payload.auth_time * 1000};
  } catch {
    return null;
  }
}

async function authorizedPush(request, env) {
  if (!env.PLAY_PUSH_EMAIL || !token(request)) return false;
  try {
    const {payload} = await jwtVerify(token(request), googleKeys, {
      algorithms:["RS256"], issuer:["https://accounts.google.com", "accounts.google.com"],
      audience:env.PLAY_PUSH_AUDIENCE || new URL(request.url).origin + notificationRoute,
      requiredClaims:["iat","exp","sub"], maxTokenAge:"1h"
    });
    return payload.email_verified === true && payload.email === env.PLAY_PUSH_EMAIL;
  } catch {
    return false;
  }
}

async function body(request) {
  const limit = 8192;
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
      Number(request.headers.get("content-length")) > limit || !request.body) throw invalid();
  const stream = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, text = "";
  for (;;) {
    const {value, done} = await stream.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await stream.cancel();
      throw invalid();
    }
    text += decoder.decode(value, {stream:true});
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw invalid();
  }
}

function action(input, auth, redeemable) {
  const op = input?.op;
  if (!["status","claim","check","verify","redeem"].includes(op) && !administration.has(op) && !removal.has(op)) throw invalid();
  if (removal.has(op) && Date.now() - auth.login > 600_000) {
    throw new RequestError(403, "RECENT_LOGIN", "Sign in again before deleting your account.");
  }
  if ((op === "verify" || op === "redeem" || administration.has(op)) && !auth.verified) {
    throw new RequestError(403, "VERIFY_EMAIL", "Verify your email first.");
  }
  if (administration.has(op) && !auth.admin) throw new RequestError(403, "FORBIDDEN", "Administrator access required.");
  if (moderation.has(op)) {
    const {query="", blockedOnly=false, accountId, reason} = input;
    if (typeof query !== "string" || !/^[a-f0-9]{0,64}$/i.test(query.trim()) || typeof blockedOnly !== "boolean") throw invalid();
    if (op !== "readers" && !validDigest(accountId)) throw invalid();
    if (op === "block" && !reasons.has(reason)) throw invalid();
    return {op, query:query.trim().toLowerCase(), blockedOnly, accountId, reason:op === "block" ? reason : ""};
  }
  if (op === "claim" || op === "check") {
    if (!validDigest(input.chapter)) throw invalid();
    return {op, chapter:input.chapter};
  }
  if (op === "verify") {
    if (!validToken(input.token)) throw invalid();
    return {op, token:input.token};
  }
  if (op === "redeem") {
    if (!redeemable) throw new RequestError(403, "FORBIDDEN", "Free codes are unavailable in this reader.");
    if (typeof input.code !== "string" || !input.code || input.code.length > 80) {
      throw new RequestError(400, "INVALID_CODE", "Invalid subscription code.");
    }
    return {op, code:input.code};
  }
  if (op === "create") {
    if (![1,3,6].includes(input.months)) throw invalid();
    const id = input.requestId;
    if (id !== undefined && (typeof id !== "string" || !/^[A-Za-z0-9-]{16,64}$/.test(id))) throw invalid();
    return {op, months:input.months, requestId:id};
  }
  if (op === "revoke") {
    if (typeof input.id !== "string" || !/^[a-f0-9]{24}$/.test(input.id)) throw invalid();
    return {op, id:input.id};
  }
  return {op};
}

function notification(input) {
  let data;
  try {
    data = JSON.parse(atob(input.message.data));
  } catch {
    throw invalid();
  }
  if (data?.packageName !== packageName) return null;
  const receipt = data.subscriptionNotification || data.voidedPurchaseNotification;
  if (!receipt) return null;
  if (!validToken(receipt.purchaseToken)) throw invalid();
  // Pushes are invalidation signals. Only the Publisher API determines access.
  return {op:"notification", token:receipt.purchaseToken};
}

export async function membership(request, env, authenticate=identity, push=authorizedPush) {
  const path = new URL(request.url).pathname;
  const origin = request.headers.get("origin");
  const headers = {"cache-control":"private, no-store", "vary":"Origin", "content-type":"application/json"};
  const respond = (status, obj) => Response.json(obj, {headers, status});
  if (path !== route && path !== notificationRoute) return respond(404, {code:"INVALID_REQUEST", error:"Unknown endpoint."});
  if (origin && path === route) {
    if (!env.CORS_ORIGINS?.split(",").map(value => value.trim()).includes(origin)) {
      return respond(403, {code:"FORBIDDEN",error:"Reader origin unavailable."});
    }
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization,content-type";
    headers["access-control-allow-methods"] = "POST,OPTIONS";
    headers["access-control-max-age"] = "600";
  }
  if (request.method === "OPTIONS" && path === route) return new Response(null, {status:204, headers});
  if (request.method !== "POST") return respond(405, {code:"INVALID_REQUEST",error:"Use POST."});
  try {
    let auth, operation;
    if (path === notificationRoute) {
      if (!(await push(request, env))) return respond(403, {code:"FORBIDDEN", error:"Push authorization required."});
      operation = notification(await body(request));
      if (!operation) return new Response(null, {status:204, headers});
    } else {
      auth = await authenticate(request, env);
      if (!auth) return respond(401, {code:"SIGN_IN", error:"Sign in to Panel Ferry."});
      const redeemable = !!origin && env.REDEMPTION_ORIGINS?.split(",").map(value => value.trim()).includes(origin);
      operation = action(await body(request), auth, redeemable);
    }
    const ledger = env.MEMBERSHIP.get(env.MEMBERSHIP.idFromName("access"));
    const response = await ledger.fetch("https://membership.internal/", {
      method:"POST", body:JSON.stringify({auth, action:operation})
    });
    return new Response(response.body, {status:response.status, headers});
  } catch (error) {
    if (error instanceof RequestError) return respond(error.status, {code:error.code, error:error.message});
    return respond(503, {code:"UNAVAILABLE",error:"Membership is temporarily unavailable."});
  }
}

export default {fetch(request, env) { return membership(request, env); }};
