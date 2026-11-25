// 共用模組:接收貨架照片,請 Claude 辨識並計數。
// 由 Supabase Edge Function(count-photo/index.ts)與 NAS 伺服器(nas/server.ts)共用,請只在這裡改邏輯。
// 需設定 secret:ANTHROPIC_API_KEY(金鑰只存在後端,不會出現在網頁)。
// 選用 secret:APP_PASSCODE(設定後,呼叫端必須帶 x-app-passcode 標頭,避免網址被濫用)、COUNT_MODEL(預設 claude-sonnet-5-5)、COUNT_EFFORT(預設 medium)、COUNT_CACHE_TTL(5m 或 1h,預設 5m)
// Supabase 部署:supabase functions deploy count-photo
//       supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
import Anthropic from "npm:@anthropic-ai/sdk";

// ---------------------------------------------------------------------------
// 提示詞快取設計(降低 token 用量,詳見 .claude/skills/stock-count/SKILL.md):
//   快取是「前綴比對」:system 區塊(規則 + 商品清單)放在前面並標記快取,
//   每次都不同的照片放在 messages 最後。前綴任何一個字元不同就會失效,
//   所以商品清單一律排序,且不得放入時間、隨機值等會變動的內容。
// 評測腳本 eval/run_eval.py 會直接讀取下面四個常數(RULES_TEMPLATE、USER_TEXT、POINTS_TEXT、HINT_HEADER),請保持格式不變。
// ---------------------------------------------------------------------------
const RULES_TEMPLATE = `你是倉庫盤點助手。使用者會給你一張倉庫貨架上包裝食品的照片,請辨識並數出每種商品「肉眼可見」的數量。
已知商品清單(條碼 | 品名):
{{LIST}}

規則:
- 只數看得到的,被遮住或疊在後面看不到的不要猜;在 note 說明「可能有被遮擋」。
- 能對應清單就填該條碼 code;對不上則 code 設為 null,name 寫你看到的品名。
- 外觀相似的口味/規格請仔細看包裝文字;不確定就把 confidence 設為 "low"。
- 只輸出 JSON,不要其他文字,格式:
{"items":[{"code":string|null,"name":string,"count":number,"confidence":"high"|"medium"|"low","note":string}]}`;

const USER_TEXT = `請辨識並計數這張照片。`;
const POINTS_TEXT = `另外,請為每種商品加上 "points" 欄位:該商品每一個可見單位的中心點座標陣列 [[x,y],...]。座標為整數比例值,照片左上角是 (0,0)、右下角是 (1000,1000)。points 的數量必須等於 count;一個單位只標一個點,不可重複。`;
const HINT_HEADER = `過去人工修正的經驗提示(僅供參考;數量仍以照片實際可見為準,不可因提示而臆測看不到的商品):`;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-app-passcode",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const rules = (list: string) => RULES_TEMPLATE.replace("{{LIST}}", list || "(無)");

type MediaType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";
const MEDIA_TYPES: string[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_PRODUCTS = 500; // 與前端 index.html 的 MAX_PRODUCTS 一致
const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// 密碼比對用固定時間,避免從回應時間猜出內容
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

export async function handleCount(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const passcode = Deno.env.get("APP_PASSCODE");
    if (passcode && !safeEqual(req.headers.get("x-app-passcode") ?? "", passcode)) return json({ error: "unauthorized" }, 401);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: "invalid json" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid body" }, 400);
    const { image, media_type = "image/jpeg", hints = [], points = false } = body;
    if (typeof image !== "string" || !image) return json({ error: "missing image" }, 400);
    if (typeof media_type !== "string" || !MEDIA_TYPES.includes(media_type)) return json({ error: "unsupported media_type" }, 400);
    const mediaType = media_type as MediaType;
    if (image.length > 7_000_000) return json({ error: "image too large" }, 413);

    // 商品清單:去掉換行與過長的內容(避免破壞「一行一個商品」的格式),
    // 先排序再截斷,確保相同商品集合產生完全相同的前綴(快取命中的關鍵)。
    // 用字元碼比較而不是 localeCompare,結果不受執行環境的語系影響。
    const list = (Array.isArray(body.products) ? body.products : [])
      .filter((p: unknown) => p && typeof p === "object")
      .map((p: { code?: unknown; name?: unknown }) => ({ code: clean(p.code, 64), name: clean(p.name, 120) }))
      .filter((p: { code: string }) => p.code)
      .sort((a: { code: string }, b: { code: string }) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
      .slice(0, MAX_PRODUCTS)
      .map((p: { code: string; name: string }) => `${p.code} | ${p.name}`)
      .join("\n");

    // 學習記憶:前端檢索出的「過去人工修正經驗」。放在 messages 內(快取斷點之後),
    // 不影響 system 的快取;逐條限制長度與數量,並去除換行。
    const hintLines = (Array.isArray(hints) ? hints : [])
      .slice(0, 15)
      .map((h: unknown) => String(h).replace(/\s+/g, " ").slice(0, 200))
      .filter((h: string) => h.length > 0);
    // 即時點貨模式:要求回傳每一件的位置。放在 user 訊息內,不影響 system 的快取前綴。
    const baseText = points === true ? `${USER_TEXT}\n\n${POINTS_TEXT}` : USER_TEXT;
    const userText = hintLines.length
      ? `${baseText}\n\n${HINT_HEADER}\n` +
        hintLines.map((h: string) => `- ${h}`).join("\n")
      : baseText;

    const effort = Deno.env.get("COUNT_EFFORT") ?? "medium";
    const ttl = Deno.env.get("COUNT_CACHE_TTL") === "1h" ? "1h" : "5m";
    // 逾時與重試要比前端的 90 秒等待短,否則使用者已經放棄了後端還在跑、還在計費
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), timeout: 75_000, maxRetries: 1 });

    const msg = await client.messages.create({
      model: Deno.env.get("COUNT_MODEL") ?? "claude-sonnet-5-5",
      // 思考 token 也計入 max_tokens,不可設太小,否則輸出會被截斷
      max_tokens: 16000,
      output_config: { effort: (EFFORTS as string[]).includes(effort) ? (effort as Effort) : "medium" },
      system: [{ type: "text", text: rules(list), cache_control: { type: "ephemeral", ttl } }],
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: userText },
        ],
      }],
    });

    const u = msg.usage;
    const usage = {
      input: u.input_tokens,
      cache_write: u.cache_creation_input_tokens ?? 0,
      cache_read: u.cache_read_input_tokens ?? 0,
      output: u.output_tokens,
    };
    if (msg.stop_reason === "refusal") return json({ error: "model refused", usage }, 422);
    if (msg.stop_reason === "max_tokens") return json({ error: "response truncated", usage }, 502);

    const text = msg.content.find((c) => c.type === "text")?.text ?? "";
    const m = text.match(/\{[\s\S]*\}/);
    let items: unknown = [];
    try {
      items = m ? JSON.parse(m[0]).items : [];
    } catch {
      return json({ error: "bad model output", usage }, 502);
    }
    return json({ items: Array.isArray(items) ? items : [], usage });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return json({ error: "upstream " + (e.status ?? "error") }, 502);
    console.error("count-photo 未預期錯誤:", e instanceof Error ? e.name : "unknown"); // 不記錄內容
    return json({ error: "internal error" }, 500);
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
