require("dotenv").config()
const { Telegraf, Markup } = require("telegraf")
const http = require("http")

// 10 вопросов (Maslach-подобные блоки)
const QUESTIONS = [
  // Эмоциональное истощение
  {
    text: "За последние 2 недели ты часто чувствовал(а) сильную усталость даже после отдыха?",
    block: "exhaustion",
  },
  {
    text: "К концу дня у тебя часто не остаётся энергии ни на что, кроме базовых дел?",
    block: "exhaustion",
  },
  {
    text: "Ты чувствуешь эмоциональное опустошение из-за работы или учёбы?",
    block: "exhaustion",
  },
  {
    text: "Мысль о начале рабочего дня вызывает напряжение или тяжесть?",
    block: "exhaustion",
  },

  // Цинизм / дистанцирование
  {
    text: "Ты стал(а) более равнодушным(ой) к людям, с которыми работаешь или учишься?",
    block: "cynicism",
  },
  { text: "Ты чаще думаешь: «какой смысл стараться»?", block: "cynicism" },
  {
    text: "Тебе хочется минимизировать общение и взаимодействие по работе?",
    block: "cynicism",
  },

  // Эффективность (снижение)
  {
    text: "Тебе кажется, что ты стал(а) работать хуже, чем раньше?",
    block: "efficiency",
  },
  {
    text: "Даже простые задачи стали даваться сложнее, чем раньше?",
    block: "efficiency",
  },
  {
    text: "Ты реже чувствуешь удовлетворение от выполненной работы?",
    block: "efficiency",
  },
]

function analyzeResult(scores) {
  const total = scores.exhaustion + scores.cynicism + scores.efficiency

  if (total <= 3) {
    return {
      level: "Низкий риск выгорания",
      text:
        "Сейчас твой уровень выгорания выглядит низким.\n" +
        "Это не значит, что усталости нет вообще — но ресурсы пока восстанавливаются.\n\n" +
        "Важно продолжать:\n" +
        "— держать границы между работой и отдыхом\n" +
        "— не игнорировать сигналы усталости\n" +
        "— регулярно восстанавливаться, а не «дожимать себя»",
    }
  }

  if (total <= 6) {
    return {
      level: "Умеренный риск выгорания",
      text:
        "Похоже, что ты находишься в зоне повышенной нагрузки.\n" +
        "Это состояние часто появляется, когда отдых откладывается «на потом».\n\n" +
        "Рекомендации:\n" +
        "— временно сократить лишние задачи\n" +
        "— добавить осознанный отдых в расписание\n" +
        "— честно оценить, что сейчас забирает больше всего энергии\n\n" +
        "Если ничего не менять, состояние может усилиться.",
    }
  }

  return {
    level: "Высокий риск выгорания",
    text:
      "Результат говорит о выраженных признаках выгорания.\n" +
      "Это не «слабость» и не «лень», а реакция психики на длительную перегрузку.\n\n" +
      "Что важно сейчас:\n" +
      "— по возможности снизить нагрузку\n" +
      "— восстановить сон и базовый режим\n" +
      "— не оставаться с этим в одиночку\n\n" +
      "Если состояние держится больше 2–4 недель, разговор со специалистом может сильно помочь.",
  }
}

// --- BOT SETUP ---
const BOT_TOKEN = process.env.BOT_TOKEN
if (!BOT_TOKEN) {
  throw new Error("BOT_TOKEN не задан. Добавь его в переменные окружения.")
}

const bot = new Telegraf(BOT_TOKEN)

// Прогресс пользователей (в памяти)
const sessions = new Map()

function startTest(ctx) {
  sessions.set(ctx.from.id, {
    step: 0,
    scores: { exhaustion: 0, cynicism: 0, efficiency: 0 },
  })
  return askQuestion(ctx)
}

function askQuestion(ctx) {
  const s = sessions.get(ctx.from.id)
  if (!s) return ctx.reply("Напиши /test чтобы начать тест.")

  const q = QUESTIONS[s.step]

  return ctx.reply(
    `Вопрос ${s.step + 1}/${QUESTIONS.length}:\n${q.text}`,
    Markup.inlineKeyboard([
      Markup.button.callback("✅ Да", "YES"),
      Markup.button.callback("❌ Нет", "NO"),
    ])
  )
}

function finishTest(ctx) {
  const s = sessions.get(ctx.from.id)
  if (!s) return ctx.reply("Сессия не найдена. Напиши /test.")

  const total = s.scores.exhaustion + s.scores.cynicism + s.scores.efficiency
  const { level, text } = analyzeResult(s.scores)

  sessions.delete(ctx.from.id)

  return ctx.reply(
    `Результат теста ✅\n\n` +
      `Баллы: ${total}/${QUESTIONS.length}\n` +
      `Уровень: *${level}*\n\n` +
      `${text}\n\n` +
      `Хочешь пройти ещё раз? Напиши /test`,
    { parse_mode: "Markdown" }
  )
}

// Команды
bot.start((ctx) =>
  ctx.reply(
    "Привет! Это мини-тест на профессиональное выгорание (10 вопросов, ответы Да/Нет).\n\n" +
      "Напиши /test чтобы начать."
  )
)

bot.command("test", (ctx) => startTest(ctx))
bot.command("restart", (ctx) => startTest(ctx))

// Ответы кнопками
bot.action(["YES", "NO"], async (ctx) => {
  const s = sessions.get(ctx.from.id)
  if (!s) {
    await ctx.answerCbQuery()
    return ctx.reply("Тест не запущен. Напиши /test.")
  }

  const answerYes = ctx.callbackQuery.data === "YES"
  if (answerYes) {
    const block = QUESTIONS[s.step].block
    s.scores[block]++
  }

  s.step++
  await ctx.answerCbQuery()

  if (s.step >= QUESTIONS.length) return finishTest(ctx)
  return askQuestion(ctx)
})

// Логи ошибок (полезно на Railway)
bot.catch((err) => {
  console.error("Bot error:", err)
})

bot.launch()
console.log("Bot is running...")

process.once("SIGINT", () => bot.stop("SIGINT"))
process.once("SIGTERM", () => bot.stop("SIGTERM"))

http
  .createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" })
    res.end("OK")
  })
  .listen(process.env.PORT || 3000, () => {
    console.log("Healthcheck listening on", process.env.PORT || 3000)
  })