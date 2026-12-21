const chatbotService = require('../services/chatbot.service');
const env = require('../config/env');

function scopedSession(req, rawSessionId) {
  const userPart = req.user?._id ? String(req.user._id) : 'anon';
  const sessPart = String(rawSessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'default';
  return `${userPart}:${sessPart}`;
}

async function sendMessage(req, res, next) {
  try {
    const { sessionId, message } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message text is required' });
    }
    const reply = await chatbotService.handleChatMessage(scopedSession(req, sessionId), message, req.user);
    res.json({ success: true, data: reply });
  } catch (err) {
    next(err);
  }
}

async function history(req, res, next) {
  try {
    const messages = await chatbotService.getChatHistory(scopedSession(req, req.query.sessionId));
    res.json({
      success: true,
      data: {
        messages,
        suggestions: chatbotService.DEFAULT_SUGGESTIONS,
        mode: env.geminiApiKey ? 'gemini-tools' : 'captain-cool-v2',
        geminiConfigured: Boolean(env.geminiApiKey),
        model: env.geminiApiKey ? env.geminiModel : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function status(_req, res) {
  res.json({
    success: true,
    data: {
      geminiConfigured: Boolean(env.geminiApiKey),
      model: env.geminiModel,
      mode: env.geminiApiKey ? 'gemini-tools' : 'captain-cool-v2',
    },
  });
}

async function clear(req, res, next) {
  try {
    await chatbotService.clearChatHistory(scopedSession(req, req.query.sessionId || req.body?.sessionId));
    res.json({ success: true, message: 'Chat history cleared' });
  } catch (err) {
    next(err);
  }
}

module.exports = { sendMessage, history, status, clear };
