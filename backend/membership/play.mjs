import {importPKCS8, SignJWT} from "jose";

export const packageName = "studio.panelferry.reader";
const product = "panel_ferry_plus_monthly";
const publisher = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + packageName + "/purchases/";
const oauth = "https://oauth2.googleapis.com/token";
const encoder = new TextEncoder();
const digestPattern = /^[a-f0-9]{64}$/;
export const validDigest = value => typeof value === "string" && digestPattern.test(value);
export const validToken = value => typeof value === "string" && /^[A-Za-z0-9._~+\/=-]{8,4096}$/.test(value);

export async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}

export class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function unavailable() {
  return new RequestError(503, "PLAY_UNAVAILABLE", "Google Play verification is temporarily unavailable.");
}

export function mismatch() {
  return new RequestError(403, "PURCHASE_MISMATCH", "Check the account and subscription used for this purchase.");
}

export function interpret(purchase, now) {
  const state = purchase?.subscriptionState;
  const line = purchase?.lineItems?.find(item =>
    item.productId === product && item.offerDetails?.basePlanId === "monthly" && item.autoRenewingPlan);
  if (!line) throw mismatch();
  const expiredIds = purchase.outOfAppPurchaseContext?.expiredExternalAccountIdentifiers;
  const reader = (purchase.externalAccountIdentifiers ?? expiredIds)?.obfuscatedExternalAccountId;
  if (!validDigest(reader)) throw mismatch();
  const expiresAt = Date.parse(line.expiryTime);
  const active = ["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
    "SUBSCRIPTION_STATE_CANCELED"].includes(state) && expiresAt > now;
  const pending = state === "SUBSCRIPTION_STATE_PENDING";
  const recoverable = ["SUBSCRIPTION_STATE_ON_HOLD", "SUBSCRIPTION_STATE_PAUSED"].includes(state);
  const renewing = active && state !== "SUBSCRIPTION_STATE_CANCELED" && line.autoRenewingPlan.autoRenewEnabled === true;
  const acknowledged = purchase.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED";
  if (active && !acknowledged && purchase.acknowledgementState !== "ACKNOWLEDGEMENT_STATE_PENDING") {
    throw unavailable();
  }
  return {
    reader, active, pending, recoverable, renewing,
    expiresAt: active ? expiresAt : 0,
    linked: purchase.linkedPurchaseToken,
    needsAck: active && !acknowledged,
    resubscribe: !!purchase.outOfAppPurchaseContext
  };
}

// Read the short-lived Google access token only in the Durable Object. The
// OAuth endpoint and the Publisher API origin are fixed, including for retries.
export class Play {
  constructor(env) {
    try {
      const account = JSON.parse(env.PLAY_SERVICE_ACCOUNT || "{}");
      if (account.type === "service_account" && account.client_email?.endsWith(".gserviceaccount.com")
          && account.private_key?.startsWith("-----BEGIN PRIVATE KEY-----")
          && validDigest(env.PLAY_TOKEN_KEY)) {
        this.account = account;
        this.secret = Uint8Array.from(env.PLAY_TOKEN_KEY.match(/../g), pair => parseInt(pair, 16));
      }
    } catch { /* Billing stays disabled until both secrets are configured. */ }
  }

  get ready() {
    return !!this.secret;
  }

  async storageKey() {
    if (!this.ready) throw unavailable();
    this.key ??= await crypto.subtle.importKey("raw", this.secret, "AES-GCM", false, ["encrypt", "decrypt"]);
    return this.key;
  }

  async seal(reader, token) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({name:"AES-GCM", iv, additionalData:encoder.encode(reader)},
      await this.storageKey(), encoder.encode(token));
    return btoa(String.fromCharCode(...iv, ...new Uint8Array(cipher)));
  }

  async open(reader, encrypted) {
    const bytes = Uint8Array.from(atob(encrypted), ch => ch.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({name:"AES-GCM", iv:bytes.slice(0,12), additionalData:encoder.encode(reader)},
      await this.storageKey(), bytes.slice(12));
    return new TextDecoder().decode(plain);
  }

  async bearer() {
    if (!this.ready) throw unavailable();
    if (this.session?.until > Date.now()) return this.session.token;
    const key = await importPKCS8(this.account.private_key, "RS256");
    const assertion = await new SignJWT({scope:"https://www.googleapis.com/auth/androidpublisher"})
      .setProtectedHeader({alg:"RS256"}).setIssuer(this.account.client_email).setAudience(oauth)
      .setIssuedAt().setExpirationTime("10m").sign(key);
    const response = await fetch(oauth, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
      body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer", assertion})
    });
    if (!response.ok) throw unavailable();
    const data = await response.json();
    if (!data.access_token || !Number.isFinite(data.expires_in)) throw unavailable();
    this.session = {token:data.access_token, until:Date.now() + (data.expires_in - 60) * 1000};
    return this.session.token;
  }

  async call(path, body) {
    const bearer = await this.bearer();
    const response = await fetch(publisher + path, {
      method:body ? "POST" : "GET",
      headers:{authorization:"Bearer " + bearer, "content-type":"application/json"},
      body:body ? JSON.stringify(body) : undefined, redirect:"error", signal:AbortSignal.timeout(8000)
    });
    if (!body && [400,404,410].includes(response.status)) return null;
    if (response.status === 401) this.session = null;
    if (!response.ok) throw unavailable();
    return response;
  }

  async lookup(token) {
    const response = await this.call("subscriptionsv2/tokens/" + encodeURIComponent(token));
    return response && interpret(await response.json(), Date.now());
  }

  async acknowledge(token, purchase) {
    const body = purchase.resubscribe ? {externalAccountIds:{obfuscatedAccountId:purchase.reader}} : {};
    await this.call("subscriptions/" + product + "/tokens/" + encodeURIComponent(token) + ":acknowledge", body);
  }
}
