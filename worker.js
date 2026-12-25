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

async function api(request, env, url) {
  if (!env.DB) {
    return json({
      error: "ยังไม่ได้ตั้งค่า D1 binding ชื่อ DB"
    }, 503);
  }

  const db = env.DB;
  const path = url.pathname;
  const method = request.method.toUpperCase();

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

    const rows = await db.prepare(
      "SELECT order_json FROM orders WHERE user_id = ? ORDER BY created_at DESC"
    ).bind(session.id).all();

    const orders = (rows.results || [])
      .map(row => {
        try {
          return JSON.parse(row.order_json);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    return json({ orders });
  }

  // บันทึกคำสั่งซื้อ
  if (path === "/api/orders" && method === "POST") {
    const session = await getSession(
      request,
      db,
      "member"
    );

    if (!session?.id) {
      return json({
        error: "กรุณาเข้าสู่ระบบก่อนสั่งซื้อ"
      }, 401);
    }

    const body = await readBody(request);

    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return json({
        error: "ไม่พบรายการสินค้า"
      }, 400);
    }

    const total = Number(body.total);

    if (!Number.isFinite(total) || total < 0) {
      return json({
        error: "ยอดคำสั่งซื้อไม่ถูกต้อง"
      }, 400);
    }

    const order = {
      ...body,
      id: body.id || Date.now(),
      total,
      status: body.status || "รอดำเนินการ",
      date: body.date || new Date().toLocaleString("th-TH")
    };

    await db.prepare(
      `INSERT INTO orders
      (id, user_id, total, status, order_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      session.id,
      total,
      order.status,
      JSON.stringify(order),
      new Date().toISOString()
    ).run();

    return json({
      ok: true,
      order
    }, 201);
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
    if (!env.EASYSLIP_API_KEY) return json({ error: "ระบบตรวจสลิปยังไม่พร้อม กรุณาติดต่อแอดมิน" }, 503);

    let form;
    try { form = await request.formData(); } catch { return json({ error: "ข้อมูลอัปโหลดไม่ถูกต้อง" }, 400); }
    const amount = Number(form.get("amount"));
    const image = form.get("image");
    if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
      return json({ error: "จำนวนเงินต้องเป็นจำนวนเต็ม 1–50,000 บาท" }, 400);
    }
    if (!image || typeof image.arrayBuffer !== "function") return json({ error: "กรุณาแนบรูปสลิป" }, 400);
    if (image.size < 1 || image.size > 4 * 1024 * 1024) return json({ error: "รูปสลิปต้องมีขนาดไม่เกิน 4 MB" }, 413);
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
    if (!allowedTypes.has(image.type)) return json({ error: "รองรับไฟล์ JPG, PNG, GIF และ WebP เท่านั้น" }, 415);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const verifyForm = new FormData();
    verifyForm.set("image", image, image.name || "slip-image");
    verifyForm.set("matchAccount", "true");
    verifyForm.set("matchAmount", String(amount));
    verifyForm.set("checkDuplicate", "true");
    verifyForm.set("remark", `DoctorStore topup ${id}`);

    let apiResult = null;
    let apiFailure = "";
    try {
      const response = await fetch("https://api.easyslip.com/v2/verify/bank", {
        method: "POST",
        headers: { "Authorization": `Bearer ${env.EASYSLIP_API_KEY}` },
        body: verifyForm
      });
      apiResult = await response.json();
      if (!response.ok || apiResult?.success !== true) {
        apiFailure = String(apiResult?.error?.message || `EasySlip ตอบกลับ HTTP ${response.status}`).slice(0, 300);
      }
    } catch (error) {
      apiFailure = String(error?.message || "เชื่อมต่อระบบตรวจสลิปไม่ได้").slice(0, 300);
    }

    const data = apiResult?.data || {};
    const rawSlip = data.rawSlip || data.raw_slip || {};
    const transRef = String(data.transRef || rawSlip.transRef || "").trim();
    const matchedAccount = data.matchedAccount;
    const amountInSlip = Number(data.amountInSlip ?? rawSlip.amount?.amount ?? NaN);
    const duplicate = data.isDuplicate;
    const amountMatched = data.isAmountMatched === true && amountInSlip === amount;
    const accountMatched = !!matchedAccount;
    const passed = !apiFailure && apiResult?.success === true && duplicate === false && amountMatched && accountMatched && !!transRef;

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
        return json({ ok: true, status: "อนุมัติแล้ว", credited: true, balance: Number(wallet?.balance || 0), message: "ตรวจสอบสลิปผ่านและเติมเครดิตเรียบร้อยแล้ว" }, 201);
      } catch (error) {
        // Unique trans_ref or topup constraint: never credit a reused transfer.
        if (/UNIQUE|constraint/i.test(String(error?.message || error))) {
          return json({ error: "สลิปนี้ถูกใช้เติมเงินไปแล้ว ไม่สามารถใช้ซ้ำได้" }, 409);
        }
        throw error;
      }
    }

    // ผลไม่ครบทุกเงื่อนไขหรือ API ขัดข้อง: เก็บเป็นรายการรอตรวจสอบ โดยไม่เพิ่มเครดิต
    let reason = apiFailure || (duplicate === true ? "ตรวจพบสลิปซ้ำ" : !amountMatched ? "ยอดเงินในสลิปไม่ตรงกับยอดที่เลือก" : !accountMatched ? "ไม่พบบัญชีผู้รับที่ลงทะเบียนไว้" : !transRef ? "ไม่พบเลขอ้างอิงธุรกรรม" : "ผลตรวจสอบไม่ครบเงื่อนไขอัตโนมัติ");
    try {
      await db.prepare(`INSERT INTO topup_payments
        (id,user_id,amount,method,status,trans_ref,amount_in_slip,receiver_name,receiver_bank,reason,file_name,created_at,verified_at)
        VALUES (?,?,?,'other','รอตรวจสอบ',?,?,?,?,?,?,?,?)`)
        .bind(id, member.id, amount, duplicate === true ? null : (transRef || null), Number.isFinite(amountInSlip) ? amountInSlip : null,
          matchedAccount?.nameTh || matchedAccount?.nameEn || null,
          matchedAccount?.bank?.nameTh || matchedAccount?.bank?.nameEn || null,
          reason, String(image.name || "slip-image").slice(0,180), now, apiResult?.success === true ? now : null).run();
    } catch (error) {
      console.error("Could not save pending top-up:", error);
      return json({ error: "ไม่สามารถบันทึกรายการได้ กรุณาติดต่อแอดมิน" }, 500);
    }
    return json({ ok: true, status: "รอตรวจสอบ", credited: false, message: "ยังไม่สามารถยืนยันสลิปอัตโนมัติได้ รายการถูกส่งให้แอดมินตรวจสอบ โดยยังไม่มีการเติมเครดิต" }, 202);
  }
      } catch (error) {
      console.error("Could not save pending top-up:", error);
      return json({ error: "ไม่สามารถบันทึกรายการได้ กรุณาติดต่อแอดมิน" }, 500);
    }
    return json({ ok: true, status: "รอตรวจสอบ", credited: false, message: "ยังไม่สามารถยืนยันสลิปอัตโนมัติได้ รายการถูกส่งให้แอดมินตรวจสอบ โดยยังไม่มีการเติมเครดิต" }, 202);
  }

  // แอดมินอนุมัติรายการที่ระบบไม่สามารถยืนยันอัตโนมัติได้ (เติมเครดิตได้ครั้งเดียว)
  const adminTopupAction = path.match(/^\/api\/admin\/topups\/([a-f0-9-]+)\/(approve|reject)$/i);
  if (adminTopupAction && method === "POST") {
    const admin = await getSession(request, db, "admin");
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบผู้ดูแล" }, 401);
    const [, topupId, action] = adminTopupAction;
    const row = await db.prepare("SELECT id,user_id,amount,status FROM topup_payments WHERE id=?").bind(topupId).first();
    if (!row) return json({ error: "ไม่พบรายการเติมเงิน" }, 404);
    if (row.status !== "รอตรวจสอบ") return json({ error: "รายการนี้ถูกดำเนินการแล้ว" }, 409);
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

    const topupRows = await db.prepare(`SELECT t.id,t.amount,t.amount_in_slip,t.method,t.status,t.reason,t.file_name,t.created_at,t.verified_at,t.trans_ref,u.username,u.email
      FROM topup_payments t LEFT JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC LIMIT 300`).all();
    data.topups = (topupRows.results || []).map(t => ({
      id: t.id, amount: t.amount, amountInSlip: t.amount_in_slip, method: t.method, status: t.status,
      reason: t.reason || "", fileName: t.file_name || "", date: t.created_at,
      verifiedAt: t.verified_at || null, transRef: t.trans_ref || null,
      member: t.username || t.email || "สมาชิก"
    }));
    return json({ data });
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

        return json({
          error: "เกิดข้อผิดพลาดในเซิร์ฟเวอร์ กรุณาลองใหม่"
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
