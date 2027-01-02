const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

const SESSION_DAYS = 7;
const ADMIN_SESSION_DAYS = 8;
const PBKDF2_ITERATIONS = 100000;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}

function cookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const part = raw.split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(name + "="));

  return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
}

function cookieHeader(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearCookie(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes, b =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

async function sha256(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );

  return Array.from(new Uint8Array(digest), b =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

// สร้างรหัสผ่านด้วย PBKDF2
async function passwordHash(password, saltHex) {
  let salt;

  if (saltHex) {
    if (!/^[0-9a-fA-F]{32}$/.test(saltHex)) {
      throw new Error("รูปแบบ password_salt ไม่ถูกต้อง");
    }

    salt = Uint8Array.from(
      saltHex.match(/.{2}/g),
      x => parseInt(x, 16)
    );
  } else {
    salt = crypto.getRandomValues(new Uint8Array(16));
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    key,
    256
  );

  const hex = value =>
    Array.from(new Uint8Array(value), b =>
      b.toString(16).padStart(2, "0")
    ).join("");

  return {
    salt: hex(salt),
    hash: hex(bits)
  };
}

function safeUser(row) {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    memberCode: row.member_code
  };
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function createSession(db, userId, role, days) {
  const token = randomToken();
  const tokenHash = await sha256(token);
  const expires = new Date(
    Date.now() + days * 86400000
  ).toISOString();

  await db.prepare(
    "INSERT INTO auth_sessions (token_hash, user_id, role, expires_at) VALUES (?, ?, ?, ?)"
  ).bind(
    tokenHash,
    userId,
    role,
    expires
  ).run();

  return token;
}

async function getSession(request, db, role) {
  const name = role === "admin"
    ? "ds_admin_session"
    : "ds_member_session";

  const token = cookie(request, name);

  if (!token) return null;

  const tokenHash = await sha256(token);

  const row = await db.prepare(
    `SELECT
      s.user_id,
      s.role,
      s.expires_at,
      u.id,
      u.email,
      u.username,
      u.member_code
    FROM auth_sessions s
    LEFT JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
      AND s.expires_at > ?
      AND s.role = ?`
  ).bind(
    tokenHash,
    new Date().toISOString(),
    role
  ).first();

  return row || null;
}

async function deleteSession(request, db, role) {
  const name = role === "admin"
    ? "ds_admin_session"
    : "ds_member_session";

  const token = cookie(request, name);

  if (token) {
    await db.prepare(
      "DELETE FROM auth_sessions WHERE token_hash = ?"
    ).bind(
      await sha256(token)
    ).run();
  }
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function newMemberCode() {
  return `${Math.floor(100000 + Math.random() * 900000)}_DTS`;
}

// Lucky Box tables are initialized safely on first use. This prevents the public
// storefront from silently hiding the box when the one-time SQL migration was missed.
let luckyBoxSchemaPromise = null;
async function ensureLuckyBoxSchema(db) {
  if (!luckyBoxSchemaPromise) {
    luckyBoxSchemaPromise = (async () => {
      const statements = [
        `CREATE TABLE IF NOT EXISTS lucky_boxes (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
          image_url TEXT NOT NULL DEFAULT '', price REAL NOT NULL CHECK (price >= 0),
          max_rounds INTEGER NOT NULL DEFAULT 1000 CHECK (max_rounds > 0),
          rounds_played INTEGER NOT NULL DEFAULT 0 CHECK (rounds_played >= 0),
          is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS lucky_box_prizes (
          id TEXT PRIMARY KEY, box_id TEXT NOT NULL, name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '',
          prize_type TEXT NOT NULL DEFAULT 'normal' CHECK (prize_type IN ('normal','compensation','grand')),
          draw_mode TEXT NOT NULL DEFAULT 'rate' CHECK (draw_mode IN ('rate','guaranteed')),
          total_quantity INTEGER NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
          remaining_quantity INTEGER NOT NULL DEFAULT 0 CHECK (remaining_quantity >= 0),
          rate_percent REAL NOT NULL DEFAULT 0 CHECK (rate_percent >= 0 AND rate_percent <= 100),
          guaranteed_round INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
          FOREIGN KEY (box_id) REFERENCES lucky_boxes(id) ON DELETE CASCADE,
          CHECK (remaining_quantity <= total_quantity),
          CHECK ((draw_mode = 'rate' AND guaranteed_round IS NULL) OR (draw_mode = 'guaranteed' AND guaranteed_round > 0))
        )`,
        `CREATE TABLE IF NOT EXISTS lucky_box_draws (
          id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, box_id TEXT NOT NULL,
          user_id TEXT NOT NULL, round_number INTEGER NOT NULL, prize_id TEXT,
          prize_name TEXT NOT NULL, prize_type TEXT NOT NULL, price REAL NOT NULL, created_at TEXT NOT NULL,
          FOREIGN KEY (box_id) REFERENCES lucky_boxes(id),
          FOREIGN KEY (user_id) REFERENCES users(id),
          FOREIGN KEY (prize_id) REFERENCES lucky_box_prizes(id), UNIQUE (box_id, round_number)
        )`,
        `CREATE INDEX IF NOT EXISTS idx_lucky_prizes_box ON lucky_box_prizes(box_id, sort_order)`,
        `CREATE INDEX IF NOT EXISTS idx_lucky_draws_user ON lucky_box_draws(user_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_lucky_draws_box ON lucky_box_draws(box_id, round_number DESC)`
      ];
      for (const sql of statements) await db.prepare(sql).run();
    })().catch(error => { luckyBoxSchemaPromise = null; throw error; });
  }
  return luckyBoxSchemaPromise;
}

async function api(request, env, url) {
  if (!env.DB) {
    return json({
      error: "ยังไม่ได้ตั้งค่า D1 binding ชื่อ DB"
    }, 503);
  }

  const db = env.DB;
  const path = url.pathname;
  const method = request.method.toUpperCase();
  if (path === "/api/lucky-box" || path === "/api/lucky-box/history" || path === "/api/lucky-box/draw" || path === "/api/admin/lucky-box" || path.startsWith("/api/admin/lucky-box/")) {
    await ensureLuckyBoxSchema(db);
  }

  // ตรวจสอบการเชื่อมต่อฐานข้อมูล
  if (path === "/api/health" && method === "GET") {
    const row = await db.prepare(
      "SELECT 1 AS ok"
    ).first();

    return json({
      ok: !!row,
      database: "doctorstore-db"
    });
  }

  // อ่านข้อมูลหน้าร้าน
  if (path === "/api/store" && method === "GET") {
    const rows = await db.prepare(
      "SELECT key, value FROM store_data WHERE key IN ('products','settings')"
    ).all();

    const data = {};

    for (const row of rows.results || []) {
      try {
        data[row.key] = JSON.parse(row.value);
      } catch {
        data[row.key] = null;
      }
    }

    return json({ data });
  }

  // Lucky Box public configuration and live stock.
  if (path === "/api/lucky-box" && method === "GET") {
    const box = await db.prepare("SELECT * FROM lucky_boxes ORDER BY is_active DESC, created_at DESC LIMIT 1").first();
    if (!box) return json({ box: null, prizes: [], remainingPrizes: 0 });
    const rows = await db.prepare("SELECT id,name,description,image_url,prize_type,draw_mode,total_quantity,remaining_quantity,rate_percent,guaranteed_round,sort_order FROM lucky_box_prizes WHERE box_id=? ORDER BY sort_order,id").bind(box.id).all();
    const prizes = rows.results || [];
    return json({ box: { id: box.id, name: box.name, description: box.description, imageUrl: box.image_url, price: Number(box.price), maxRounds: Number(box.max_rounds), roundsPlayed: Number(box.rounds_played), roundsRemaining: Math.max(0, Number(box.max_rounds)-Number(box.rounds_played)), isActive: !!box.is_active, status: box.is_active ? "open" : "closed" }, prizes, remainingPrizes: prizes.reduce((n,p)=>n+Number(p.remaining_quantity||0),0) });
  }

  // Server-only draw. D1 batch performs the counter allocation, wallet debit,
  // inventory decrement and history insert in one atomic transaction.
  if (path === "/api/lucky-box/draw" && method === "POST") {
    const session = await getSession(request, db, "member");
    if (!session?.id) return json({ error: "กรุณาเข้าสู่ระบบก่อนสุ่ม" }, 401);
    const body = await readBody(request);
    const boxId = String(body?.boxId || "");
    const requestId = String(body?.requestId || "");
    if (!boxId || !/^[A-Za-z0-9_-]{12,100}$/.test(requestId)) return json({ error: "คำขอสุ่มไม่ถูกต้อง" }, 400);
    const prior = await db.prepare("SELECT * FROM lucky_box_draws WHERE request_id=? AND user_id=?").bind(requestId, session.id).first();
    if (prior) return json({ ok: true, replay: true, draw: { id: prior.id, round: prior.round_number, prizeName: prior.prize_name, prizeType: prior.prize_type, price: Number(prior.price) } });

    // Retry on a concurrent global-counter claim. A request key prevents duplicate billing.
    for (let attempt=0; attempt<5; attempt++) {
      const box = await db.prepare("SELECT * FROM lucky_boxes WHERE id=?").bind(boxId).first();
      if (!box || !box.is_active) return json({ error: "กล่องสุ่มปิดให้บริการแล้ว" }, 409);
      const currentRound = Number(box.rounds_played);
      const nextRound = currentRound + 1;
      if (nextRound > Number(box.max_rounds)) return json({ error: "กล่องสุ่มครบจำนวนรอบแล้ว" }, 409);
      const prizesResult = await db.prepare("SELECT * FROM lucky_box_prizes WHERE box_id=? AND remaining_quantity>0 ORDER BY sort_order,id").bind(boxId).all();
      const available = prizesResult.results || [];
      if (!available.length) {
        await db.prepare("UPDATE lucky_boxes SET is_active=0,updated_at=? WHERE id=?").bind(new Date().toISOString(),boxId).run();
        return json({ error: "รางวัลหมดแล้ว กล่องสุ่มถูกปิดอัตโนมัติ" }, 409);
      }
      const due = available.filter(p => p.draw_mode === "guaranteed" && Number(p.guaranteed_round) === nextRound);
      if (due.length > 1) return json({ error: "ตั้งค่ารอบการันตีซ้ำกัน กรุณาให้แอดมินแก้ไข" }, 409);
      let selected = due[0] || null;
      if (!selected) {
        const candidates = available.filter(p => p.draw_mode === "rate" && Number(p.remaining_quantity)>0);
        const totalRate = candidates.reduce((n,p)=>n+Number(p.rate_percent),0);
        if (totalRate > 0) {
          const random = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 * 100;
          let cursor = 0;
          for (const prize of candidates) { cursor += Number(prize.rate_percent); if (random < cursor) { selected = prize; break; } }
        }

      }
      // If no weighted prize is selected, this round is a compensation/blank result.
      const prizeName = selected ? selected.name : "เกลือ";
      const prizeType = selected ? selected.prize_type : "salt";
      const drawId = crypto.randomUUID();
      const now = new Date().toISOString();
      const walletTxId = crypto.randomUUID();
      const hasPrizeGuard = selected ? " AND EXISTS (SELECT 1 FROM lucky_box_prizes WHERE id=? AND box_id=? AND remaining_quantity>0)" : "";
      const counterStmt = db.prepare(`UPDATE lucky_boxes SET rounds_played=rounds_played+1, updated_at=? WHERE id=? AND rounds_played=? AND is_active=1 AND rounds_played<max_rounds AND EXISTS (SELECT 1 FROM wallet_accounts WHERE user_id=? AND balance>=?)${hasPrizeGuard}`)
        .bind(...[now,boxId,currentRound,session.id,Number(box.price),...(selected?[selected.id,boxId]:[])]);
      const statements = [counterStmt,
        db.prepare("UPDATE wallet_accounts SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=? AND EXISTS (SELECT 1 FROM lucky_boxes WHERE id=? AND rounds_played=?)").bind(Number(box.price),now,session.id,Number(box.price),boxId,nextRound)
      ];
      if (selected) statements.push(db.prepare("UPDATE lucky_box_prizes SET remaining_quantity=remaining_quantity-1,updated_at=? WHERE id=? AND remaining_quantity>0 AND EXISTS (SELECT 1 FROM lucky_boxes WHERE id=? AND rounds_played=?)").bind(now,selected.id,boxId,nextRound));
      statements.push(db.prepare("INSERT INTO lucky_box_draws (id,request_id,box_id,user_id,round_number,prize_id,prize_name,prize_type,price,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM lucky_boxes WHERE id=? AND rounds_played=?)")
        .bind(drawId,requestId,boxId,session.id,nextRound,selected?.id||null,prizeName,prizeType,Number(box.price),now,boxId,nextRound));
      // Mirror every successful draw into the existing member orders history.
      // The draw UUID is reused as the order code so customers can copy one code to contact the shop.
      const drawOrder = {
        id: drawId,
        date: new Date(now).toLocaleString("th-TH"),
        items: [{ id: `lucky-box-${boxId}`, name: `${box.name} - ${prizeName}`, code: drawId, quantity: 1 }],
        total: Number(box.price),
        status: "สำเร็จ",
        kind: "lucky_box",
        drawRound: nextRound,
        prizeName,
        prizeType
      };
      statements.push(db.prepare("INSERT INTO orders (id,user_id,total,status,order_json,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM lucky_box_draws WHERE id=? AND request_id=?)")
        .bind(drawId,session.id,Number(box.price),"สำเร็จ",JSON.stringify(drawOrder),now,drawId,requestId));
      statements.push(db.prepare("INSERT INTO wallet_transactions (id,user_id,topup_id,amount,type,created_at) SELECT ?,?,NULL,?,'lucky_box',? WHERE EXISTS (SELECT 1 FROM lucky_box_draws WHERE id=? AND request_id=?)")
        .bind(walletTxId,session.id,-Number(box.price),now,drawId,requestId));
      const results = await db.batch(statements);
      if (Number(results?.[0]?.meta?.changes || 0) === 0) {
        const replay = await db.prepare("SELECT * FROM lucky_box_draws WHERE request_id=? AND user_id=?").bind(requestId,session.id).first();
        if (replay) return json({ ok:true,replay:true,draw:{id:replay.id,round:replay.round_number,prizeName:replay.prize_name,prizeType:replay.prize_type,price:Number(replay.price)} });
        const fresh = await db.prepare("SELECT rounds_played,is_active FROM lucky_boxes WHERE id=?").bind(boxId).first();
        if (!fresh?.is_active || Number(fresh?.rounds_played||0)>=Number(box.max_rounds)) return json({error:"กล่องสุ่มปิดหรือครบจำนวนรอบแล้ว"},409);
        continue;
      }
      const updated = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(session.id).first();
      const remaining = await db.prepare("SELECT COALESCE(SUM(remaining_quantity),0) AS n FROM lucky_box_prizes WHERE box_id=?").bind(boxId).first();
      const shouldClose = Number(remaining?.n||0)===0 || nextRound>=Number(box.max_rounds);
      if (shouldClose) await db.prepare("UPDATE lucky_boxes SET is_active=0,updated_at=? WHERE id=?").bind(new Date().toISOString(),boxId).run();
      return json({ ok:true, draw:{id:drawId,round:nextRound,prizeName,prizeType,price:Number(box.price)}, balance:Number(updated?.balance||0), remainingPrizes:Number(remaining?.n||0), closed:shouldClose },201);
    }
    return json({ error: "มีผู้เล่นกำลังสุ่มพร้อมกัน กรุณากดอีกครั้ง" }, 409);
  }

  // Member-visible Lucky Box draw history.
  if (path === "/api/lucky-box/history" && method === "GET") {
    const member = await getSession(request, db, "member");
    if (!member?.id) return json({ error: "กรุณาเข้าสู่ระบบเพื่อดูประวัติการสุ่ม" }, 401);
    const rows = await db.prepare("SELECT d.id,d.round_number,d.prize_name,d.prize_type,d.price,d.created_at,b.name AS box_name FROM lucky_box_draws d JOIN lucky_boxes b ON b.id=d.box_id WHERE d.user_id=? ORDER BY d.created_at DESC LIMIT 100").bind(member.id).all();
    return json({ draws: rows.results || [] });
  }

  // Admin Lucky Box management.
  if (path === "/api/admin/lucky-box" && method === "GET") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" },401);
    const boxes = await db.prepare("SELECT * FROM lucky_boxes ORDER BY created_at DESC").all();
    const result = [];
    for (const box of boxes.results || []) {
      const prizes = await db.prepare("SELECT * FROM lucky_box_prizes WHERE box_id=? ORDER BY sort_order,id").bind(box.id).all();
      result.push({ ...box, prizes: prizes.results || [] });
    }
    const url = new URL(request.url);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)));
    const limit = Math.min(30, Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 30))));
    const countRow = await db.prepare("SELECT COUNT(*) AS total FROM lucky_box_draws").first();
    const total = Number(countRow?.total || 0), offset = (page - 1) * limit;
    const draws = await db.prepare("SELECT d.*,u.username,u.member_code FROM lucky_box_draws d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT ? OFFSET ?").bind(limit, offset).all();
    return json({ boxes: result, draws: draws.results || [], pagination: { page, limit, count: total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  }
  const luckyBoxDelete = path.match(/^\/api\/admin\/lucky-box\/([A-Za-z0-9_-]+)$/);
  if (luckyBoxDelete && method === "DELETE") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" },401);
    const id = decodeURIComponent(luckyBoxDelete[1]);
    const used = await db.prepare("SELECT COUNT(*) AS n FROM lucky_box_draws WHERE box_id=?").bind(id).first();
    if (Number(used?.n||0)>0) return json({error:"กล่องนี้มีประวัติการสุ่มแล้ว จึงลบไม่ได้เพื่อรักษาประวัติการเงินและรางวัล กรุณาปิดกล่องแทน"},409);
    await db.prepare("DELETE FROM lucky_boxes WHERE id=?").bind(id).run();
    return json({ok:true});
  }

  if (path === "/api/admin/lucky-box" && method === "PUT") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" },401);
    const body = await readBody(request);
    const box = body?.box;
    if (!box || !String(box.name||"").trim() || !Number.isFinite(Number(box.price)) || Number(box.price)<0 || !Number.isInteger(Number(box.maxRounds)) || Number(box.maxRounds)<1 || !Array.isArray(box.prizes)) return json({error:"ข้อมูลกล่องสุ่มไม่ถูกต้อง"},400);
    const id = String(box.id || crypto.randomUUID());
    const old = await db.prepare("SELECT rounds_played FROM lucky_boxes WHERE id=?").bind(id).first();
    const played = Number(old?.rounds_played||0);
    if (Number(box.maxRounds)<played) return json({error:"จำนวนรอบสูงสุดต้องไม่น้อยกว่ารอบที่สุ่มไปแล้ว"},400);
    const now = new Date().toISOString();
    const prizes = box.prizes;
    const seen = new Set();
    const totalPrizeQuantity = prizes.reduce((sum,p)=>sum+Number(p.quantity||0),0);
    if (box.isActive && totalPrizeQuantity < 1) return json({error:"เพิ่มรางวัลอย่างน้อย 1 ชิ้นก่อนเปิดกล่องสุ่ม"},400);
    if (totalPrizeQuantity > Number(box.maxRounds)) return json({error:"จำนวนรางวัลรวมต้องไม่เกินจำนวนรอบสูงสุด"},400);
    const totalRate = prizes.filter(p=>p.mode==="rate").reduce((sum,p)=>sum+Number(p.ratePercent||0),0);
    if (totalRate > 100.000001) return json({error:"ผลรวมเรตรางวัลแบบสุ่มต้องไม่เกิน 100%"},400);
    for (const p of prizes) {
      if (!String(p.name||"").trim() || !Number.isInteger(Number(p.quantity)) || Number(p.quantity)<0 || !["normal","compensation","grand"].includes(p.type) || !["rate","guaranteed"].includes(p.mode) || !Number.isFinite(Number(p.ratePercent||0)) || Number(p.ratePercent||0)<0 || Number(p.ratePercent||0)>100 || (p.mode==="guaranteed" && (Number(p.quantity)!==1 || Number(p.ratePercent||0)!==0))) return json({error:"ข้อมูลรางวัลไม่ถูกต้อง (เปอร์เซ็นต์ต้องอยู่ระหว่าง 0–100 และรางวัลการันตีต้องมีจำนวน 1 ชิ้นต่อรอบ)"},400);
      if (p.mode==="guaranteed") {
        const round=Number(p.guaranteedRound);
        if (Number(p.quantity)<1 || !Number.isInteger(round) || round<=played || round>Number(box.maxRounds)) return json({error:`รอบการันตีของ ${p.name} ต้องมากกว่ารอบปัจจุบัน (${played}) และไม่เกินรอบสูงสุด`},400);
        if (seen.has(round)) return json({error:"ห้ามกำหนดรางวัลการันตีมากกว่า 1 รายการในรอบเดียวกัน"},400);
        seen.add(round);
      }
    }
    if (box.isActive) await db.prepare("UPDATE lucky_boxes SET is_active=0,updated_at=? WHERE id<>?").bind(now,id).run();
    await db.prepare("INSERT INTO lucky_boxes (id,name,description,image_url,price,max_rounds,rounds_played,is_active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,image_url=excluded.image_url,price=excluded.price,max_rounds=excluded.max_rounds,is_active=excluded.is_active,updated_at=excluded.updated_at")
      .bind(id,String(box.name).trim(),String(box.description||""),String(box.imageUrl||""),Number(box.price),Number(box.maxRounds),played,box.isActive?1:0,now,now).run();
    const existing = await db.prepare("SELECT id,remaining_quantity,total_quantity FROM lucky_box_prizes WHERE box_id=?").bind(id).all();
    const oldMap = new Map((existing.results||[]).map(p=>[p.id,p]));
    const incomingIds = new Set(prizes.filter(p=>p.id).map(p=>String(p.id)));
    for (const oldPrize of oldMap.values()) {
      if (!incomingIds.has(String(oldPrize.id)) && Number(oldPrize.total_quantity)!==Number(oldPrize.remaining_quantity)) return json({error:"ไม่สามารถลบรางวัลที่เคยออกไปแล้วได้ กรุณาคงรายการไว้และปรับจำนวนคงเหลือเป็น 0 แทน"},409);
    }
    for (let i=0;i<prizes.length;i++) {
      const p=prizes[i], pid=String(p.id||crypto.randomUUID()), previous=oldMap.get(pid);
      const oldTotal=Number(previous?.total_quantity||0), oldRemaining=Number(previous?.remaining_quantity||0);
      const newTotal=Number(p.quantity), consumed=Math.max(0,oldTotal-oldRemaining);
      if (previous && newTotal<consumed) return json({error:`จำนวนรวมของ ${p.name} น้อยกว่าจำนวนที่ออกไปแล้ว`},400);
      const remaining=previous?Math.max(0,newTotal-consumed):newTotal;
      await db.prepare("INSERT INTO lucky_box_prizes (id,box_id,name,description,image_url,prize_type,draw_mode,total_quantity,remaining_quantity,rate_percent,guaranteed_round,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,image_url=excluded.image_url,prize_type=excluded.prize_type,draw_mode=excluded.draw_mode,total_quantity=excluded.total_quantity,remaining_quantity=excluded.remaining_quantity,rate_percent=excluded.rate_percent,guaranteed_round=excluded.guaranteed_round,sort_order=excluded.sort_order,updated_at=excluded.updated_at")
        .bind(pid,id,String(p.name).trim(),String(p.description||""),String(p.imageUrl||""),p.type,p.mode,newTotal,remaining,Number(p.ratePercent||0),p.mode==="guaranteed"?Number(p.guaranteedRound):null,i,now,now).run();
      oldMap.delete(pid);
    }
    for (const removed of oldMap.values()) {
      if (Number(removed.total_quantity)!==Number(removed.remaining_quantity)) return json({error:"ไม่สามารถลบรางวัลที่เคยออกไปแล้วได้ กรุณาปรับจำนวนคงเหลือเป็น 0 แทน"},409);
      await db.prepare("DELETE FROM lucky_box_prizes WHERE id=?").bind(removed.id).run();
    }
    return json({ok:true,id});
  }

  // สมัครสมาชิก
  if (path === "/api/auth/register" && method === "POST") {
    const body = await readBody(request);

    if (!body) {
      return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
    }

    const email = String(body.email || "")
      .trim()
      .toLowerCase();

    const username = String(body.username || "")
      .trim();

    const password = String(body.password || "");

    if (!username || username.length > 30) {
      return json({
        error: "ชื่อผู้ใช้ต้องมี 1-30 ตัวอักษร"
      }, 400);
    }

    if (!/^[A-Za-z0-9_.-]+$/.test(username)) {
      return json({
        error: "ชื่อผู้ใช้ใช้ภาษาอังกฤษ ตัวเลข และ . _ - เท่านั้น"
      }, 400);
    }

    if (!validEmail(email)) {
      return json({
        error: "กรุณากรอกอีเมลให้ถูกต้อง"
      }, 400);
    }

    if (password.length < 6) {
      return json({
        error: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"
      }, 400);
    }

    const exists = await db.prepare(
      "SELECT id FROM users WHERE email = ? OR username = ?"
    ).bind(
      email,
      username
    ).first();

    if (exists) {
      return json({
        error: "อีเมลหรือชื่อผู้ใช้นี้มีบัญชีแล้ว"
      }, 409);
    }

    const id = crypto.randomUUID();

    const credentials = await passwordHash(password);

    let memberCode = newMemberCode();

    for (let i = 0; i < 8; i++) {
      const used = await db.prepare(
        "SELECT id FROM users WHERE member_code = ?"
      ).bind(memberCode).first();

      if (!used) break;

      memberCode = newMemberCode();
    }

    await db.prepare(
      `INSERT INTO users
      (id, email, username, member_code, password_hash, password_salt, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      email,
      username,
      memberCode,
      credentials.hash,
      credentials.salt,
      new Date().toISOString()
    ).run();

    const token = await createSession(
      db,
      id,
      "member",
      SESSION_DAYS
    );

    const user = {
      id,
      email,
      username,
      memberCode
    };

    return json(
      { user },
      201,
      {
        "set-cookie": cookieHeader(
          "ds_member_session",
          token,
          SESSION_DAYS * 86400
        )
      }
    );
  }

  // เข้าสู่ระบบ
  if (path === "/api/auth/login" && method === "POST") {
    const body = await readBody(request);

    if (!body) {
      return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
    }

    const identifier = String(
      body.email || body.identifier || body.username || ""
    ).trim().toLowerCase();

    const password = String(body.password || "");

    if (!identifier || !password) {
      return json({
        error: "กรุณากรอกชื่อผู้ใช้หรืออีเมล และรหัสผ่าน"
      }, 400);
    }

    const row = await db.prepare(
      "SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?"
    ).bind(
      identifier,
      identifier
    ).first();

    if (!row) {
      return json({
        error: "ชื่อผู้ใช้/อีเมล หรือรหัสผ่านไม่ถูกต้อง"
      }, 401);
    }

    const candidate = await passwordHash(
      password,
      row.password_salt
    );

    if (candidate.hash !== row.password_hash) {
      return json({
        error: "ชื่อผู้ใช้/อีเมล หรือรหัสผ่านไม่ถูกต้อง"
      }, 401);
    }

    const token = await createSession(
      db,
      row.id,
      "member",
      SESSION_DAYS
    );

    return json(
      { user: safeUser(row) },
      200,
      {
        "set-cookie": cookieHeader(
          "ds_member_session",
          token,
          SESSION_DAYS * 86400
        )
      }
    );
  }

  // เปลี่ยนรหัสผ่านสมาชิกผ่าน D1 เท่านั้น
  if (path === "/api/auth/password" && method === "POST") {
    const member = await getSession(request, db, "member");
    if (!member?.id) return json({ error: "กรุณาเข้าสู่ระบบสมาชิก" }, 401);
    const body = await readBody(request);
    const currentPassword = String(body?.currentPassword || "");
    const newPassword = String(body?.newPassword || "");
    if (newPassword.length < 6) return json({ error: "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร" }, 400);
    const row = await db.prepare("SELECT password_hash, password_salt FROM users WHERE id=?").bind(member.id).first();
    if (!row) return json({ error: "ไม่พบบัญชีสมาชิก" }, 404);
    const current = await passwordHash(currentPassword, row.password_salt);
    if (current.hash !== row.password_hash) return json({ error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" }, 401);
    const next = await passwordHash(newPassword);
    await db.prepare("UPDATE users SET password_hash=?, password_salt=? WHERE id=?")
      .bind(next.hash, next.salt, member.id).run();
    return json({ ok: true });
  }

  // ตรวจสอบสถานะสมาชิก
  if (path === "/api/auth/me" && method === "GET") {
    const session = await getSession(
      request,
      db,
      "member"
    );

    return json({
      user: session?.id ? safeUser(session) : null
    });
  }

  // ออกจากระบบสมาชิก
  if (path === "/api/auth/logout" && method === "POST") {
    await deleteSession(request, db, "member");

    return json(
      { ok: true },
      200,
      {
        "set-cookie": clearCookie("ds_member_session")
      }
    );
  }


  // Read and save the signed-in member's profile image in D1.
  if (path === "/api/profile/avatar" && (method === "GET" || method === "PUT")) {
    const member = await getSession(request, db, "member");
    if (!member?.id) return json({ error: "กรุณาเข้าสู่ระบบก่อนจัดการรูปโปรไฟล์" }, 401);
    const key = `avatar:${member.id}`;
    if (method === "GET") {
      const row = await db.prepare("SELECT value FROM store_data WHERE key=?").bind(key).first();
      return json({ avatar: row?.value || "" });
    }
    const body = await readBody(request);
    const avatar = String(body?.avatar || "");
    if (!avatar) {
      await db.prepare("DELETE FROM store_data WHERE key=?").bind(key).run();
      return json({ ok: true, avatar: "" });
    }
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar) || avatar.length > 500000) {
      return json({ error: "รูปภาพไม่ถูกต้องหรือมีขนาดใหญ่เกินไป กรุณาเลือกรูปใหม่" }, 400);
    }
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO store_data (key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
      .bind(key, avatar, now).run();
    return json({ ok: true, avatar });
  }

  // ดูประวัติคำสั่งซื้อ
  if (path === "/api/orders" && method === "GET") {
    const session = await getSession(
      request,
      db,
      "member"
    );

    if (!session?.id) {
      return json({
        error: "กรุณาเข้าสู่ระบบก่อนดูประวัติการสั่งซื้อ"
      }, 401);
    }

    const totalRow = await db.prepare(
      "SELECT COUNT(*) AS total FROM orders WHERE user_id = ?"
    ).bind(session.id).first();
    const total = Number(totalRow?.total || 0);
    const url = new URL(request.url);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)));
    const limit = Math.min(30, Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 30))));
    const offset = (page - 1) * limit;
    const rows = await db.prepare(
      "SELECT order_json FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?"
    ).bind(session.id, limit, offset).all();

    const orders = (rows.results || [])
      .map(row => {
        try { return JSON.parse(row.order_json); } catch { return null; }
      })
      .filter(Boolean);

    return json({ orders, pagination: { page, limit, count: total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  }

  // บันทึกคำสั่งซื้อและตัดเครดิตจาก D1
  if (path === "/api/orders" && method === "POST") {
    const session = await getSession(request, db, "member");
    if (!session?.id) return json({ error: "กรุณาเข้าสู่ระบบก่อนสั่งซื้อ" }, 401);
    const body = await readBody(request);
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return json({ error: "ไม่พบรายการสินค้า" }, 400);
    }

    const productsRow = await db.prepare("SELECT value FROM store_data WHERE key='products'").first();
    let products = [];
    try { products = JSON.parse(productsRow?.value || "[]"); } catch {}
    if (!Array.isArray(products)) return json({ error: "ข้อมูลสินค้าในร้านไม่ถูกต้อง" }, 500);

    const normalizedItems = [];
    for (const requested of body.items) {
      const product = products.find(p => String(p.id) === String(requested.id));
      if (!product) return json({ error: "ไม่พบสินค้าที่เลือก กรุณารีเฟรชหน้าเว็บ" }, 404);
      if (Number(product.stock || 0) < 1) return json({ error: `สินค้า ${product.name || ""} หมดแล้ว` }, 409);
      normalizedItems.push({ id: product.id, name: product.name, price: Number(product.price || 0) });
    }
    const total = normalizedItems.reduce((sum, item) => sum + item.price, 0);
    if (!Number.isFinite(total) || total <= 0) return json({ error: "ยอดคำสั่งซื้อไม่ถูกต้อง" }, 400);

    const wallet = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(session.id).first();
    if (Number(wallet?.balance || 0) < total) return json({ error: "เครดิตไม่เพียงพอ กรุณาเติมเครดิตก่อนสั่งซื้อ" }, 400);

    // Compare-and-swap ป้องกันการแก้สต็อกจากข้อมูลเก่าระหว่างสั่งซื้อ
    const nextProducts = products.map(p => {
      const count = normalizedItems.filter(i => String(i.id) === String(p.id)).length;
      return count ? { ...p, stock: Math.max(0, Number(p.stock || 0) - count) } : p;
    });
    const order = {
      id: crypto.randomUUID(),
      date: new Date().toLocaleString("th-TH"),
      items: normalizedItems,
      total,
      status: "รอดำเนินการ"
    };
    const now = new Date().toISOString();
    const debit = await db.prepare(
      "UPDATE wallet_accounts SET balance=balance-?, updated_at=? WHERE user_id=? AND balance>=?"
    ).bind(total, now, session.id, total).run();
    if (!debit.meta?.changes) return json({ error: "เครดิตไม่เพียงพอ หรือยอดเครดิตมีการเปลี่ยนแปลง กรุณาลองใหม่" }, 409);

    const stockUpdate = await db.prepare(
      "UPDATE store_data SET value=?, updated_at=? WHERE key='products' AND value=?"
    ).bind(JSON.stringify(nextProducts), now, productsRow?.value || "[]").run();
    if (!stockUpdate.meta?.changes) {
      await db.prepare("UPDATE wallet_accounts SET balance=balance+?, updated_at=? WHERE user_id=?")
        .bind(total, new Date().toISOString(), session.id).run();
      return json({ error: "สต็อกสินค้ามีการเปลี่ยนแปลง กรุณารีเฟรชแล้วลองใหม่" }, 409);
    }

    try {
      await db.prepare(
        "INSERT INTO orders (id,user_id,total,status,order_json,created_at) VALUES (?,?,?,?,?,?)"
      ).bind(order.id, session.id, total, order.status, JSON.stringify(order), now).run();
    } catch (error) {
      await db.batch([
        db.prepare("UPDATE wallet_accounts SET balance=balance+?, updated_at=? WHERE user_id=?").bind(total, new Date().toISOString(), session.id),
        db.prepare("UPDATE store_data SET value=?, updated_at=? WHERE key='products'").bind(productsRow?.value || "[]", new Date().toISOString())
      ]);
      return json({ error: "บันทึกคำสั่งซื้อไม่สำเร็จ ระบบคืนเครดิตให้แล้ว กรุณาลองใหม่" }, 500);
    }
    const updatedWallet = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(session.id).first();
    return json({ ok: true, order, balance: Number(updatedWallet?.balance || 0) }, 201);
  }


  // List all registered members and their D1 wallet balances.
  if (path === "/api/admin/members" && method === "GET") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const rows = await db.prepare(`
      SELECT u.id,u.username,u.email,u.member_code,u.created_at,
             COALESCE(w.balance,0) AS balance
      FROM users u LEFT JOIN wallet_accounts w ON w.user_id=u.id
      ORDER BY u.created_at DESC LIMIT 1000
    `).all();
    const members = (rows.results || []).map(row => ({
      id: row.id, username: row.username, email: row.email,
      memberCode: row.member_code, createdAt: row.created_at,
      balance: Number(row.balance || 0)
    }));
    return json({
      members, total: members.length,
      totalCredits: members.reduce((sum, m) => sum + m.balance, 0)
    });
  }

  // Atomically adjust a member wallet balance in D1.
  if (path === "/api/admin/members/credit" && method === "POST") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const body = await readBody(request);
    const userId = String(body?.userId || "");
    const delta = Number(body?.delta);
    if (!userId || !Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000000) {
      return json({ error: "ข้อมูลการปรับเครดิตไม่ถูกต้อง" }, 400);
    }
    const user = await db.prepare("SELECT id,username,email,member_code FROM users WHERE id=?").bind(userId).first();
    if (!user) return json({ error: "ไม่พบสมาชิกที่เลือก" }, 404);
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO wallet_accounts (user_id,balance,updated_at)
      VALUES (?,MAX(0,?),?)
      ON CONFLICT(user_id) DO UPDATE SET balance=MAX(0,wallet_accounts.balance+?), updated_at=excluded.updated_at`)
      .bind(userId, delta, now, delta).run();
    const wallet = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(userId).first();
    return json({
      ok: true,
      member: { id:user.id, username:user.username, email:user.email, memberCode:user.member_code },
      balance: Number(wallet?.balance || 0)
    });
  }

  // รายการคำสั่งซื้อทั้งหมดสำหรับแอดมิน (อ่านจาก D1 และผูกข้อมูลสมาชิก)
  if (path === "/api/admin/orders" && method === "GET") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const url = new URL(request.url);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)));
    const limit = Math.min(30, Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 30))));
    const code = String(url.searchParams.get("code") || "").trim().slice(0, 128);
    const offset = (page - 1) * limit;
    const baseQuery = `
      SELECT o.id AS db_id, o.user_id, o.total, o.status, o.order_json, o.created_at,
             u.username, u.email, u.member_code
      FROM orders o LEFT JOIN users u ON u.id=o.user_id
    `;
    const rows = code
      ? await db.prepare(`${baseQuery}
          WHERE LOWER(CAST(o.id AS TEXT)) = LOWER(?)
             OR LOWER(COALESCE(json_extract(o.order_json, '$.id'), '')) = LOWER(?)
          ORDER BY o.created_at DESC LIMIT ?`
        ).bind(code, code, limit).all()
      : await db.prepare(`${baseQuery}
          ORDER BY o.created_at DESC LIMIT ? OFFSET ?`
        ).bind(limit, offset).all();
    const orders = (rows.results || []).map(row => {
      let order = {};
      try { order = JSON.parse(row.order_json || "{}"); } catch {}
      return {
        ...order,
        dbId: row.db_id,
        id: order.id || row.db_id,
        total: Number(row.total ?? order.total ?? 0),
        status: (String(row.status || order.status || "รอดำเนินการ").includes("รอดำเนินการ") ? "รอดำเนินการ" : (row.status || order.status || "รอดำเนินการ")),
        date: order.date || row.created_at,
        member: row.username || row.email || row.user_id,
        memberCode: row.member_code || ""
      };
    });
    return json({ orders });
  }

  // เปลี่ยนสถานะคำสั่งซื้อโดยแอดมิน
  const adminOrderStatus = path.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (adminOrderStatus && method === "POST") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const orderDbId = decodeURIComponent(adminOrderStatus[1]);
    const body = await readBody(request);
    const allowedStatuses = new Set(["รอดำเนินการ", "กำลังตรวจสอบ", "สำเร็จ", "ยกเลิก"]);
    const status = String(body?.status || "");
    if (!allowedStatuses.has(status)) return json({ error: "สถานะคำสั่งซื้อไม่ถูกต้อง" }, 400);
    const row = await db.prepare("SELECT order_json FROM orders WHERE id=?").bind(orderDbId).first();
    if (!row) return json({ error: "ไม่พบคำสั่งซื้อ" }, 404);
    let order = {};
    try { order = JSON.parse(row.order_json || "{}"); } catch {}
    order.status = status;
    const result = await db.prepare("UPDATE orders SET status=?, order_json=? WHERE id=?")
      .bind(status, JSON.stringify(order), orderDbId).run();
    if (!result.meta?.changes) return json({ error: "ไม่สามารถอัปเดตสถานะคำสั่งซื้อได้" }, 500);
    return json({ ok: true, status });
  }

  // ข้อมูลกระเป๋าเงินและประวัติเติมเงินของสมาชิก (อ่านจาก D1 เท่านั้น)
  if (path === "/api/wallet" && method === "GET") {
    const member = await getSession(request, db, "member");
    if (!member?.id) return json({ error: "กรุณาเข้าสู่ระบบสมาชิก" }, 401);
    const wallet = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(member.id).first();
    const rows = await db.prepare(
      "SELECT id, amount, amount_in_slip, method, status, reason, file_name, created_at, verified_at, trans_ref FROM topup_payments WHERE user_id=? ORDER BY created_at DESC LIMIT 100"
    ).bind(member.id).all();
    const topups = (rows.results || []).map(x => ({
      id: x.id, amount: x.amount, amountInSlip: x.amount_in_slip, method: x.method, status: x.status,
      reason: x.reason || "", fileName: x.file_name || "", date: x.created_at,
      verifiedAt: x.verified_at || null, transRef: x.trans_ref || null
    }));
    return json({ balance: Number(wallet?.balance || 0), topups });
  }

  // ส่งสลิปธนาคาร: ตรวจด้วย EasySlip และเติมเครดิตใน D1 เมื่อผ่านทุกเงื่อนไขเท่านั้น
  if (path === "/api/topups" && method === "POST") {
    const member = await getSession(request, db, "member");
    if (!member?.id) return json({ error: "กรุณาเข้าสู่ระบบสมาชิกก่อนเติมเงิน" }, 401);
    let form;
    try { form = await request.formData(); } catch { return json({ error: "ข้อมูลอัปโหลดไม่ถูกต้อง" }, 400); }
    const image = form.get("image");
    if (!image || typeof image.arrayBuffer !== "function") return json({ error: "กรุณาแนบรูปสลิป" }, 400);
    if (image.size < 1 || image.size > 4 * 1024 * 1024) return json({ error: "รูปสลิปต้องมีขนาดไม่เกิน 4 MB" }, 413);
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
    if (!allowedTypes.has(image.type)) return json({ error: "รองรับไฟล์ JPG, PNG, GIF และ WebP เท่านั้น" }, 415);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const verifyForm = new FormData();
    verifyForm.set("image", image, image.name || "slip-image");
    verifyForm.set("matchAccount", "true");
    verifyForm.set("checkDuplicate", "true");
    verifyForm.set("remark", `DoctorStore topup ${id}`);

    let apiResult = null;
    let apiFailure = "";
    if (!env.EASYSLIP_API_KEY) {
      apiFailure = "ระบบตรวจสลิป EasySlip ยังไม่ได้ตั้งค่า API Key กรุณาติดต่อแอดมิน";
    } else {
      try {
        const response = await fetch("https://api.easyslip.com/v2/verify/bank", {
          method: "POST",
          headers: { "Authorization": `Bearer ${env.EASYSLIP_API_KEY}` },
          body: verifyForm,
          signal: AbortSignal.timeout(15000)
        });
        apiResult = await response.json().catch(() => null);
        if (!response.ok || apiResult?.success !== true) {
          const rawMessage = apiResult?.error?.message || apiResult?.message || apiResult?.error || `EasySlip ตอบกลับ HTTP ${response.status}`;
          const apiMessage = (typeof rawMessage === "string" ? rawMessage : JSON.stringify(rawMessage)).slice(0, 220);
          apiFailure = `EasySlip ตรวจสอบไม่สำเร็จ: ${apiMessage}`;
        }
      } catch (error) {
        apiFailure = `เชื่อมต่อ EasySlip ไม่สำเร็จ: ${String(error?.name === "TimeoutError" ? "หมดเวลารอการตอบกลับ" : (error?.message || "เครือข่ายขัดข้อง")).slice(0, 180)}`;
      }
    }

    const data = apiResult?.data || {};
    const rawSlip = data.rawSlip || data.raw_slip || {};
    const transRef = String(data.transRef || rawSlip.transRef || "").trim();
    const matchedAccount = data.matchedAccount || null;
    const amountInSlip = Number(data.amountInSlip ?? rawSlip.amount?.amount ?? rawSlip.amount ?? NaN);
    const amountValid = Number.isFinite(amountInSlip) && amountInSlip > 0 && amountInSlip <= 50000;
    const amount = amountValid ? Math.round(amountInSlip * 100) / 100 : 0;
    const duplicate = data.isDuplicate;

    // Compare the detected recipient with the shop's configured account name when the API returns it.
    const settingsRow = await db.prepare("SELECT value FROM store_data WHERE key='settings'").first();
    let shopSettings = {};
    try { shopSettings = JSON.parse(settingsRow?.value || "{}"); } catch {}
    const expectedAccountName = String(shopSettings.accountName || "").trim();
    const receiverName = String(
      data.receiver?.account?.nameTh || data.receiver?.account?.nameEn || data.receiver?.account?.name || data.receiver?.nameTh || data.receiver?.nameEn || data.receiver?.name ||
      rawSlip.receiver?.account?.nameTh || rawSlip.receiver?.account?.nameEn || rawSlip.receiver?.account?.name || rawSlip.receiver?.name ||
      data.receiverName || data.receiver?.accountName || rawSlip.receiverName || rawSlip.receiver?.accountName || ""
    ).trim();
    const normalizeAccountName = value => String(value || "").toLowerCase()
      .replace(/^(นาย|นางสาว|นาง|น\.ส\.|mr\.?|mrs\.?|ms\.?)/i, "")
      .replace(/[\s.\-_,]/g, "");
    const expectedNorm = normalizeAccountName(expectedAccountName);
    const detectedNames = [matchedAccount?.nameTh, matchedAccount?.nameEn, receiverName].filter(Boolean);
    const detectedNorms = detectedNames.map(normalizeAccountName).filter(Boolean);
    const configuredName = expectedNorm && !/ยังไม่ระบุ|ตั้งค่าได้|พร้อมเพย์|บัญชีร้านค้า/.test(expectedAccountName);
    const accountNameMismatch = !!(configuredName && (!detectedNorms.length || !detectedNorms.includes(expectedNorm)));
    const accountMatched = !!matchedAccount && !accountNameMismatch;
    const passed = !apiFailure && apiResult?.success === true && duplicate === false && amountValid && accountMatched && !!transRef;


    if (passed) {
      try {
        await db.batch([
          db.prepare(`INSERT INTO topup_payments
            (id,user_id,amount,method,status,trans_ref,amount_in_slip,receiver_name,receiver_bank,reason,file_name,created_at,verified_at)
            VALUES (?,?,?,'other','อนุมัติแล้ว',?,?,?,?,?,?,?,?)`)
            .bind(id, member.id, amount, transRef, amountInSlip,
              matchedAccount.nameTh || matchedAccount.nameEn || null,
              matchedAccount.bank?.nameTh || matchedAccount.bank?.nameEn || null,
              null, String(image.name || "slip-image").slice(0,180), now, now),
          db.prepare(`INSERT INTO wallet_accounts (user_id,balance,updated_at) VALUES (?,?,?)
            ON CONFLICT(user_id) DO UPDATE SET balance=wallet_accounts.balance+excluded.balance, updated_at=excluded.updated_at`)
            .bind(member.id, amount, now),
          db.prepare(`INSERT INTO wallet_transactions (id,user_id,topup_id,amount,type,created_at)
            VALUES (?,?,?,?,'topup',?)`).bind(crypto.randomUUID(), member.id, id, amount, now)
        ]);
        const wallet = await db.prepare("SELECT balance FROM wallet_accounts WHERE user_id=?").bind(member.id).first();
        return json({ ok: true, status: "อนุมัติแล้ว", credited: true, amount, balance: Number(wallet?.balance || 0), message: `ตรวจสอบสลิปผ่าน พบยอดโอน ${amount.toLocaleString("th-TH")} บาท และเติมเครดิตเรียบร้อยแล้ว` }, 201);
      } catch (error) {
        // A database UNIQUE conflict is the final duplicate guard, even if EasySlip missed it.
        if (/UNIQUE|constraint/i.test(String(error?.message || error))) {
          const duplicateReason = "ตรวจพบสลิปซ้ำ: เลขอ้างอิงธุรกรรมนี้ถูกบันทึกไว้แล้ว ไม่เติมเครดิต";
          try {
            await db.prepare(`INSERT INTO topup_payments
              (id,user_id,amount,method,status,trans_ref,amount_in_slip,receiver_name,receiver_bank,reason,file_name,created_at,verified_at)
              VALUES (?,?,?,'other','ปฏิเสธ',NULL,?,?,?,?,?,?,?)`)
              .bind(id, member.id, amount, Number.isFinite(amountInSlip) ? amountInSlip : null,
                receiverName || matchedAccount?.nameTh || matchedAccount?.nameEn || null,
                matchedAccount?.bank?.nameTh || matchedAccount?.bank?.nameEn || null,
                duplicateReason, String(image.name || "slip-image").slice(0,180), now, now).run();
          } catch (saveError) { console.error("Could not save duplicate top-up:", saveError); }
          return json({ ok: true, status: "ปฏิเสธ", credited: false, reason: duplicateReason, message: duplicateReason }, 202);
        }
        throw error;
      }
    }

    // ผลไม่ครบทุกเงื่อนไขหรือ API ขัดข้อง: เก็บเป็นรายการรอตรวจสอบ โดยไม่เพิ่มเครดิต
    let reason = duplicate === true ? "ตรวจพบสลิปซ้ำ: เลขอ้างอิงธุรกรรมนี้เคยถูกใช้แล้ว ไม่เติมเครดิต" : apiFailure;
    if (!reason) {
      if (duplicate === true) reason = "ตรวจพบสลิปซ้ำ: เลขอ้างอิงธุรกรรมนี้เคยถูกใช้แล้ว ไม่เติมเครดิต";
      else if (!amountValid) reason = "ไม่สามารถอ่านยอดเงินจากสลิปได้ หรือยอดเงินเกิน 50,000 บาท ไม่เติมเครดิต";
      else if (accountNameMismatch) reason = `ชื่อบัญชีผู้รับไม่ตรง: ตั้งค่าบัญชีร้านเป็น “${expectedAccountName}” แต่ตรวจพบ “${receiverName || matchedAccount?.nameTh || matchedAccount?.nameEn || "ไม่ทราบชื่อ"}”`;
      else if (!matchedAccount) reason = `ไม่พบชื่อบัญชีผู้รับที่ตรงกับบัญชีร้าน${expectedAccountName ? ` (${expectedAccountName})` : ""}`;
      else if (!transRef) reason = "ไม่พบเลขอ้างอิงธุรกรรมในสลิป";
      else reason = "ผลตรวจสอบสลิปไม่ผ่านเงื่อนไขอัตโนมัติ กรุณาให้แอดมินตรวจสอบ";
    }
    try {
      await db.prepare(`INSERT INTO topup_payments
        (id,user_id,amount,method,status,trans_ref,amount_in_slip,receiver_name,receiver_bank,reason,file_name,created_at,verified_at)
        VALUES (?,?,?,'other','รอตรวจสอบ',?,?,?,?,?,?,?,?)`)
        .bind(id, member.id, amount, duplicate === true ? null : (transRef || null), Number.isFinite(amountInSlip) ? amountInSlip : null,
          receiverName || matchedAccount?.nameTh || matchedAccount?.nameEn || null,
          matchedAccount?.bank?.nameTh || matchedAccount?.bank?.nameEn || null,
          reason, String(image.name || "slip-image").slice(0,180), now, apiResult?.success === true ? now : null).run();
    } catch (error) {
      // A UNIQUE trans_ref conflict means another request already recorded this slip.
      if (/UNIQUE|constraint/i.test(String(error?.message || error))) {
        const duplicateReason = "ตรวจพบสลิปซ้ำ: เลขอ้างอิงธุรกรรมนี้ถูกบันทึกไว้แล้ว ไม่เติมเครดิต";
        try {
          await db.prepare(`INSERT INTO topup_payments
            (id,user_id,amount,method,status,trans_ref,amount_in_slip,receiver_name,receiver_bank,reason,file_name,created_at,verified_at)
            VALUES (?,?,?,'other','ปฏิเสธ',NULL,?,?,?,?,?,?,?)`)
            .bind(id, member.id, amount, Number.isFinite(amountInSlip) ? amountInSlip : null,
              receiverName || matchedAccount?.nameTh || matchedAccount?.nameEn || null,
              matchedAccount?.bank?.nameTh || matchedAccount?.bank?.nameEn || null,
              duplicateReason, String(image.name || "slip-image").slice(0,180), now, now).run();
        } catch (saveError) { console.error("Could not save duplicate top-up:", saveError); }
        return json({ ok: true, status: "ปฏิเสธ", credited: false, reason: duplicateReason, message: duplicateReason }, 202);
      }
      console.error("Could not save pending top-up:", error);
      return json({ error: "ไม่สามารถบันทึกรายการได้ กรุณาติดต่อแอดมิน" }, 500);
    }
    return json({ ok: true, status: "รอตรวจสอบ", credited: false, reason, message: reason }, 202);
  }

  // รายการเติมเงินจริงจาก D1 สำหรับหน้าแอดมิน (ไม่ใช้ข้อมูล topups ใน localStorage)
  if (path === "/api/admin/topups" && method === "GET") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const url = new URL(request.url);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)));
    const limit = Math.min(30, Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 30))));
    const totalRow = await db.prepare("SELECT COUNT(*) AS total FROM topup_payments").first();
    const total = Number(totalRow?.total || 0), offset = (page - 1) * limit;
    const rows = await db.prepare(`
      SELECT t.id,t.user_id,t.amount,t.amount_in_slip,t.method,t.status,t.trans_ref,
             t.receiver_name,t.receiver_bank,t.reason,t.file_name,t.created_at,t.verified_at,
             u.email,u.username
      FROM topup_payments t LEFT JOIN users u ON u.id=t.user_id
      ORDER BY t.created_at DESC LIMIT ? OFFSET ?
    `).bind(limit, offset).all();
    const topups = (rows.results || []).map(t => ({
      id:t.id, userId:t.user_id, member:t.username || t.email || t.user_id,
      amount:Number(t.amount || 0), amountInSlip:t.amount_in_slip == null ? null : Number(t.amount_in_slip),
      method:t.method, status:t.status, transRef:t.trans_ref || null,
      receiverName:t.receiver_name || "", receiverBank:t.receiver_bank || "",
      reason:t.reason || "", fileName:t.file_name || "", date:t.created_at,
      verifiedAt:t.verified_at || null
    }));
    return json({ topups, pagination: { page, limit, count: total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  }

  // แอดมินอนุมัติรายการที่ระบบไม่สามารถยืนยันอัตโนมัติได้ (เติมเครดิตได้ครั้งเดียว)
  const adminTopupAction = path.match(/^\/api\/admin\/topups\/([a-f0-9-]+)\/(approve|reject)$/i);
  if (adminTopupAction && method === "POST") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const [, topupId, action] = adminTopupAction;
    const row = await db.prepare("SELECT id,user_id,amount,status,reason,trans_ref FROM topup_payments WHERE id=?").bind(topupId).first();
    if (!row) return json({ error: "ไม่พบรายการเติมเงิน" }, 404);
    if (row.status !== "รอตรวจสอบ") return json({ error: "รายการนี้ถูกดำเนินการแล้ว" }, 409);
    if (action === "approve") {
      const failureReason = String(row.reason || "");
      const blockedReasons = /สลิปซ้ำ|ยอดเงินไม่ตรง|ตรวจยอดเงินไม่ผ่าน|ชื่อบัญชีผู้รับไม่ตรง|ไม่พบชื่อบัญชีผู้รับ|EasySlip|เชื่อมต่อ.*ไม่สำเร็จ|หมดเวลารอ|ไม่พบเลขอ้างอิง|ผลตรวจสอบสลิปไม่ผ่าน/i;
      if (blockedReasons.test(failureReason) || !row.trans_ref) {
        return json({ error: `ไม่สามารถอนุมัติรายการนี้ได้: ${failureReason || "ไม่มีเลขอ้างอิงธุรกรรม"} — เพื่อป้องกันการเติมเครดิตจากสลิปที่ตรวจไม่ผ่าน` }, 409);
      }
    }
    if (action === "reject") {
      await db.prepare("UPDATE topup_payments SET status='ปฏิเสธ', reason='แอดมินปฏิเสธรายการ' WHERE id=? AND status='รอตรวจสอบ'").bind(topupId).run();
      return json({ ok: true, status: "ปฏิเสธ" });
    }
    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.batch([
      db.prepare("UPDATE topup_payments SET status='อนุมัติแล้ว', reason='แอดมินตรวจสอบและอนุมัติ', verified_at=? WHERE id=? AND status='รอตรวจสอบ'").bind(now, topupId),
      db.prepare(`INSERT OR IGNORE INTO wallet_transactions (id,user_id,topup_id,amount,type,created_at)
        SELECT ?,user_id,id,amount,'topup_manual',? FROM topup_payments WHERE id=? AND status='อนุมัติแล้ว'`).bind(txId, now, topupId),
      db.prepare(`INSERT INTO wallet_accounts (user_id,balance,updated_at)
        SELECT user_id,amount,? FROM wallet_transactions WHERE id=?
        ON CONFLICT(user_id) DO UPDATE SET balance=wallet_accounts.balance+excluded.balance, updated_at=excluded.updated_at`).bind(now, txId)
    ]);
    return json({ ok: true, status: "อนุมัติแล้ว" });
  }


  // เข้าสู่ระบบผู้ดูแล
  if (path === "/api/admin/session" && method === "POST") {
    if (!env.ADMIN_PASSWORD) {
      return json({
        error: "ยังไม่ได้ตั้งค่า Secret ADMIN_PASSWORD ใน Cloudflare"
      }, 503);
    }

    const body = await readBody(request);
    const supplied = String(body?.password || "");

    if (
      supplied.length !== env.ADMIN_PASSWORD.length ||
      supplied !== env.ADMIN_PASSWORD
    ) {
      return json({
        error: "รหัสผ่านผู้ดูแลไม่ถูกต้อง"
      }, 401);
    }

    const token = await createSession(
      db,
      null,
      "admin",
      ADMIN_SESSION_DAYS
    );

    return json(
      { ok: true },
      200,
      {
        "set-cookie": cookieHeader(
          "ds_admin_session",
          token,
          ADMIN_SESSION_DAYS * 86400
        )
      }
    );
  }

  // ตรวจสอบสถานะผู้ดูแล
  if (path === "/api/admin/session" && method === "GET") {
    const session = await getSession(
      request,
      db,
      "admin"
    );

    return json({
      authenticated: !!session
    });
  }

  // ออกจากระบบผู้ดูแล
  if (
    path === "/api/admin/session" &&
    (method === "DELETE" || method === "POST")
  ) {
    await deleteSession(request, db, "admin");

    return json(
      { ok: true },
      200,
      {
        "set-cookie": clearCookie("ds_admin_session")
      }
    );
  }

  // อ่านข้อมูลหลังบ้าน
  if (path === "/api/admin/data" && method === "GET") {
    const session = await getSession(
      request,
      db,
      "admin"
    );

    if (!session) {
      return json({
        error: "กรุณาเข้าสู่ระบบผู้ดูแล"
      }, 401);
    }

    const rows = await db.prepare(
      "SELECT key, value FROM store_data"
    ).all();

    const data = {};

    for (const row of rows.results || []) {
      try {
        data[row.key] = JSON.parse(row.value);
      } catch {
        data[row.key] = null;
      }
    }

    return json({ data });
  }

  // อัปโหลดรูปภาพไปยัง Supabase Storage เฉพาะผู้ดูแลที่เข้าสู่ระบบแล้ว
  if (path === "/api/admin/images" && method === "POST") {
    const session = await getSession(request, db, "admin");
    if (!session) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);

    const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
    const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: "ยังไม่ได้ตั้งค่า SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY ใน Worker Secrets" }, 503);
    }
    let parsedSupabaseUrl;
    try { parsedSupabaseUrl = new URL(supabaseUrl); } catch {
      return json({ error: "SUPABASE_URL ไม่ถูกต้อง" }, 503);
    }
    if (parsedSupabaseUrl.protocol !== "https:") {
      return json({ error: "SUPABASE_URL ต้องเป็น HTTPS" }, 503);
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json({ error: "ไม่พบไฟล์รูปภาพ" }, 400);
    const contentType = String(file.type || "").toLowerCase();
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
    if (!allowedTypes.has(contentType)) return json({ error: "รองรับไฟล์ JPG, PNG, WEBP, GIF และ AVIF เท่านั้น" }, 415);
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) return json({ error: "รูปภาพต้องมีขนาดมากกว่า 0 และไม่เกิน 10 MB" }, 413);

    const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" })[contentType];
    const key = `store/${crypto.randomUUID()}.${extension}`;
    const bucket = "doctorstore-images";
    const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucket}/${key}`;
    const uploadResponse = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${serviceRoleKey}`,
        "apikey": serviceRoleKey,
        "Content-Type": contentType,
        "Cache-Control": "max-age=31536000",
        "x-upsert": "false"
      },
      body: await file.arrayBuffer()
    });
    if (!uploadResponse.ok) {
      const detail = await uploadResponse.text().catch(() => "");
      console.error("Supabase Storage upload failed", uploadResponse.status, detail.slice(0, 500));
      return json({ error: "Supabase Storage อัปโหลดไม่สำเร็จ กรุณาตรวจสอบ Bucket และ Worker Secrets" }, 502);
    }
    const publicUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${key}`;
    return json({ ok: true, key, url: publicUrl });
  }

  // บันทึกข้อมูลหลังบ้าน
  if (path === "/api/admin/data" && method === "PUT") {
    const session = await getSession(
      request,
      db,
      "admin"
    );

    if (!session) {
      return json({
        error: "กรุณาเข้าสู่ระบบผู้ดูแล"
      }, 401);
    }

    const body = await readBody(request);

    const allowed = new Set([
      "products",
      "settings",
      "topups",
      "orders",
      "balance"
    ]);

    const key = String(body?.key || "");

    if (!allowed.has(key) || body.value === undefined) {
      return json({
        error: "คีย์ข้อมูลไม่ถูกต้อง"
      }, 400);
    }

    const value = JSON.stringify(body.value);

    if (value.length > 900000) {
      return json({
        error: "ข้อมูลมีขนาดใหญ่เกินไป กรุณาใช้ URL รูปภาพแทนการอัปโหลดรูปเป็น Data URL"
      }, 413);
    }

    await db.prepare(
      `INSERT INTO store_data (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at`
    ).bind(
      key,
      value,
      new Date().toISOString()
    ).run();

    return json({ ok: true });
  }

  return json({
    error: "ไม่พบ API endpoint"
  }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(request, env, url);
      } catch (error) {
        console.error(
          "DoctorStore API error:",
          error?.name,
          error?.message,
          error?.stack
        );

        const message = String(error?.message || "");
        const missingLuckyTables = /no such table:\s*(lucky_boxes|lucky_box_prizes|lucky_box_draws)/i.test(message);
        return json({
          error: missingLuckyTables
            ? "ยังไม่ได้ติดตั้งตาราง Lucky Box ใน D1 กรุณารันไฟล์ migration-lucky-box.sql ในฐานข้อมูล doctorstore-db ก่อน"
            : "เกิดข้อผิดพลาดในเซิร์ฟเวอร์ กรุณาลองใหม่"
        }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(
      "DoctorStore assets binding is not configured.",
      { status: 500 }
    );
  }
};
