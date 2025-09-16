/**
 * Gerencia clientes (bots) e tokens inválidos por grupo.
 * Também fornece uma fila simples para IDENTIFY global (rate-limit).
 */

const clientsMap = new Map(); // group => Map(token => clientInstance)
const invalidTokensMap = new Map(); // group => Set(tokens)
let currentGroup = "337";

let lastIdentify = 0;
import { CONFIG } from "../config/config.js";

/**
 * Returns Map for group
 */
function getClients(group = currentGroup) {
  if (!clientsMap.has(group)) clientsMap.set(group, new Map());
  return clientsMap.get(group);
}

function getInvalidTokensSet(group = currentGroup) {
  if (!invalidTokensMap.has(group)) invalidTokensMap.set(group, new Set());
  return invalidTokensMap.get(group);
}

function setCurrentGroup(group) {
  if (typeof group !== "string" || !group.trim())
    throw new Error("Grupo inválido");
  currentGroup = group;
}

function getCurrentGroup() {
  return currentGroup;
}

function resetGroup(group) {
  getClients(group).clear();
  getInvalidTokensSet(group).clear();
}

function removeClient(token, group = currentGroup) {
  const clients = getClients(group);
  if (clients.has(token)) clients.delete(token);
}

function getAllGroups() {
  return Array.from(clientsMap.keys());
}

/**
 * Waits until IDENTIFY_COOLDOWN_MS has passed since last IDENTIFY.
 * Should be awaited before sending an IDENTIFY (global rate-limit guard).
 */
async function waitIdentifySlot() {
  const cooldown = CONFIG.IDENTIFY_COOLDOWN_MS ?? 6000;
  const now = Date.now();
  const elapsed = now - lastIdentify;
  if (elapsed < cooldown) {
    await new Promise((res) => setTimeout(res, cooldown - elapsed));
  }
  lastIdentify = Date.now();
}

export {
  getClients,
  getInvalidTokensSet,
  setCurrentGroup,
  getCurrentGroup,
  resetGroup,
  getAllGroups,
  removeClient,
  waitIdentifySlot,
};
