export type AssistantRole = "user" | "assistant";
export type AssistantRequestMessage = { role: AssistantRole; content: string };

const proxyUrl = (process.env.EXPO_PUBLIC_MEDICARE_AI_PROXY_URL ?? "").trim().replace(/\/+$/, "");
const proxyToken = (process.env.EXPO_PUBLIC_MEDICARE_AI_PROXY_TOKEN ?? "").trim();

export function getAssistantSetupError(): string | null {
  if (!proxyUrl) return "Chưa cấu hình địa chỉ proxy AI trong file .env.";
  if (!/^https?:\/\//i.test(proxyUrl)) return "Địa chỉ proxy AI phải bắt đầu bằng http:// hoặc https://.";
  if (!proxyToken) return "Chưa cấu hình token proxy AI trong file .env.";
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(proxyUrl)) {
    return "Trên iPhone, hãy dùng địa chỉ IPv4 Wi-Fi của laptop, không dùng localhost.";
  }
  return null;
}

function safeError(status: number, code: unknown): Error {
  if (status === 401 || code === "unauthorized") return new Error("assistant-unauthorized");
  if (status === 403) return new Error("assistant-network-denied");
  if (status === 413) return new Error("assistant-message-too-large");
  if (status === 503 || code === "local-model-unavailable") return new Error("assistant-unavailable");
  return new Error("assistant-request-failed");
}

export async function sendAssistantMessage(
  messages: AssistantRequestMessage[],
  signal?: AbortSignal,
): Promise<string> {
  const setupError = getAssistantSetupError();
  if (setupError) throw new Error("assistant-not-configured");
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12) {
    throw new Error("assistant-invalid-history");
  }

  let total = 0;
  for (const message of messages) {
    if (
      !message ||
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim() ||
      message.content.length > 4000
    ) {
      throw new Error("assistant-invalid-history");
    }
    total += message.content.length;
  }
  if (total > 10000 || messages[messages.length - 1]?.role !== "user") {
    throw new Error("assistant-invalid-history");
  }

  let response: Response;
  try {
    response = await fetch(proxyUrl + "/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + proxyToken,
      },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("assistant-connection-failed");
  }

  let payload: { reply?: unknown; error?: unknown } = {};
  try {
    payload = await response.json() as { reply?: unknown; error?: unknown };
  } catch {
    throw new Error("assistant-invalid-response");
  }

  if (!response.ok) throw safeError(response.status, payload.error);
  if (typeof payload.reply !== "string" || !payload.reply.trim()) {
    throw new Error("assistant-invalid-response");
  }
  return payload.reply.trim();
}

export function assistantErrorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  switch (code) {
    case "assistant-not-configured":
      return getAssistantSetupError() ?? "Proxy AI chưa được cấu hình.";
    case "assistant-unauthorized":
      return "Token proxy không hợp lệ hoặc đã thay đổi. Hãy cập nhật token trong file .env và khởi động lại ứng dụng.";
    case "assistant-network-denied":
      return "Proxy chỉ chấp nhận thiết bị trong mạng nội bộ. Hãy kiểm tra iPhone và laptop có cùng Wi-Fi không.";
    case "assistant-message-too-large":
      return "Nội dung gửi quá dài. Hãy rút gọn câu hỏi.";
    case "assistant-unavailable":
      return "AI trên laptop chưa sẵn sàng. Kiểm tra Ollama và cửa sổ proxy trên Windows.";
    case "assistant-connection-failed":
      return "Không kết nối được laptop. Kiểm tra Wi-Fi, địa chỉ IP và quyền Local Network trên iPhone.";
    case "assistant-invalid-history":
      return "Cuộc trò chuyện không hợp lệ. Hãy bắt đầu câu hỏi mới.";
    case "assistant-invalid-response":
      return "AI trả về dữ liệu không hợp lệ. Vui lòng thử lại.";
    default:
      return "Chưa gửi được câu hỏi. Vui lòng thử lại.";
  }
}
