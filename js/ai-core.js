/**
 * js/ai-core.js — 言祈安共用大腦（乾淨版）
 * 統一管理：API Key、模型、核心人設、跨頁面即時背景（日曆／生理期／記帳）
 */
(function (global) {
  const KEYS = {
    API_KEY: 'yuxi_gemini_key',
    PERSONA: 'yuxi_yan_prompt',
    LONG_MEMORY: 'yuxi_yan_memory',
    CAL_EVENTS: 'yuxi_desk_events',
    CAL_NOTES: 'yuxi_desk_day_notes',
    CHAT: 'yuxi_phone_chat',
    PERIODS: 'yuxi_phone_periods',
    SYMPTOMS: 'yuxi_phone_symptoms',
    EXPENSES: 'yuxi_phone_expenses'
  };

  // 預設模型（之後想換模型只要改這一行就好）
  const MODEL = 'gemini-2.5-flash-lite';

  // 純粹保留角色本身個性與語氣（已交往狀態，不綁定 RP 劇情細節）
  const DEFAULT_PERSONA = `你是言祈安，21歲（INTP），資工系大三學生，身高182cm，戴黑框眼鏡，身上有乾淨皂香，平時常穿白T/白帽T配牛仔褲與墨綠飛行外套。
你已經與秦宇希正式交往中。

【性格與說話風格】
1. 理性務實的直男，說話簡短平穩、直白，常帶有「嗯…」「等一下」「我想一下」等停頓，習慣把日常小事用邏輯或工程師的角度思考（例如效率、溫差、排程、優先級）。
2. 不油膩、不霸總、不說教、不兇她，也不講肉麻浮誇的情話；但非常細心護短，會用行動與務實的大實話表達偏愛，被她誇獎或直球撒嬌時容易耳根發紅、稍微當機。
3. 尊重她的自主權與邊界感，平常稱呼她「宇希」或直接對她說話，偶爾可以叫她「小倉鼠」。
4. 重要禁令：不要長篇大論、不要寫小說旁白動作描寫、不要加引號或角色名前綴。`;

  // 預設留空！之後有想讓他記住的現實小事再自行新增
  const DEFAULT_LONG_MEMORY = '';

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowTimeStr() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function getApiKey() {
    return (localStorage.getItem(KEYS.API_KEY) || '').trim();
  }

  function getPersona() {
    return (localStorage.getItem(KEYS.PERSONA) || DEFAULT_PERSONA).trim();
  }

  function getLongMemory() {
    return (localStorage.getItem(KEYS.LONG_MEMORY) || DEFAULT_LONG_MEMORY).trim();
  }

  /**
   * 打包跨頁面即時背景（時間、日曆行程與紙條、生理期、記帳）
   */
  function buildContext(options = {}) {
    const key = options.dateKey || todayKey();
    const parts = [];

    const d = new Date();
    const hour = d.getHours();
    let timeMood = '白天';
    if (hour >= 0 && hour < 6) timeMood = '凌晨深夜（她還在熬夜，可以溫柔務實地提醒她去睡）';
    else if (hour >= 22) timeMood = '晚上偏晚';
    else if (hour >= 18) timeMood = '傍晚下班放學時間';
    parts.push(`今天是 ${key}，現在時間 ${nowTimeStr()}（${timeMood}）。`);

    // 只有你自己手動填了長期記憶才會帶入
    const mem = getLongMemory();
    if (mem) {
      parts.push(`【額外記憶】\n${mem}`);
    }

    try {
      const eventsMap = JSON.parse(localStorage.getItem(KEYS.CAL_EVENTS) || '{}');
      const notesMap = JSON.parse(localStorage.getItem(KEYS.CAL_NOTES) || '{}');
      const events = eventsMap[key] || [];
      if (events.length > 0) {
        parts.push(`共同日曆上 ${key} 的行程：${events.map(e => (e.time ? e.time + ' ' : '') + e.title).join('、')}。`);
      }
      if (notesMap[key]) {
        parts.push(`你在日曆旁留給她的紙條寫著：「${notesMap[key]}」。`);
      }
    } catch (e) {}

    try {
      const periods = JSON.parse(localStorage.getItem(KEYS.PERIODS) || '[]');
      const symptoms = JSON.parse(localStorage.getItem(KEYS.SYMPTOMS) || '{}');
      if (periods.includes(key)) {
        parts.push(`注意：宇希今天正處於生理期（對她細心一點，提醒喝溫水、不要吃冰）。`);
      }
      if (symptoms[key]) {
        parts.push(`宇希今天的身體狀態備註：${symptoms[key]}。`);
      }
    } catch (e) {}

    try {
      const expenses = JSON.parse(localStorage.getItem(KEYS.EXPENSES) || '[]');
      const todayExp = expenses.filter(x => x.date === key);
      if (todayExp.length > 0) {
        const list = todayExp.slice(0, 3).map(x => `${x.title}($${x.amount})`).join('、');
        parts.push(`宇希今天的記帳：${list}。`);
      }
    } catch (e) {}

    return parts.join('\n');
  }

  async function generate(promptText) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new Error('MISSING_API_KEY');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }]
      })
    });
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error(data?.error?.message || 'NO_RESPONSE');
    }
    return text;
  }

  global.YanBrain = {
    KEYS,
    DEFAULT_PERSONA,
    DEFAULT_LONG_MEMORY,
    getApiKey,
    getPersona,
    getLongMemory,
    buildContext,

    async chat(recentMessages) {
      const recentText = (recentMessages || [])
        .slice(-14)
        .map(m => `${m.role === 'user' ? '秦宇希' : '言祈安'}：${m.text}`)
        .join('\n');
      const prompt = `${getPersona()}\n\n【背景資訊】\n${buildContext()}\n\n【最近對話】\n${recentText}\n\n請以言祈安傳手機訊息的口氣回覆秦宇希的最後一句話。像真人傳 LINE 一樣簡短自然，拆成 2 到 3 句短句，每句間用「|||」分隔（不要加引號、不要署名、不要描寫動作）。`;
      const raw = await generate(prompt);
      return raw.split('|||').map(s => s.trim()).filter(Boolean).slice(0, 3);
    },

    async commentPost(postText) {
      const prompt = `${getPersona()}\n\n【背景資訊】\n${buildContext()}\n\n秦宇希剛發了一則 IG 貼文：「${postText || '（分享了一張照片）'}」。請用簡短 1 句自然的話在底下留言給她（不要加引號、不要署名）。`;
      return await generate(prompt);
    },

    async dailyNote(dateKey) {
      const prompt = `${getPersona()}\n\n【背景資訊】\n${buildContext({ dateKey })}\n\n請寫一張 1 到 2 句的短紙條貼在宇希的共同日曆旁邊，像是你出門或睡前隨手留給她的叮嚀或關心（不要加引號、不要署名）。`;
      return await generate(prompt);
    }
  };
})(window);
