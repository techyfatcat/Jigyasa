/*
 * Identity of a player across sockets.
 *
 * A socket.id dies with every refresh or network hiccup, and
 * a display name is not unique, so neither can identify a
 * player. The browser mints one id, keeps it, and the server
 * matches reconnections on it.
 */

const PLAYER_ID_KEY = "jigyasa_player_id";
const PLAYER_NAME_KEY = "jigyasa_player_name";

export function getPlayerId(): string {
  const existing = localStorage.getItem(PLAYER_ID_KEY);

  if (existing) {
    return existing;
  }

  const playerId = crypto.randomUUID();

  localStorage.setItem(PLAYER_ID_KEY, playerId);

  return playerId;
}

/* Read-only variant for screens that must not mint an id. */
export function readPlayerId(): string {
  return localStorage.getItem(PLAYER_ID_KEY) ?? "";
}

export function getPlayerName(): string {
  return localStorage.getItem(PLAYER_NAME_KEY) ?? "";
}

export function setPlayerName(name: string) {
  localStorage.setItem(PLAYER_NAME_KEY, name);
}
