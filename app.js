require("dotenv").config();

const fs = require("fs");
const path = require("path");

const { Telegraf } = require("telegraf");
const express = require("express");

const ADMIN_CHAT_ID = -5551954012;
const ADMIN_IDS = [7476423438];
const CHANNEL_USERNAME = "@assosaconfess";

// Create data files if they do not exist
function ensureJsonFile(fileName) {
  const filePath = path.join(__dirname, fileName);

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, "[]", "utf8");
  }
}

ensureJsonFile("confessions.json");
ensureJsonFile("logs.json");

// Read all confessions
function readConfessions() {
  const filePath = path.join(__dirname, "confessions.json");

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

// Record an admin action
function logAdminAction(action, confessionId, adminId) {
  const filePath = path.join(__dirname, "logs.json");

  const logs = JSON.parse(fs.readFileSync(filePath, "utf8"));

  const newLog = {
    action: action,
    confessionId: confessionId,
    adminId: adminId,
    date: new Date().toISOString(),
  };

  logs.push(newLog);

  fs.writeFileSync(filePath, JSON.stringify(logs, null, 2));

  console.log("Admin action logged:", newLog);
}

// Check whether a user already has an active confession
function hasActiveConfession(userId) {
  const confessions = readConfessions();

  return confessions.some(
    (item) =>
      item.userId === userId && ["pending", "publishing"].includes(item.status),
  );
}

// Save a new confession
function saveConfession(message, userId) {
  const filePath = path.join(__dirname, "confessions.json");

  const confessions = readConfessions();

  const highestId = confessions.reduce(
    (highest, item) => Math.max(highest, item.id),
    0,
  );

  const newConfession = {
    id: highestId + 1,
    message: message,
    status: "pending",
    userId: userId,
  };

  confessions.push(newConfession);

  fs.writeFileSync(filePath, JSON.stringify(confessions, null, 2));

  console.log("Confession saved successfully!");

  return newConfession;
}

// Get a pending confession
function getConfessionById(id) {
  const confessions = readConfessions();

  const confession = confessions.find((item) => item.id === id);

  if (!confession || confession.status !== "pending") {
    return null;
  }

  return confession;
}

// Get any confession by ID
function getConfessionByAnyId(id) {
  const confessions = readConfessions();

  return confessions.find((item) => item.id === id) || null;
}

// Get confession statistics
function getConfessionStats() {
  const confessions = readConfessions();

  return {
    total: confessions.length,
    pending: confessions.filter((item) => item.status === "pending").length,
    approved: confessions.filter((item) => item.status === "approved").length,
    rejected: confessions.filter((item) => item.status === "rejected").length,
  };
}

// Get all pending confessions
function getPendingConfessions() {
  return readConfessions().filter((item) => item.status === "pending");
}

// Get all approved confessions
function getApprovedConfessions() {
  return readConfessions().filter((item) => item.status === "approved");
}

// Get all rejected confessions
function getRejectedConfessions() {
  return readConfessions().filter((item) => item.status === "rejected");
}

// Update confession status
function updateConfessionStatus(id, newStatus, expectedStatus = "pending") {
  const filePath = path.join(__dirname, "confessions.json");

  const confessions = readConfessions();

  const confession = confessions.find((item) => item.id === id);

  if (!confession || confession.status !== expectedStatus) {
    return null;
  }

  confession.status = newStatus;

  fs.writeFileSync(filePath, JSON.stringify(confessions, null, 2));

  return confession;
}

// Delete a confession
// Only approved or rejected confessions can be deleted
function deleteConfession(id) {
  const filePath = path.join(__dirname, "confessions.json");

  const confessions = readConfessions();

  const confession = confessions.find((item) => item.id === id);

  if (!confession || !["approved", "rejected"].includes(confession.status)) {
    return null;
  }

  const updatedConfessions = confessions.filter((item) => item.id !== id);

  fs.writeFileSync(filePath, JSON.stringify(updatedConfessions, null, 2));

  return confession;
}

// Get bot token
const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from .env");
}

// Create bot
const bot = new Telegraf(token);

const app = express();

app.use(express.json());

const PORT = process.env.PORT || 3000;
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

if (!WEBHOOK_URL || !WEBHOOK_SECRET) {
  throw new Error(
    "WEBHOOK_URL or WEBHOOK_SECRET is missing from environment variables.",
  );
}

if (!/^[a-zA-Z0-9_-]{1,256}$/.test(WEBHOOK_SECRET)) {
  throw new Error(
    "WEBHOOK_SECRET must contain only letters, numbers, underscores, or hyphens.",
  );
}

const webhookPath = `/telegram/${WEBHOOK_SECRET}`;

// Health check for Render
app.get("/", (req, res) => {
  res.status(200).send("Assosa Confessions Bot is running!");
});

// Telegram webhook endpoint
app.use(
  bot.webhookCallback(webhookPath, {
    secretToken: WEBHOOK_SECRET,
  }),
);

// Check admin authorization for normal messages
function isAdmin(ctx) {
  return ctx.chat?.id === ADMIN_CHAT_ID && ADMIN_IDS.includes(ctx.from?.id);
}

// Check admin authorization for callback buttons
function isCallbackAdmin(ctx) {
  const callbackChatId = ctx.callbackQuery.message?.chat?.id;

  return callbackChatId === ADMIN_CHAT_ID && ADMIN_IDS.includes(ctx.from?.id);
}

// Handle /start
bot.start((ctx) => {
  ctx.reply(
    "Welcome to Assosa Confessions! 🎓\n\nYou can use this bot to submit your confession.",
  );
});

// Handle /help
bot.help((ctx) => {
  ctx.reply(
    "Send your confession as a message. It will be reviewed before publication.",
  );
});

// Handle /stats
bot.command("stats", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  try {
    const stats = getConfessionStats();

    await ctx.reply(
      `📊 ASSOSA CONFESSIONS — STATISTICS\n\n` +
        `📨 Total: ${stats.total}\n` +
        `⏳ Pending: ${stats.pending}\n` +
        `✅ Approved: ${stats.approved}\n` +
        `❌ Rejected: ${stats.rejected}`,
    );
  } catch (error) {
    console.error("Stats error:", error.message);
    await ctx.reply("Could not retrieve statistics.");
  }
});

// Handle /pending
bot.command("pending", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  try {
    const pending = getPendingConfessions();

    if (pending.length === 0) {
      return ctx.reply("🎉 There are no pending confessions.");
    }

    let message = "⏳ PENDING CONFESSIONS\n\n";

    pending.forEach((confession) => {
      message += `#${confession.id}\n`;
      message += `${confession.message}\n\n`;
    });

    await ctx.reply(message);
  } catch (error) {
    console.error("Pending error:", error.message);
    await ctx.reply("Could not retrieve pending confessions.");
  }
});

// Handle /approved
bot.command("approved", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  try {
    const approved = getApprovedConfessions();

    if (approved.length === 0) {
      return ctx.reply("There are no approved confessions yet.");
    }

    let message = "✅ APPROVED CONFESSIONS\n\n";

    approved.forEach((confession) => {
      message += `#${confession.id}\n`;
      message += `${confession.message}\n\n`;
    });

    await ctx.reply(message);
  } catch (error) {
    console.error("Approved error:", error.message);
    await ctx.reply("Could not retrieve approved confessions.");
  }
});

// Handle /rejected
bot.command("rejected", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  try {
    const rejected = getRejectedConfessions();

    if (rejected.length === 0) {
      return ctx.reply("There are no rejected confessions.");
    }

    let message = "❌ REJECTED CONFESSIONS\n\n";

    rejected.forEach((confession) => {
      message += `#${confession.id}\n`;
      message += `${confession.message}\n\n`;
    });

    await ctx.reply(message);
  } catch (error) {
    console.error("Rejected error:", error.message);
    await ctx.reply("Could not retrieve rejected confessions.");
  }
});

// Handle /logs
bot.command("logs", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  try {
    const filePath = path.join(__dirname, "logs.json");

    const logs = JSON.parse(fs.readFileSync(filePath, "utf8"));

    if (logs.length === 0) {
      return ctx.reply("No admin activity has been recorded yet.");
    }

    const recentLogs = logs.slice(-10).reverse();

    let message = "📋 ADMIN ACTIVITY LOGS\n\n";

    recentLogs.forEach((log) => {
      message += `🔹 Action: ${log.action}\n`;
      message += `🆔 Confession ID: ${log.confessionId}\n`;
      message += `👤 Admin ID: ${log.adminId}\n`;
      message += `📅 Date: ${new Date(log.date).toLocaleString()}\n\n`;
    });

    await ctx.reply(message);
  } catch (error) {
    console.error("Logs error:", error.message);
    await ctx.reply("Could not retrieve admin logs.");
  }
});

// Handle /view ID
bot.command("view", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  const id = Number(ctx.message.text.trim().split(/\s+/)[1]);

  if (!Number.isInteger(id) || id < 1) {
    return ctx.reply("Usage: /view 1");
  }

  try {
    const confession = getConfessionByAnyId(id);

    if (!confession) {
      return ctx.reply("Confession not found.");
    }

    await ctx.reply(
      `📝 CONFESSION #${confession.id}\n\n` +
        `${confession.message}\n\n` +
        `Status: ${confession.status.toUpperCase()}`,
    );
  } catch (error) {
    console.error("View error:", error.message);
    await ctx.reply("Could not retrieve confession.");
  }
});

// Handle /delete ID
bot.command("delete", async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.reply("You are not authorized.");
  }

  const id = Number(ctx.message.text.trim().split(/\s+/)[1]);

  if (!Number.isInteger(id) || id < 1) {
    return ctx.reply("Usage: /delete 1");
  }

  try {
    const confession = getConfessionByAnyId(id);

    if (!confession) {
      return ctx.reply("Confession not found.");
    }

    if (!["approved", "rejected"].includes(confession.status)) {
      return ctx.reply("Only approved or rejected confessions can be deleted.");
    }

    await ctx.reply(
      `⚠️ DELETE CONFESSION #${id}?\n\n` +
        `${confession.message}\n\n` +
        `This action cannot be undone.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "🗑 Confirm Delete",
                callback_data: `delete_${id}`,
              },
              {
                text: "❌ Cancel",
                callback_data: `cancel_delete_${id}`,
              },
            ],
          ],
        },
      },
    );
  } catch (error) {
    console.error("Delete error:", error.message);
    await ctx.reply("Could not prepare deletion.");
  }
});

// Handle delete confirmation
bot.action(/^delete_(\d+)$/, async (ctx) => {
  if (!isCallbackAdmin(ctx)) {
    return ctx.answerCbQuery("You are not authorized.", {
      show_alert: true,
    });
  }

  const id = Number(ctx.match[1]);

  try {
    const deleted = deleteConfession(id);

    if (!deleted) {
      return ctx.answerCbQuery("Confession not found or cannot be deleted.", {
        show_alert: true,
      });
    }

    try {
      logAdminAction("deleted", id, ctx.from.id);
    } catch (logError) {
      console.error("Logging error:", logError.message);
    }

    await ctx.editMessageText(
      `🗑 CONFESSION #${id} DELETED\n\n` +
        `The confession has been removed from storage.`,
    );

    await ctx.answerCbQuery("Confession deleted.");
  } catch (error) {
    console.error("Delete confirmation error:", error.message);

    await ctx.answerCbQuery("Could not delete confession.", {
      show_alert: true,
    });
  }
});

// Handle delete cancellation
bot.action(/^cancel_delete_(\d+)$/, async (ctx) => {
  if (!isCallbackAdmin(ctx)) {
    return ctx.answerCbQuery("You are not authorized.", {
      show_alert: true,
    });
  }

  const id = Number(ctx.match[1]);

  await ctx.editMessageText(`Deletion of confession #${id} cancelled.`);

  await ctx.answerCbQuery("Deletion cancelled.");
});

// Handle confession submissions
bot.on("text", async (ctx) => {
  if (ctx.chat.type !== "private") {
    return;
  }

  const confession = ctx.message.text.trim();

  // Ignore commands
  if (confession.startsWith("/")) {
    return;
  }

  // Validate confession length
  if (confession.length < 3 || confession.length > 1000) {
    return ctx.reply("Your confession must be between 3 and 1000 characters.");
  }

  const userId = ctx.from.id;

  try {
    // Check existing pending or publishing confession
    if (hasActiveConfession(userId)) {
      return ctx.reply(
        "⏳ You already have a confession waiting for review. Please wait until it is reviewed before submitting another.",
      );
    }

    // Save confession with private sender ID
    const savedConfession = saveConfession(confession, userId);

    // Notify admin group
    await bot.telegram.sendMessage(
      ADMIN_CHAT_ID,
      `📝 NEW CONFESSION #${savedConfession.id}\n\n` +
        `${savedConfession.message}\n\nStatus: PENDING`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "✅ Approve",
                callback_data: `approve_${savedConfession.id}`,
              },
              {
                text: "❌ Reject",
                callback_data: `reject_${savedConfession.id}`,
              },
            ],
          ],
        },
      },
    );

    await ctx.reply(
      "Your confession has been received! It will be reviewed before publication.",
    );
  } catch (error) {
    console.error("Processing failed:", error.message);

    await ctx.reply(
      "Sorry, we couldn't process your confession. Please try again later.",
    );
  }
});

// Handle approval and rejection buttons
bot.action(/^(approve|reject)_(\d+)$/, async (ctx) => {
  console.log("Moderation button clicked!");

  if (!isCallbackAdmin(ctx)) {
    return ctx.answerCbQuery("You are not authorized.", {
      show_alert: true,
    });
  }

  const [, action, idText] = ctx.match;
  const id = Number(idText);

  const newStatus = action === "approve" ? "approved" : "rejected";

  try {
    const confession = getConfessionById(id);

    if (!confession) {
      return ctx.answerCbQuery("Already reviewed or confession not found.", {
        show_alert: true,
      });
    }

    if (newStatus === "approved") {
      const reserved = updateConfessionStatus(id, "publishing");

      if (!reserved) {
        return ctx.answerCbQuery("This confession is already being reviewed.", {
          show_alert: true,
        });
      }

      // Publish confession
      try {
        await bot.telegram.sendMessage(
          CHANNEL_USERNAME,
          `🎓 ASSOSA CONFESSIONS\n\n` +
            `${confession.message}\n\n#AssosaConfessions`,
        );
      } catch (publishError) {
        updateConfessionStatus(id, "pending", "publishing");
        throw publishError;
      }

      const approved = updateConfessionStatus(id, "approved", "publishing");

      if (!approved) {
        throw new Error("Could not update confession status to approved.");
      }

      try {
        logAdminAction("approved", id, ctx.from.id);
      } catch (logError) {
        console.error("Logging error:", logError.message);
      }
    } else {
      const rejected = updateConfessionStatus(id, "rejected");

      if (!rejected) {
        throw new Error("Could not update confession status to rejected.");
      }

      try {
        logAdminAction("rejected", id, ctx.from.id);
      } catch (logError) {
        console.error("Logging error:", logError.message);
      }
    }

    await ctx.editMessageText(
      `📝 CONFESSION #${confession.id}\n\n` +
        `${confession.message}\n\n` +
        `Status: ${newStatus.toUpperCase()}`,
    );

    await ctx.answerCbQuery(`Confession ${newStatus}.`);
  } catch (error) {
    console.error("Moderation failed:", error.message);

    await ctx.answerCbQuery(
      "Could not process confession. Check the bot logs.",
      { show_alert: true },
    );
  }
});

// Start Express and register Telegram webhook
async function startServer() {
  try {
    const webhookUrl = `${WEBHOOK_URL.replace(/\/$/, "")}${webhookPath}`;

    await bot.telegram.setWebhook(webhookUrl, {
      secret_token: WEBHOOK_SECRET,
    });

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Assosa Confessions server running on port ${PORT}`);
      console.log("Telegram webhook registered successfully!");
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
