export function commitIssueNumbers(messages: Iterable<string>): number[] {
  const numbers = new Set<number>();
  for (const message of messages) {
    for (const [, digits] of message.matchAll(
      /(?<![\p{L}\p{N}_./#&])#([1-9]\d*)(?![\p{L}\p{N}_-])/gu,
    )) {
      const number = Number(digits);
      if (Number.isSafeInteger(number)) numbers.add(number);
    }
  }
  return [...numbers];
}
