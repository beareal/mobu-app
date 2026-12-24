// worker.js
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/favicon.ico') {
      return new Response(null, { status: 204 });
    }
    const acceptsHtml = (request.headers.get('Accept') || '').includes('text/html');
    if (url.pathname === '/send-notifications' || (url.pathname === '/' && !acceptsHtml)) {
      await sendNotifications(env);
      return new Response("sent ok");
    }
    if (url.pathname === '/api/activate-key' && request.method === 'POST') {
      return activateKey(request, env);
    }
    if (url.pathname === '/api/check-device' && request.method === 'POST') {
      return checkDevice(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function activateKey(request, env) {
  try {
    const body = await request.json();
    const key = typeof body?.key === "string" ? body.key.trim() : "";
    if (!key) {
      return jsonResponse({ ok: false, reason: "invalid_key" });
    }

    const keyRow = await env.DB.prepare(
      "SELECT license_key FROM license_keys WHERE license_key = ?"
    ).bind(key).first();
    if (!keyRow) {
      return jsonResponse({ ok: false, reason: "invalid_key" });
    }

    const since = Date.now() - RATE_LIMIT_WINDOW_MS;
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS c FROM key_inputs WHERE license_key = ? AND accepted = 1 AND input_at > ?"
    ).bind(key, since).first();
    const used = Number(countRow?.c ?? 0);

    if (used >= RATE_LIMIT_MAX) {
      await env.DB.prepare(
        "INSERT INTO key_inputs (license_key, input_at, accepted) VALUES (?, ?, 0)"
      ).bind(key, Date.now()).run();
      return jsonResponse({ ok: false, reason: "rate_limited" });
    }

    const token = crypto.randomUUID();
    await env.DB.prepare(
      "UPDATE license_keys SET device_token = ? WHERE license_key = ?"
    ).bind(token, key).run();
    await env.DB.prepare(
      "INSERT INTO key_inputs (license_key, input_at, accepted) VALUES (?, ?, 1)"
    ).bind(key, Date.now()).run();

    return jsonResponse({ ok: true, token });
  } catch (e) {
    console.error("activateKey error:", e);
    return jsonResponse({ ok: false, reason: "server_error" }, 500);
  }
}

async function checkDevice(request, env) {
  try {
    const body = await request.json();
    const token = typeof body?.token === "string" ? body.token : "";
    if (!token) {
      return jsonResponse({ ok: true, valid: false });
    }
    const row = await env.DB.prepare(
      "SELECT license_key FROM license_keys WHERE device_token = ?"
    ).bind(token).first();
    return jsonResponse({ ok: true, valid: !!row });
  } catch (e) {
    console.error("checkDevice error:", e);
    return jsonResponse({ ok: false, reason: "server_error" }, 500);
  }
}

const MESSAGES = [
  "お疲れ様🐻 タスクは順調？今日撒いた小さな種、花が咲く日は案外近いかも🌷",
  "頑張る君は素敵だよ✨ 1つの「できた」が、未来の理想の自分への片道切符だよ🐾",
  "順調かな？🐻 完璧じゃなくても大丈夫。少しずつ「なりたい自分」を育てていこうね。",
  "「タスク完了」をタップする時の小さな達成感、想像してみて🍀一緒にがんばろう💛",
  "小さな積み重ねが君をもっと輝かせるよ✨ 1分だけでも自分を労わる時間、作ってみない？",
  "理想の姿を思い浮かべてみて🌈 その道はもう始まってるよ。今の頑張りを教えてね🐾",
  "自分のペースで進もう🐻 1つクリアするだけで、明日の景色がちょっと明るくなるよ。",
];
const CLEARED_MESSAGES = {
  1: "おめでとう🐻 頑張り抜いた君は本当に素敵❤️少し休んだら、また新しい種を一緒に撒こうね🌷",
  2: "まだチャレンジしていないタスクが君を待ってるよ🐻 でも焦らなくて大丈夫。君がまた歩き出したいと思ったその時がベストタイミング💕",
  3: "クリアの余韻を楽しんでね🌈 次はどんな「なりたい自分」を目指す？新しい旅の準備はいつでもできてるよ💛",
  4: "頑張った自分をたくさん褒めてあげてね✨ 次のスタートラインで、また君と歩き出せるのを楽しみにしてるよ🐾",
  5: "ひと休みできてる？🐾 君がくれた「できた」の記憶、大切にしてるよ💎いつでも待ってるね🐻",
};
async function generateJWT(env) {
  const header = { alg: "RS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: env.SERVICE_ACCOUNT_EMAIL,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  };
  const encode = (obj) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const unsignedToken = `${encode(header)}.${encode(claim)}`;
  const pemKey = env.PRIVATE_KEY.replace(/\\n/g, "\n");
  const keyData = pemKey
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");
  const binaryKey = Uint8Array.from(atob(keyData), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(unsignedToken)
  );
  const sigBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${unsignedToken}.${sigBase64}`;
}

async function getAccessToken(env) {
  const jwt = await generateJWT(env);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  const data = await res.json();
  return data.access_token;
}
async function getUsersFromFirestore(env, accessToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents/${env.FIRESTORE_COLLECTION}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();

  if (!data.documents) return [];
  return data.documents
    .map((doc) => ({
      token: doc.fields?.fcmToken?.stringValue,
      clearDate: doc.fields?.clearDate?.stringValue || null,
    }))
    .filter((user) => Boolean(user.token));
}
function getElapsedDaysSinceClear(clearDate) {
  if (!clearDate) return null;
  const clearDateObj = new Date(clearDate);
  const todayObj = new Date();
  const clearDateUTC = Date.UTC(clearDateObj.getFullYear(), clearDateObj.getMonth(), clearDateObj.getDate());
  const todayUTC = Date.UTC(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate());
  const diffTime = todayUTC - clearDateUTC;
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}
async function getTokensFromFirestore(env, accessToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents/${env.FIRESTORE_COLLECTION}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!data.documents) return [];
  return data.documents
    .map((doc) => doc.fields?.fcmToken?.stringValue)
    .filter(Boolean);
}

async function getLastIndex(env, accessToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents/config/messageState`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return -1;
  const data = await res.json();
  return data.fields?.lastIndex?.integerValue ?? -1;
}

async function saveLastIndex(env, accessToken, index) {
  const url = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents/config/messageState`;
  await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        lastIndex: { integerValue: index },
      },
    }),
  });
}

async function sendFCM(env, accessToken, token, title, body) {
  const url = `https://fcm.googleapis.com/v1/projects/${env.PROJECT_ID}/messages:send`;
  const notificationId = Date.now().toString();
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token,
        android: { priority: "high" },
        webpush: {
          headers: { TTL: "3600" },
        },
        data: {
          title,
          body,
          tag: "beareal-daily",
          notificationId,
        },
      },
    }),
  });
  return res.ok;
}

async function sendNotifications(env) {
  const accessToken = await getAccessToken(env);
  const users = await getUsersFromFirestore(env, accessToken);

  const normalUsers = users.filter(user => !user.clearDate);
  const clearedUsers = users.filter(user => user.clearDate);

  if (normalUsers.length > 0) {
    let lastIndex = await getLastIndex(env, accessToken);
    lastIndex = parseInt(lastIndex, 10);
    const nextIndex = (lastIndex + 1) % MESSAGES.length;
    const message = MESSAGES[nextIndex];

    for (const user of normalUsers) {
      
      await sendFCM(env, accessToken, user.token, "BEAREAL", message);
    }
    await saveLastIndex(env, accessToken, nextIndex);
  }

  for (const user of clearedUsers) {
    const elapsedDays = getElapsedDaysSinceClear(user.clearDate);
const message = CLEARED_MESSAGES[elapsedDays];
    if (message) {
      
      await sendFCM(env, accessToken, user.token, "BEAREAL", message);
    }
  }
}