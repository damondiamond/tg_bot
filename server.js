import express from "express";
import fetch from "node-fetch";
import cors from "cors";
import bodyParser from "body-parser";
import { WebSocketServer } from "ws";

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN || "8396060352:AAHMT6X4eyXzCskluaDLcuoZ_I-mgSGh344";
let CHAT_ID = null; // определяем автоматически при первом сообщении из Telegram
const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public")); // отдаем index.html и статические файлы из public/

// WebSocket (подключается к тому же HTTP-серверу)
const server = app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

const wss = new WebSocketServer({ noServer: true });
const clients = new Set();

wss.on("connection", (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ from: "system", text: "connected" }));
  ws.on("close", () => clients.delete(ws));
});

server.on("upgrade", (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(msg);
  }
}

// API: сайт -> сервер -> Telegram
app.post("/send", async (req, res) => {
  const text = req.body?.message;
  if (!text) return res.status(400).json({ ok: false, error: "no message" });
  if (!CHAT_ID) {
    return res.status(400).json({ ok: false, error: "Chat ID не определён — сначала отправьте сообщение боту в Telegram" });
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: CHAT_ID, text })
    });
    const data = await r.json();
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "send failed" });
  }
});

// Webhook от Telegram: Telegram POST -> сюда
app.post("/webhook", (req, res) => {
  try {
    const message = req.body?.message;
    if (message) {
      if (!CHAT_ID) {
        CHAT_ID = message.chat.id;
        console.log("✅ CHAT_ID установлен:", CHAT_ID);
      }
      const text = message.text || message.caption || "";
      if (text) broadcast({ from: "bot", text });
    }
  } catch (e) {
    console.error("Webhook error:", e);
  }
  res.sendStatus(200);
});
