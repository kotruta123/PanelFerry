import {digest, mismatch, Play, RequestError, unavailable, validDigest, validToken} from "./play.mjs";

const day = 86_400_000;
const freeLimit = 2;
const recheck = 15 * 60_000;
const activityWindow = 15 * 60_000;
export const moderation = new Set(["readers","block","unblock"]);
export const administration = new Set(["admin","create","revoke",...moderation]);
export const removal = new Set(["protectDeletion","delete"]);
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const invalidCode = () => new RequestError(400, "INVALID_CODE", "This code is invalid, revoked or already used.");
const noCode = () => new RequestError(409, "CODE_UNAVAILABLE", "Refresh your codes and check their current status.");
const protectedAccount = () => new RequestError(403, "ADMIN_PROTECTED", "The administrator account is protected.");
const blocked = () => new RequestError(403, "BLOCKED", "This account is blocked.");

function generateCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(25));
  return "PF" + Array.from(bytes, n => codeAlphabet[n % 32]).join("");
}

export function addMonths(timestamp, months) {
  const date = new Date(timestamp);
  const originalDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months, 1);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(originalDay, last.getUTCDate()));
  return date.getTime();
}

// One SQLite ledger makes code redemption and daily chapter reservations atomic
// across readers, browser tabs and devices. Only the authenticated Worker can
// address this object. Client data never supplies an account, role or time.
export class Membership {
  constructor(state, env) {
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.play = new Play(env);
    this.configuredOwner = env.ADMIN_UID_SHA256;
    this.invite = validDigest(env.TESTER_INVITE_SHA256) ? env.TESTER_INVITE_SHA256 : null;
    this.inflight = new Map();
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS chapters (day INTEGER, reader TEXT, chapter TEXT, PRIMARY KEY(day,reader,chapter));" +
      "CREATE TABLE IF NOT EXISTS gifts (reader TEXT PRIMARY KEY, expires INTEGER NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS testers (reader TEXT PRIMARY KEY, invite TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, hash TEXT UNIQUE, hint TEXT, months INTEGER, created INTEGER, " +
        "redeemed INTEGER DEFAULT 0, revoked INTEGER DEFAULT 0, request TEXT UNIQUE, usedBy TEXT);" +
      "CREATE INDEX IF NOT EXISTS recent ON codes(created DESC);" +
      "CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, reader TEXT, sealed TEXT, checked INTEGER, " +
        "expires INTEGER, renewing INTEGER, recovery INTEGER, ack INTEGER);" +
      "CREATE INDEX IF NOT EXISTS account_subscriptions ON subscriptions(reader);" +
      "CREATE TABLE IF NOT EXISTS attempts (reader TEXT, op TEXT, window INTEGER, count INTEGER, PRIMARY KEY(reader,op));" +
      "CREATE TABLE IF NOT EXISTS deletions (reader TEXT PRIMARY KEY, until INTEGER);" +
      "CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), reader TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS readers (reader TEXT PRIMARY KEY, seen INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0, " +
        "reason TEXT NOT NULL DEFAULT '');" +
      "CREATE INDEX IF NOT EXISTS recent_readers ON readers(seen DESC,reader);" +
      "CREATE INDEX IF NOT EXISTS blocked_readers ON readers(blocked) WHERE blocked>0;"
    );
  }

  first(query, ...values) {
    return this.sql.exec(query, ...values).toArray()[0];
  }

  clean(now) {
    if (this.nextCleanup > now) return;
    this.sql.exec("DELETE FROM chapters WHERE day < ?", Math.floor(now / day) - 1);
    this.sql.exec("DELETE FROM attempts WHERE window < ?", Math.floor(now / 600_000) - 1);
    this.sql.exec("DELETE FROM gifts WHERE expires <= ?", now);
    this.sql.exec("DELETE FROM deletions WHERE until <= ?", now);
    this.sql.exec("DELETE FROM subscriptions WHERE MAX(checked,expires) < ?", now - 60 * day);
    this.sql.exec("DELETE FROM readers WHERE seen<? AND blocked=0", now - 90 * day);
    this.sql.exec("DELETE FROM testers WHERE invite<>? OR reader NOT IN (SELECT reader FROM readers)", this.invite || "");
    this.nextCleanup = now + 3_600_000;
  }

  checkOpen(reader) {
    if (this.first("SELECT 1 FROM deletions WHERE reader=? AND until>?", reader, Date.now())) {
      throw new RequestError(401, "SIGN_IN", "This account was closed.");
    }
  }

  // Only a signed, verified match for ADMIN_EMAIL can establish the first
  // pin. Changing it requires an explicit matching server-side UID hash.
  role(auth) {
    const pinned = this.first("SELECT reader FROM owner WHERE id=1")?.reader;
    const configured = this.configuredOwner;
    const candidate = auth.verified && auth.admin;
    const matches = configured === undefined ? !pinned || pinned === auth.reader
      : validDigest(configured) && configured === auth.reader;
    const admin = candidate && matches;
    if (admin && pinned !== auth.reader) {
      this.sql.exec("INSERT OR REPLACE INTO owner VALUES (1,?)", auth.reader);
      this.sql.exec("UPDATE readers SET blocked=0,reason='' WHERE reader=?", auth.reader);
    }
    return {admin, deletionProtected:admin || pinned === auth.reader || configured === auth.reader || (!pinned && candidate)};
  }

  readerState(reader, now) {
    const seen = Math.floor(now / activityWindow) * activityWindow;
    const row = this.first("SELECT seen,blocked,reason FROM readers WHERE reader=?", reader);
    if (!row) this.sql.exec("INSERT INTO readers(reader,seen) VALUES (?,?)", reader, seen);
    else if (row.seen < seen) this.sql.exec("UPDATE readers SET seen=? WHERE reader=?", seen, reader);
    return {blocked:!!row?.blocked, blockedAt:row?.blocked || 0, reason:row?.reason || ""};
  }

  moderate(admin, action, now) {
    const {op, accountId, reason, query, blockedOnly} = action;
    if (op !== "readers") {
      if (accountId === admin) throw protectedAccount();
      const target = this.first("SELECT blocked FROM readers WHERE reader=?", accountId);
      if (!target) throw new RequestError(404, "READER_NOT_FOUND", "This reader is unavailable.");
      if (op === "block" && !target.blocked) {
        this.sql.exec("UPDATE readers SET blocked=?,reason=? WHERE reader=?", now, reason, accountId);
      } else if (op === "unblock" && target.blocked) {
        this.sql.exec("UPDATE readers SET blocked=0,reason='' WHERE reader=?", accountId);
      }
    }
    const filter = blockedOnly ? " AND blocked>0" : "";
    const rows = this.sql.exec("SELECT reader AS accountId, seen AS lastSeenAt, blocked AS blockedAt, reason FROM readers " +
      "WHERE reader GLOB ?" + filter + " ORDER BY seen DESC, reader LIMIT 50", query + "*").toArray();
    return {readers:rows.map(row => ({...row, blocked:!!row.blockedAt, admin:row.accountId === admin}))};
  }

  erase(reader, now) {
    for (const table of ["chapters", "gifts", "testers", "attempts", "subscriptions", "readers"]) {
      this.sql.exec("DELETE FROM " + table + " WHERE reader=?", reader);
    }
    this.sql.exec("UPDATE codes SET usedBy=NULL WHERE usedBy=?", reader);
    // Firebase ID tokens can remain valid until the end of their current hour.
    this.sql.exec("INSERT OR REPLACE INTO deletions VALUES (?,?)", reader, now + 3_600_000);
    return {deleted:true};
  }

  throttle(reader, op) {
    const window = Math.floor(Date.now() / 600_000);
    const previous = this.first("SELECT count FROM attempts WHERE reader=? AND op=? AND window=?", reader, op, window);
    const count = (previous?.count || 0) + 1;
    if (count > 20) throw new RequestError(429, "LIMIT", "Please wait before trying again.");
    this.sql.exec("INSERT OR REPLACE INTO attempts VALUES (?,?,?,?)", reader, op, window, count);
  }

  plan(reader, admin, tester, verified, now) {
    const gift = this.first("SELECT expires FROM gifts WHERE reader=? AND expires>?", reader, now);
    const subscription = this.first("SELECT * FROM subscriptions WHERE reader=? AND expires>? AND ack=1 ORDER BY expires DESC LIMIT 1", reader, now);
    const source = admin ? "admin" : tester ? "tester" : !verified ? "free" : subscription ? "google" : gift ? "gift" : "free";
    const plus = source !== "free";
    return {
      accountId:reader, admin, tester, plus, source,
      expiresAt:plus && !admin ? Math.max(subscription?.expires || 0, gift?.expires || 0) : 0,
      renewing:verified && !!subscription?.renewing, hasPlay:verified && !!subscription,
      billingReady:this.play.ready
    };
  }

  daily(reader, plus, now, action) {
    const today = Math.floor(now / day);
    const count = () => this.first("SELECT COUNT(*) AS used FROM chapters WHERE day=? AND reader=?", today, reader).used;
    const quota = {limit:freeLimit, resetsAt:(today + 1) * day};
    let used = count();
    if (action.op === "claim" || action.op === "check") {
      const firstDay = action.op === "check" && now % day < 2 * 3_600_000 ? today - 1 : today;
      const claimed = this.first("SELECT 1 FROM chapters WHERE reader=? AND chapter=? AND day>=?", reader, action.chapter, firstDay);
      if (action.op === "claim" && !claimed && (plus || used < freeLimit)) {
        this.sql.exec("INSERT INTO chapters VALUES (?,?,?)", today, reader, action.chapter);
        used++;
        quota.allowed = true;
      } else {
        quota.allowed = !!claimed || plus;
      }
    }
    quota.remaining = Math.max(0, freeLimit - used);
    return quota;
  }

  report(now) {
    const today = this.first("SELECT COUNT(*) AS chaptersToday, COUNT(DISTINCT reader) AS readersToday FROM chapters WHERE day=?",
      Math.floor(now / day));
    return {
      stats:{
        ...today,
        blockedReaders:this.first("SELECT COUNT(*) AS n FROM readers WHERE blocked>0").n,
        activeSubscriptions:this.first("SELECT COUNT(DISTINCT reader) AS n FROM subscriptions WHERE expires>? AND ack=1", now).n,
        activeGifts:this.first("SELECT COUNT(*) AS n FROM gifts WHERE expires>?", now).n,
        availableCodes:this.first("SELECT COUNT(*) AS n FROM codes WHERE redeemed=0 AND revoked=0").n,
        redeemedCodes:this.first("SELECT COUNT(*) AS n FROM codes WHERE redeemed>0").n
      },
      codes:this.sql.exec("SELECT id,hint,months,created AS createdAt,redeemed AS redeemedAt,revoked AS revokedAt FROM codes " +
        "ORDER BY (redeemed=0 AND revoked=0) DESC, created DESC, rowid DESC LIMIT 100").toArray()
    };
  }

  create(action, now) {
    if (action.requestId && this.first("SELECT id FROM codes WHERE request=?", action.requestId)) throw noCode();
    const id = action.hash.slice(0,24);
    this.sql.exec("INSERT INTO codes(id,hash,hint,months,created,request) VALUES (?,?,?,?,?,?)",
      id, action.hash, action.raw.slice(-5), action.months, now, action.requestId || null);
    return {code:"PF-" + action.raw.slice(2).match(/.{5}/g).join("-")};
  }

  redeem(reader, action, now) {
    const code = this.first("SELECT * FROM codes WHERE hash=?", action.hash);
    if (!code || code.revoked) throw invalidCode();
    if (code.redeemed) {
      if (code.usedBy === reader) return;
      throw invalidCode();
    }
    const sub = this.first("SELECT MAX(expires) AS paid, MAX(renewing) AS renewing, MAX(recovery) AS recovery FROM subscriptions WHERE reader=?", reader);
    if ((sub.renewing && sub.paid > now) || sub.recovery) {
      throw new RequestError(409, "PLAY_RENEWING", "Manage your renewing Google Play subscription before using a code.");
    }
    const gift = this.first("SELECT expires FROM gifts WHERE reader=?", reader);
    const until = addMonths(Math.max(now, sub.paid || 0, gift?.expires || 0), code.months);
    this.sql.exec("UPDATE codes SET redeemed=?,usedBy=? WHERE id=?", now, reader, code.id);
    this.sql.exec("INSERT OR REPLACE INTO gifts VALUES (?,?)", reader, until);
  }

  // Only share an in-flight lookup with the same account. Verify ownership
  // before persisting a purchase or requesting acknowledgement from Google.
  async reconcile(token, reader) {
    const id = await digest(token);
    const key = id + "/" + (reader || "push");
    let lookup = this.inflight.get(key);
    if (!lookup) {
      lookup = this.applyPurchase(id, token, reader);
      this.inflight.set(key, lookup);
      lookup.finally(() => this.inflight.delete(key)).catch(() => {});
    }
    let result;
    try {
      result = await lookup;
    } catch (error) {
      if (error instanceof RequestError) throw error;
      throw unavailable();
    }
    return result;
  }

  async applyPurchase(id, token, requester) {
    const previous = this.first("SELECT reader,sealed FROM subscriptions WHERE id=?", id);
    if (previous && requester && previous.reader !== requester) throw mismatch();
    if (previous && !previous.sealed) return null; // A replacement token retired this purchase.
    const purchase = await this.play.lookup(token);
    if (!purchase) {
      if (previous) this.sql.exec("DELETE FROM subscriptions WHERE id=?", id);
      return null;
    }
    if (requester && requester !== purchase.reader) throw mismatch();
    if (previous && previous.reader !== purchase.reader) throw mismatch();
    const {reader, active, recoverable, pending, renewing, expiresAt, linked, needsAck} = purchase;
    if (pending) return purchase;
    const retired = active && validToken(linked) ? await digest(linked) : "";
    // A delayed push must never recreate an account after deletion. The app
    // verifies new purchases on checkout or restore. Pushes update known
    // receipts, including purchases that replace an existing subscription.
    if (!requester && !previous && !(retired && this.first(
      "SELECT 1 FROM subscriptions WHERE id=? AND reader=? AND sealed IS NOT NULL", retired, reader))) return null;
    const sealed = active || recoverable ? await this.play.seal(reader, token) : null;
    this.storage.transactionSync(() => {
      this.checkOpen(reader);
      if (requester && this.first("SELECT 1 FROM readers WHERE reader=? AND blocked>0", reader)) throw blocked();
      if (this.first("SELECT 1 FROM subscriptions WHERE id=? AND sealed IS NULL", id)) throw mismatch();
      if (retired && retired !== id) {
        this.sql.exec("INSERT OR REPLACE INTO subscriptions VALUES (?,?,NULL,?,0,0,0,0)", retired, reader, Date.now());
      }
      if (!sealed) {
        this.sql.exec("DELETE FROM subscriptions WHERE id=?", id);
        return;
      }
      this.sql.exec("INSERT OR REPLACE INTO subscriptions VALUES (?,?,?,?,?,?,?,?)",
        id, reader, sealed, Date.now(), expiresAt, Number(renewing), Number(recoverable), Number(!needsAck));
    });
    if (needsAck) {
      // Persist the verified receipt first. If acknowledgement fails, restore
      // or the next status request retries before granting access.
      await this.play.acknowledge(token, purchase);
      this.sql.exec("UPDATE subscriptions SET ack=1 WHERE id=? AND sealed IS NOT NULL", id);
    }
    return purchase;
  }

  async refresh(reader, now) {
    const rows = this.sql.exec("SELECT * FROM subscriptions WHERE reader=? AND sealed IS NOT NULL", reader).toArray();
    for (const row of rows) {
      if (row.ack && row.expires > now && row.checked + recheck > now) continue;
      if (row.recovery && row.checked + recheck > now) continue;
      try {
        await this.reconcile(await this.play.open(reader, row.sealed), reader);
      } catch (error) {
        if (error.code === "BLOCKED") throw error;
        // Never show a paywall or request another purchase when access is unknown.
        throw unavailable();
      }
    }
  }

  async execute(auth, action) {
    this.clean(Date.now());
    if (action.op === "notification") {
      await this.reconcile(action.token);
      return {ok:true};
    }
    const {reader, verified} = auth;
    const {admin, deletionProtected} = this.role(auth);
    if (removal.has(action.op)) {
      if (deletionProtected) throw protectedAccount();
      if (action.op === "protectDeletion") return {canDelete:true, accountId:reader};
      return this.storage.transactionSync(() => this.erase(reader, Date.now()));
    }
    this.checkOpen(reader);
    if (administration.has(action.op) && !admin) {
      throw new RequestError(403, "FORBIDDEN", "Administrator access required.");
    }
    const state = this.readerState(reader, Date.now());
    if (state.blocked && action.op !== "status") throw blocked();
    if (action.op === "create") {
      action.raw = generateCode();
      action.hash = await digest(action.raw);
    } else if (action.op === "redeem") {
      this.throttle(reader, "redeem");
      action.hash = await digest(action.code.toUpperCase().replace(/[\s-]/g, ""));
    } else if (action.op === "verify") {
      this.throttle(reader, "verify");
      const purchase = await this.reconcile(action.token, reader);
      if (purchase?.pending) throw new RequestError(409, "PURCHASE_PENDING", "Your purchase is pending.");
      if (!purchase?.active) throw new RequestError(409, "PURCHASE_INACTIVE", "This subscription is inactive.");
    }
    if (!admin && verified && !state.blocked) await this.refresh(reader, Date.now());
    return this.storage.transactionSync(() => {
      this.checkOpen(reader);
      const now = Date.now();
      const access = this.readerState(reader, now);
      if (access.blocked && action.op !== "status") throw blocked();
      let extra;
      if (moderation.has(action.op)) extra = this.moderate(reader, action, now);
      if (action.op === "create") extra = this.create(action, now);
      if (action.op === "revoke") {
        const revoked = this.sql.exec("UPDATE codes SET revoked=? WHERE id=? AND redeemed=0 AND revoked=0 RETURNING id", now, action.id);
        if (!revoked.toArray().length) throw noCode();
      }
      if (action.op === "redeem") {
        if (this.invite && action.hash === this.invite) {
          // A test invitation is reusable across verified accounts. It never
          // spends a gift, changes payment dates, or grants administration.
          if (!verified) throw invalidCode();
          this.sql.exec("INSERT OR REPLACE INTO testers(reader,invite) VALUES (?,?)", reader, this.invite);
        } else this.redeem(reader, action, now);
      }
      const tester = verified && (auth.tester === true || !!(this.invite &&
        this.first("SELECT 1 FROM testers WHERE reader=? AND invite=?", reader, this.invite)));
      const plan = {...this.plan(reader, admin, tester, verified, now), deletionProtected, ...access};
      const quota = this.daily(reader, plan.plus, now, action);
      if (access.blocked) return {...plan, ...quota, allowed:false, plus:false, remaining:0, billingReady:false};
      const report = ["admin","create","revoke"].includes(action.op) ? this.report(now) : null;
      return {...plan, ...quota, ...report, ...extra};
    });
  }

  async fetch(request) {
    try {
      const {auth, action} = await request.json();
      return Response.json(await this.execute(auth, action));
    } catch (error) {
      if (error instanceof RequestError) {
        return Response.json({code:error.code, error:error.message}, {status:error.status});
      }
      return Response.json({code:"UNAVAILABLE", error:"Membership is temporarily unavailable."}, {status:503});
    }
  }
}
