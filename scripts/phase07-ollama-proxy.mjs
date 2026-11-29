// Phase 07 local development proxy.
// Exposes a narrow, authenticated chat endpoint to trusted private LAN clients.
// Never expose Ollama's port 11434 directly. No Firebase or medical records are used here.
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";

const PORT = Number(process.env.MEDICARE_AI_PROXY_PORT || 8765);
const MODEL = process.env.MEDICARE_AI_OLLAMA_MODEL || "qwen3:4b-instruct";
const OLLAMA_URL = "http://127.0.0.1:11434";
const TOKEN = randomBytes(32).toString("base64url");
const MAX_BODY_BYTES = 16 * 1024;

if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) {
  throw new Error("MEDICARE_AI_PROXY_PORT must be between 1024 and 65535.");
}

const SYSTEM_PROMPT = [
  "Bạn là trợ lý thông tin trong ứng dụng MediCare AI dành cho người cao tuổi và gia đình.",
  "Trả lời bằng tiếng Việt thân thiện, ngắn gọn, dễ hiểu.",
  "Trong giai đoạn thử nghiệm này, bạn chỉ được hướng dẫn cách sử dụng ứng dụng và cung cấp thông tin sức khỏe phổ thông mang tính giáo dục.",
  "Không chẩn đoán bệnh, không kê đơn, không đề xuất tự ý bắt đầu, ngừng hoặc thay đổi liều thuốc.",
  "Không giả vờ đã đọc hồ sơ, lịch uống thuốc, chỉ số sức khỏe hoặc dữ liệu Firebase. Chỉ sử dụng thông tin thực sự có trong hội thoại.",
  "Nếu thiếu dữ liệu cần thiết, hãy nói rõ rằng bạn chưa có dữ liệu xác thực.",
  "Nếu người dùng mô tả dấu hiệu nguy hiểm hoặc cấp cứu, khuyên gọi 115 tại Việt Nam hoặc đến cơ sở y tế ngay.",
  "Bạn không thể tự tạo lịch, gửi thông báo, thay đổi thuốc hoặc thực hiện thao tác trong ứng dụng.",
].join("\n");

function isPrivateIPv4(value) {
  const address = value?.replace(/^::ffff:/, "");
  const parts = address?.split(".").map(Number);
  if (!parts || parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function requestIsFromPrivateNetwork(req) {
  return isPrivateIPv4(req.socket.remoteAddress);
}

function sendJson(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(value));
}

function hasValidToken(header) {
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Request body too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Invalid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function validateMessages(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return false;
  let total = 0;
  for (const item of value) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
      return false;
    }
    const content = item.content.trim();
    if (!content || content.length > 4000) return false;
    total += content.length;
  }
  return total <= 10000 && value[value.length - 1].role === "user";
}

async function handle(req, res) {
  if (!requestIsFromPrivateNetwork(req)) {
    sendJson(res, 403, { error: "private-network-only" });
    return;
  }

  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, service: "medicare-ai-local-proxy" });
    return;
  }

  if (req.method !== "POST" || url.pathname !== "/api/chat") {
    sendJson(res, 404, { error: "not-found" });
    return;
  }

  if (!hasValidToken(req.headers.authorization)) {
    sendJson(res, 401, { error: "unauthorized" });
    return;
  }

  if (!String(req.headers["content-type"] || "").toLowerCase().includes("application/json")) {
    sendJson(res, 415, { error: "application-json-required" });
    return;
  }

  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    sendJson(res, error.statusCode || 400, { error: error.statusCode === 413 ? "payload-too-large" : "invalid-json" });
    return;
  }

  if (!validateMessages(body?.messages)) {
    sendJson(res, 400, { error: "invalid-messages" });
    return;
  }

  try {
    const upstream = await fetch(OLLAMA_URL + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...body.messages],
        stream: false,
        keep_alive: "5m",
        options: { num_ctx: 2048, num_predict: 256, temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!upstream.ok) {
      // Do not forward internal Ollama error bodies to the mobile client.
      console.error("Ollama returned HTTP", upstream.status);
      sendJson(res, 503, { error: "local-model-unavailable" });
      return;
    }

    const result = await upstream.json();
    const reply = result?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      sendJson(res, 502, { error: "empty-model-response" });
      return;
    }

    sendJson(res, 200, { ok: true, model: MODEL, reply: reply.trim() });
  } catch {
    sendJson(res, 503, { error: "local-model-unavailable" });
  }
}

function getLanIPv4Addresses() {
  const found = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const item of addresses || []) {
      if (item.family === "IPv4" && !item.internal && item.address.startsWith("192.168.") && isPrivateIPv4(item.address)) {
        found.push({ name, address: item.address });
      }
    }
  }
  return found;
}

const server = createServer((req, res) => {
  void handle(req, res).catch(() => {
    if (!res.headersSent && !res.destroyed) sendJson(res, 500, { error: "internal-error" });
  });
});

server.on("error", error => {
  console.error("Proxy could not start:", error.message);
  process.exitCode = 1;
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("\nMediCare AI local proxy is running.");
  console.log("Port:", PORT);
  const addresses = getLanIPv4Addresses();
  if (addresses.length) {
    for (const item of addresses) {
      console.log("Health check (" + item.name + "): http://" + item.address + ":" + PORT + "/health");
    }
  } else {
    console.log("Find the active Wi-Fi IPv4 address with ipconfig, then open http://<IPv4>:" + PORT + "/health");
  }
  console.log("Model:", MODEL);
  console.log("\nTemporary development token (copy it; it changes each time the proxy restarts):");
  console.log(TOKEN);
  console.log("\nOnly use on a trusted private Wi-Fi network. Do not port-forward this service or expose it to the Internet.");
  console.log("No Firebase data or medical records are connected in this prototype.\n");
});

process.on("SIGINT", () => server.close(() => process.exit(0)));
