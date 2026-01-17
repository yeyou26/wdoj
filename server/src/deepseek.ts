import { env } from "./env";

const API_URL = "https://api.deepseek.com/chat/completions";

async function callDeepseek(prompt: string, maxTokens: number) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      max_tokens: maxTokens
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`DeepSeek error: ${response.status} ${text}`);
  }

  const data = (await response.json()) as {
    choices: { message: { content: string } }[];
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("DeepSeek returned empty response");
  }
  return content.trim();
}

export async function extractAnswersFromMd(md: string) {
  const prompt =
    "\u6211\u9700\u8981\u4f60\u5e2e\u6211\u5e2e\u6211\u63d0\u53d6\u51fa\u9898\u76ee\u7b54\u6848\uff08\u6ce8\u610f\u4e0d\u542b\u89e3\u6790\uff09\u53ea\u8981\u7b54\u6848\uff1b\u683c\u5f0f\uff1a\u7b2c\u4e00\u7ea7\u7ed3\u6784\u4e3a\u5c0f\u9898\uff081. 2. 3.\uff09\uff0c\u6bcf\u4e2a\u5c0f\u9898\u4e0b\u6709\u4e8c\u7ea7\u7ed3\u6784\uff0c\u6211\u4eec\u79f0\u4e3a\u201c\u95ee\u201d\uff0c\u6ce8\u610f\uff0c\u95ee\u7684\u5212\u5206\u4ee5()\u3001\u2460\u3001\u2160\u7b49\u4e3a\u51c6\uff0c\u4f8b\u5982\u4e00\u4e2a () \u4e0b\u6709\u4e24\u4e2a \u2160\uff0c\u2161\uff0c\u90a3\u4e48\u8fd9\u662f\u4e24\u4e2a\u95ee\uff0c\u8f93\u51fa\u4e2d\uff0c\u6bcf\u4e2a\u5c0f\u9898\u4e00\u884c\uff0c\u6bcf\u884c\u5f00\u5934\u9898\u53f7\u524d\u6dfb\u52a0$\uff0c\u6bcf\u4e2a\u95ee\u7684\u7b54\u6848\u524d\u6dfb\u52a0&\u5206\u5272\uff08\u5f00\u5934\u4e5f\u8981\u6709\uff09\uff0c\u4e0d\u8981\u8f93\u51fa\uff08\uff09\u2160i\u2460\u4e4b\u7c7b\u7684\uff0c\u4f60\u7684\u8f93\u51fa\u5c06\u76f4\u63a5\u7528\u4e8e\u7a0b\u5e8f\u5904\u7406\uff0c\u7edd\u5bf9\u4e0d\u8981\u8f93\u51fa\u4efb\u4f55\u591a\u4f59\u5185\u5bb9\uff0c\u4e0d\u8981\u4fee\u6539\u5220\u9664\u5185\u5bb9\u3002\u683c\u5f0f\u793a\u4f8b\uff1a$1.&2/81&\u5206\u5e03\u5217\u89c1\u89e3\u6790\uff0c10 $2.&\u5206\u5e03\u5217\u89c1\u89e3\u6790\uff0c15/8&0&4/9&8/9&1&\u8bc1\u660e\u89c1\u89e3\u6790 $3.&3e^{-\u221a6}&1-11e^{-10}&1-181e^{-18} $4.&2002_{(3)}&\u5206\u5e03\u5217\u89c1\u89e3\u6790\uff0c12/7&\u8bc1\u660e\u89c1\u89e3\u6790 $5.&1/2&(n-2)/(n-1)&(n-k+1)/(n-k+2)  \u9700\u63d0\u53d6\u7684\u5185\u5bb9\uff1a[\u8f6c\u6362\u540e\u7684md\u5b57\u7b26\u4e32]";

  return callDeepseek(`${prompt}\n\n${md}`, 2048);
}

export async function judgeAnswer(standard: string, userAnswer: string) {
  const prompt = `\u6211\u9700\u8981\u4f60\u6279\u8fd9\u9053\u4e3b\u89c2\u9898\uff0c\u6211\u5c06\u7ed9\u4f60\u6807\u51c6\u7b54\u6848\u548c\u7528\u6237\u7b54\u6848\uff0c\u5982\u679c\u4f60\u8ba4\u4e3a\u4e24\u8005\u76f8\u7b26\uff08\u4ec5\u6709\u683c\u5f0f\u4e0a\u7684\u5dee\u522b\u6216\u65e0\u5dee\u522b\uff09\u5219\u56de\u590dYES\uff0c\u5426\u5219\u56de\u590dNO\u3002\u4e0d\u8981\u56de\u590d\u4efb\u4f55\u5176\u4ed6\u5185\u5bb9\uff0c\u4f60\u53ea\u56de\u590dYES\u6216NO\u3002\u6807\u51c6\u7b54\u6848\uff1a${standard}\u3002\u7528\u6237\u7b54\u6848\uff1a${userAnswer}`;

  const reply = await callDeepseek(prompt, 8);
  return reply.toUpperCase().includes("YES");
}