export function published(org: string, event: string, config = process.env.PUBLIC_LEADERBOARDS) {
  if (!config) return false;
  const pairs = config.toLowerCase().split(",").map(pair => pair.trim());
  const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
  const valid = new RegExp("^" + uuid + ":" + uuid + "$");
  return pairs.every(pair => valid.test(pair)) && pairs.includes((org + ":" + event).toLowerCase());
}

export function publicRanks(rows: { team_name: string; rank: number; score: number }[]) {
  return rows.map(({ team_name, rank, score }) => ({ team_name, rank, score }));
}
