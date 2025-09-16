import fs from "fs/promises";
import chalk from "chalk";
import path from "path";
import { getInvalidTokensSet } from "../Models/clientManager.js";
import { CONFIG } from "../config/config.js";

const LOG_FILE = path.resolve(CONFIG.LOG_FILE_PATH || "./system.log");

export function getRandomDevice() {
  const clientDevices = [
    {
      os: "iOS",
      browser: "Discord iOS",
      device: "mobile",
      user_agent: "Discord/iphone (iOS 16.0; Build/1.0.0)",
      version: "1.0.0",
      build_number: 300000,
    },
    {
      os: "Android",
      browser: "Discord Android",
      device: "mobile",
      user_agent: "DiscordAndroid/xx (Android 13)",
      version: "1.0.0",
      build_number: 400000,
    },
  ];
  return clientDevices[Math.floor(Math.random() * clientDevices.length)];
}

/**
 * Simple leveled logger (async append to file) - non-blocking for console
 */
export async function log(message, level = "info") {
  // respect LOG_LEVEL: simple priority map
  const levels = { debug: 0, info: 1, warn: 2, error: 3 };
  const configured = CONFIG.LOG_LEVEL || "info";
  if (levels[level] < levels[configured]) return;

  const ts = new Date().toLocaleString();
  const prefix = `[${level.toUpperCase()}][${ts}]`;
  const text = `${prefix} ${message}`;

  // console output (colored)
  try {
    if (level === "error") console.log(chalk.red(text));
    else if (level === "warn") console.log(chalk.yellow(text));
    else if (level === "debug") console.log(chalk.gray(text));
    else console.log(chalk.green(text));
  } catch {
    // ignore console color errors
    console.log(text);
  }

  if (CONFIG.LOG_TO_FILE) {
    // append in background, don't await
    fs.appendFile(LOG_FILE, text + "\n").catch(() => {});
  }
}

export async function readTokens(filePath) {
  try {
    const content = await fs.readFile(filePath, "utf-8");
    return content
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
  } catch (err) {
    await log(`Erro ao ler tokens (${filePath}): ${err.message}`, "error");
    return [];
  }
}

export async function saveInvalidTokensFile(group) {
  if (!group) {
    await log("Grupo não especificado para salvar tokens inválidos.", "warn");
    return;
  }

  const invalidTokensSet = getInvalidTokensSet(group);
  if (!invalidTokensSet || invalidTokensSet.size === 0) {
    await log(`Nenhum token inválido no grupo ${group}.`, "info");
    return;
  }

  const filePath = `./tokens_invalidos_${group}.txt`;
  await fs.writeFile(
    filePath,
    Array.from(invalidTokensSet).join("\n"),
    "utf-8"
  );
  await log(
    `Arquivo ${filePath} salvo com ${invalidTokensSet.size} tokens inválidos.`,
    "info"
  );

  // limpa tokens originais
  await clearInvalidTokensFile(group);
}

export async function clearInvalidTokensFile(group) {
  if (!group) {
    await log("Grupo não especificado para limpeza.", "warn");
    return;
  }

  const tokensFile = `./tokens_${group}.txt`;
  try {
    await fs.access(tokensFile);
  } catch {
    await log(`Arquivo ${tokensFile} não encontrado para limpeza.`, "warn");
    return;
  }

  const tokens = await readTokens(tokensFile);
  const invalidTokensSet = getInvalidTokensSet(group);
  const validTokens = tokens.filter((t) => !invalidTokensSet.has(t));
  await fs.writeFile(tokensFile, validTokens.join("\n"), "utf-8");
  await log(
    `Arquivo ${tokensFile} atualizado. Removidos ${
      tokens.length - validTokens.length
    } tokens inválidos. Restaram ${validTokens.length} válidos.`,
    "info"
  );
}

export function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}
