export function pushBounded<T>(queue: T[], item: T, cap = 32) {
  queue.push(item);
  while (queue.length > cap) queue.shift();
}
