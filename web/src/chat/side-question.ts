export const sideQuestion = /^\/btw(?:\s+([\s\S]*))?$/;

export interface Exchange {
  question: string;
  answer: string;
}

export function withEarlier(question: string, earlier: Exchange[]): string {
  if (!earlier.length) return question;
  const past = earlier.slice(-3).map((e) => `Question: ${e.question}\nAnswer: ${e.answer.slice(0, 2000)}`);
  return `Earlier side questions and answers:\n\n${past.join('\n\n')}\n\nNew side question: ${question}`;
}
