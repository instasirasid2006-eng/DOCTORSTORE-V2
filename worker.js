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
