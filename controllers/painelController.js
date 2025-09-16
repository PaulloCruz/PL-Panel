import fs from "fs/promises";
import inquirer from "inquirer";
import chalk from "chalk";
import ora from "ora";
import Table from "cli-table3";
import path from "path";

import { CONFIG } from "../config/config.js";
import {
  log,
  readTokens,
  sleep,
  saveInvalidTokensFile,
} from "../utils/helpers.js";

import { DiscordVoiceJoiner } from "./DiscordVoiceJoiner.js";

import {
  getClients,
  getInvalidTokensSet,
  setCurrentGroup,
  getCurrentGroup,
  resetGroup,
} from "../Models/clientManager.js";

const PRESETS_PATH = path.join("presets", "rich_presences.json");

function formatDuration(ms) {
  if (!ms || ms < 0) return "-";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m}m ${s}s`;
}

async function selectGroup() {
  const { group } = await inquirer.prompt([
    {
      type: "list",
      name: "group",
      message: "Selecione o grupo de tokens para gerenciar:",
      choices: ["337", "556"],
      default: getCurrentGroup(),
    },
  ]);

  try {
    setCurrentGroup(group);
  } catch (e) {
    log(`Erro ao selecionar grupo: ${e.message}`, "error");
  }

  return group;
}

async function loadPresets() {
  try {
    const content = await fs.readFile(PRESETS_PATH, "utf-8");
    return JSON.parse(content);
  } catch {
    return {};
  }
}

async function savePreset(title, data) {
  const presets = await loadPresets();
  presets[title] = data;
  await fs.mkdir(path.dirname(PRESETS_PATH), { recursive: true });
  await fs.writeFile(PRESETS_PATH, JSON.stringify(presets, null, 2));
}

function applyPresence(client, activityPayload) {
  if (!client.invalidToken && client.socket?.readyState === 1) {
    try {
      const payload = {
        op: 3,
        d: {
          since: Date.now(),
          activities: [activityPayload],
          status: "online",
          afk: false,
        },
      };
      console.log(
        "Payload enviado para rich presence:",
        JSON.stringify(payload, null, 2)
      );
      client.send(payload);
      log(`Rich Presence atualizado para ${client.user?.username}`, "success");
    } catch (err) {
      log(
        `Erro ao enviar presença para ${client.user?.username}: ${err.message}`,
        "error"
      );
    }
  } else {
    log(
      `Client ${
        client.user?.username || "(desconhecido)"
      } não está pronto para receber presença`,
      "warn"
    );
  }
}

async function changeRichPresence() {
  await selectGroup();
  const clients = getClients();

  if (clients.size === 0) {
    return log("Nenhum token conectado nesse grupo.", "warn");
  }

  const { usePreset } = await inquirer.prompt([
    {
      type: "confirm",
      name: "usePreset",
      message: "Deseja usar um preset salvo?",
      default: false,
    },
  ]);

  let activityPayload;

  if (usePreset) {
    const presets = await loadPresets();
    const titles = Object.keys(presets);

    if (titles.length === 0) {
      return log("Nenhum preset salvo encontrado.", "warn");
    }

    const { selectedTitle } = await inquirer.prompt([
      {
        type: "list",
        name: "selectedTitle",
        message: "Escolha um preset:",
        choices: titles,
      },
    ]);

    activityPayload = presets[selectedTitle];
  } else {
    const activityTypes = [
      { name: "Jogando", value: 0 },
      { name: "Transmitindo", value: 1 },
      { name: "Ouvindo", value: 2 },
      { name: "Assistindo", value: 3 },
      { name: "Competindo", value: 5 },
      { name: "Personalizado", value: -1 },
    ];

    const { type } = await inquirer.prompt([
      {
        type: "list",
        name: "type",
        message: "Tipo de atividade:",
        choices: activityTypes,
      },
    ]);

    let customType = type;
    if (type === -1) {
      const { customTypeInput } = await inquirer.prompt([
        {
          type: "input",
          name: "customTypeInput",
          message: "Digite o número do tipo customizado (ex: 0 para Jogando):",
          validate: (input) =>
            /^\d+$/.test(input) ? true : "Digite apenas números válidos.",
        },
      ]);
      customType = parseInt(customTypeInput, 10);
    }

    const {
      name,
      details,
      state,
      useTimestamps,
      application_id,
      large_image,
      large_text,
      addButtons,
    } = await inquirer.prompt([
      { type: "input", name: "name", message: "Nome do jogo/atividade:" },
      { type: "input", name: "details", message: "Detalhes (opcional):" },
      { type: "input", name: "state", message: "Estado (opcional):" },
      {
        type: "confirm",
        name: "useTimestamps",
        message: "Deseja adicionar timestamps (como 'iniciado agora')?",
        default: false,
      },
      {
        type: "input",
        name: "application_id",
        message: "Digite o Application ID da sua app no Discord:",
        validate: (input) => (input.length > 0 ? true : "Obrigatório"),
      },
      {
        type: "input",
        name: "large_image",
        message:
          "Digite o nome da imagem (large_image) que você subiu no Discord (sem extensão):",
        validate: (input) => (input.length > 0 ? true : "Obrigatório"),
      },
      {
        type: "input",
        name: "large_text",
        message:
          "Digite o texto que aparece ao passar o mouse na imagem (large_text):",
        default: "",
      },
      {
        type: "confirm",
        name: "addButtons",
        message: "Deseja adicionar botões (até 2)?",
        default: false,
      },
    ]);

    let buttons = [];
    if (addButtons) {
      const buttonData = await inquirer.prompt([
        {
          type: "input",
          name: "button1Label",
          message: "Texto do botão 1:",
          validate: (input) =>
            input.length > 0 ? true : "Digite um texto para o botão",
        },
        {
          type: "input",
          name: "button1Url",
          message: "URL do botão 1:",
          validate: (input) =>
            /^https?:\/\//.test(input) ? true : "Digite uma URL válida",
        },
        {
          type: "confirm",
          name: "hasButton2",
          message: "Deseja adicionar um segundo botão?",
          default: false,
        },
      ]);

      buttons.push({
        label: buttonData.button1Label,
        url: buttonData.button1Url,
      });

      if (buttonData.hasButton2) {
        const button2Data = await inquirer.prompt([
          {
            type: "input",
            name: "button2Label",
            message: "Texto do botão 2:",
            validate: (input) =>
              input.length > 0 ? true : "Digite um texto para o botão",
          },
          {
            type: "input",
            name: "button2Url",
            message: "URL do botão 2:",
            validate: (input) =>
              /^https?:\/\//.test(input) ? true : "Digite uma URL válida",
          },
        ]);
        buttons.push({
          label: button2Data.button2Label,
          url: button2Data.button2Url,
        });
      }
    }

    // Correção: buttons enviados no formato correto, removendo metadata
    activityPayload = {
      name,
      type: customType,
      details: details || undefined,
      state: state || undefined,
      timestamps: useTimestamps ? { start: Date.now() } : undefined,
      application_id,
      assets: {
        large_image,
        large_text,
      },
      buttons: buttons.length > 0 ? buttons : undefined,
    };

    const { saveAsPreset } = await inquirer.prompt([
      {
        type: "confirm",
        name: "saveAsPreset",
        message: "Deseja salvar essa presença como preset?",
        default: false,
      },
    ]);

    if (saveAsPreset) {
      const { presetTitle } = await inquirer.prompt([
        {
          type: "input",
          name: "presetTitle",
          message: "Digite um título para o preset:",
        },
      ]);
      await savePreset(presetTitle, activityPayload);
      log(`Preset "${presetTitle}" salvo com sucesso.`, "success");
    }
  }

  const { scope } = await inquirer.prompt([
    {
      type: "list",
      name: "scope",
      message: "Deseja aplicar a presença em:",
      choices: ["Um token específico", "Todos os tokens conectados"],
    },
  ]);

  if (scope === "Todos os tokens conectados") {
    for (const client of clients.values()) {
      applyPresence(client, activityPayload);
      await sleep(100);
    }
  } else {
    const availableClients = Array.from(clients.values()).filter(
      (c) => !c.invalidToken
    );

    if (!availableClients.length) {
      return log("Nenhum token conectado para aplicar presença.", "warn");
    }

    const { selectedIndex } = await inquirer.prompt([
      {
        type: "list",
        name: "selectedIndex",
        message: "Escolha o token:",
        choices: availableClients.map((c) => ({
          name: `${c.index} - ${c.user?.username || "(Desconhecido)"}`,
          value: c.index,
        })),
      },
    ]);

    const selectedClient = availableClients.find(
      (c) => c.index === selectedIndex
    );
    if (selectedClient) {
      applyPresence(selectedClient, activityPayload);
    } else {
      log("Token não encontrado.", "error");
    }
  }
}

async function sendVoiceStateUpdate(
  client,
  { selfMute = false, selfVideo = false, channelId = null }
) {
  if (client.invalidToken || !client.isConnected) return;

  try {
    client.send({
      op: 4,
      d: {
        guild_id: CONFIG.GUILD_ID[getCurrentGroup()],
        channel_id: channelId || CONFIG.VOICE_CHANNEL_ID[getCurrentGroup()],
        self_mute: selfMute,
        self_deaf: false,
        self_video: selfVideo,
      },
    });
    log(
      `${
        client.user?.username || `Token ${client.index}`
      } atualizado: mute=${selfMute}, vídeo=${selfVideo}, canal=${
        channelId || "padrão"
      }`,
      "success"
    );
  } catch (err) {
    log(
      `Erro ao enviar atualização para ${client.user?.username}: ${err.message}`,
      "error"
    );
  }
}

async function connectTokens() {
  await selectGroup();
  const group = getCurrentGroup();
  const tokensFile = `./tokens_${group}.txt`;
  let tokens = await readTokens(tokensFile);

  const invalidSet = getInvalidTokensSet(group);
  tokens = tokens.filter((t) => !invalidSet.has(t));

  const toConnect = tokens.slice(0, CONFIG.MAX_VOICE_CHANNEL_CONNECTIONS);
  if (!toConnect.length) return log("Nenhum token para conectar.", "warn");

  const SPACING_MS = parseInt(process.env.IDENTIFY_SPACING_MS, 10) || 1000;

  let idx = 0;
  for (const token of toConnect) {
    idx++;
    try {
      const client = new DiscordVoiceJoiner(token, `${Date.now()}-${idx}`, group);
      getClients(group).set(token, client);
      client.connect();
      log(`Iniciada conexão para token ${idx}`, "info");
    } catch (err) {
      log(`Erro ao iniciar client: ${err.message}`, "error");
    }
    await sleep(SPACING_MS); // evita burst IDENTIFY
  }

  log(`${toConnect.length} tokens iniciados (grupo ${group}).`, "success");
}


async function disconnectTokens() {
  const group = getCurrentGroup();
  const clients = getClients(group);

  if (!clients.size) return log("Nenhum token está conectado.", "warn");

  for (const client of clients.values()) {
    if (client && typeof client.disconnect === "function") {
      await client.disconnect();
      log(`Token ${client.index} desconectado.`, "info");
    } else {
      log(`Cliente inválido ou sem método disconnect`, "warn");
    }
  }

  clients.clear();

  log(`Todos os tokens do grupo ${group} foram desconectados.`, "success");
}

async function reconnectAllTokens() {
  await selectGroup();
  const group = getCurrentGroup();
  const clients = getClients(group);

  if (!clients.size) {
    return log("Nenhum token para reconectar.", "warn");
  }

  const tokens = Array.from(clients.keys());
  log(`Reconectando ${tokens.length} tokens do grupo ${group}...`, "info");

  // Desconectar todos
  for (const client of clients.values()) {
    await client.disconnect();
    await sleep(150);
  }

  clients.clear();

  // Reconectar todos
  let index = 1;
  for (const token of tokens) {
    try {
      const client = new DiscordVoiceJoiner(token, index++, group);
      clients.set(token, client);
      await sleep(CONFIG.CONNECTION_DELAY_MS || 500);
    } catch (err) {
      log(`Erro ao reconectar token ${index - 1}: ${err.message}`, "error");
    }
  }

  await saveInvalidTokensFile(group);
  log(`Todos os tokens do grupo ${group} foram reconectados.`, "success");
}

async function showStatus() {
  const group = getCurrentGroup();
  const clients = getClients(group);

  const connectedTable = new Table({
    head: ["#", "Usuário", "Estado", "Ping", "Tempo conectado"],
    colWidths: [5, 25, 15, 12, 20],
  });
  const connectingTable = new Table({
    head: ["#", "Usuário", "Estado"],
    colWidths: [5, 25, 15],
  });
  const invalidTable = new Table({
    head: ["#", "Token Índice"],
    colWidths: [5, 15],
  });

  let connIndex = 1,
    connctIndex = 1,
    invIndex = 1;

  // Organiza para manter consistência na ordem
  const sortedClients = Array.from(clients.values()).sort((a, b) => {
    if (a.isConnected && !b.isConnected) return -1;
    if (!a.isConnected && b.isConnected) return 1;
    if (a.invalidToken && !b.invalidToken) return 1;
    if (!a.invalidToken && b.invalidToken) return -1;
    return a.index - b.index;
  });

  for (const client of sortedClients) {
    if (client.invalidToken) {
      invalidTable.push([invIndex++, client.index]);
    } else if (client.isConnected) {
      let pingColor = chalk.green;
      if (client.lastPing >= 400) pingColor = chalk.red;
      else if (client.lastPing >= 150) pingColor = chalk.yellow;

      connectedTable.push([
        connIndex++,
        client.user?.username || "(Desconhecido)",
        chalk.green("Em voz"),
        client.lastPing != null ? pingColor(`${client.lastPing} ms`) : "--",
        client.connectedAt
          ? formatDuration(Date.now() - client.connectedAt)
          : "--",
      ]);
    } else if (client.isReady && !client.isConnected) {
      connectingTable.push([
        connctIndex++,
        client.user?.username || "(Desconhecido)",
        chalk.yellow("Conectando..."),
      ]);
    }
  }

  console.log(chalk.bold(`\n📊 Status dos tokens - Grupo ${group}`));
  console.log(chalk.gray("─────────────────────────────────────────────"));

  console.log(chalk.bold("\n✅ Conectados:"));
  console.log(connectedTable.toString() || "  (nenhum)");

  console.log(chalk.bold("\n🟡 Conectando:"));
  console.log(connectingTable.toString() || "  (nenhum)");

  console.log(chalk.bold("\n❌ Inválidos:"));
  console.log(invalidTable.toString() || "  (nenhum)");

  await inquirer.prompt([
    {
      type: "input",
      name: "continue",
      message: chalk.gray("\nPressione Enter para voltar ao menu..."),
    },
  ]);
}

async function reloadTokensFromFile() {
  const group = getCurrentGroup();
  await saveInvalidTokensFile(group);

  const tokensFile = `./tokens_${group}.txt`;
  const tokensOnDisk = await readTokens(tokensFile);
  const clients = getClients(group);

  const currentTokens = Array.from(clients.keys());
  const toAdd = tokensOnDisk.filter((t) => !currentTokens.includes(t));
  const toRemove = currentTokens.filter((t) => !tokensOnDisk.includes(t));

  for (const token of toRemove) {
    const client = clients.get(token);
    await client?.disconnect();
    clients.delete(token);
    log(`Token ${client?.index} removido e desconectado.`, "warn");
  }

  let nextIndex = clients.size + 1;
  for (const token of toAdd.slice(
    0,
    CONFIG.MAX_VOICE_CHANNEL_CONNECTIONS - clients.size
  )) {
    try {
      const client = new DiscordVoiceJoiner(token, nextIndex++, group);
      clients.set(token, client);
      await sleep(CONFIG.CONNECTION_DELAY_MS || 500);
    } catch (err) {
      log(`Erro ao conectar token durante reload: ${err.message}`, "error");
    }
  }

  log(
    `Reload concluído: ${toAdd.length} adicionados, ${toRemove.length} removidos.`,
    "success"
  );
}

async function disconnectSpecificToken() {
  await selectGroup();

  const clients = getClients();

  const availableClients = Array.from(clients.values()).filter(
    (c) => !c.invalidToken
  );

  if (!availableClients.length) {
    return log("Nenhum token conectado para desconectar.", "warn");
  }

  const { selectedIndex } = await inquirer.prompt([
    {
      type: "list",
      name: "selectedIndex",
      message: "Escolha o token para desconectar do canal de voz:",
      choices: availableClients.map((c) => ({
        name: `${c.index} - ${c.user?.username || "(Desconhecido)"}`,
        value: c.index,
      })),
    },
  ]);

  const selectedClient = availableClients.find(
    (c) => c.index === selectedIndex
  );

  if (selectedClient && selectedClient.isConnected) {
    await selectedClient.disconnect();
    log(
      `Token ${selectedClient.index} (${selectedClient.user?.username}) desconectado do canal de voz.`,
      "success"
    );
  } else {
    log("Token já está desconectado ou não encontrado.", "warn");
  }
}

async function muteUnmuteAll(mute) {
  await selectGroup();

  const clients = getClients();

  if (!clients.size) {
    return log("Nenhum token está conectado.", "warn");
  }

  for (const client of clients.values()) {
    if (!client.invalidToken && client.isConnected) {
      client.selfMute = mute;
      await sendVoiceStateUpdate(client, {
        selfMute: mute,
        selfVideo: client.selfVideo || false,
      });
      await sleep(200);
    }
  }
}

async function muteUnmuteSpecific(mute) {
  await selectGroup();

  const clients = getClients();

  const availableClients = Array.from(clients.values()).filter(
    (c) => !c.invalidToken && c.isConnected
  );

  if (!availableClients.length) {
    return log("Nenhum token conectado para alterar mute/unmute.", "warn");
  }

  const { selectedIndex } = await inquirer.prompt([
    {
      type: "list",
      name: "selectedIndex",
      message: mute
        ? "Escolha o token para mutar:"
        : "Escolha o token para desmutar:",
      choices: availableClients.map((c) => ({
        name: `${c.index} - ${c.user?.username || "(Desconhecido)"}`,
        value: c.index,
      })),
    },
  ]);

  const selectedClient = availableClients.find(
    (c) => c.index === selectedIndex
  );

  if (selectedClient) {
    selectedClient.selfMute = mute;
    await sendVoiceStateUpdate(selectedClient, {
      selfMute: mute,
      selfVideo: selectedClient.selfVideo || false,
    });
    log(
      `Token ${selectedClient.index} (${selectedClient.user?.username}) ${
        mute ? "mutado" : "desmutado"
      }.`,
      "success"
    );
  } else {
    log("Token não encontrado.", "error");
  }
}

async function toggleCameraAll(enable) {
  await selectGroup();

  const clients = getClients();

  if (!clients.size) {
    return log("Nenhum token está conectado.", "warn");
  }

  for (const client of clients.values()) {
    if (!client.invalidToken && client.isConnected) {
      client.selfVideo = enable;
      await sendVoiceStateUpdate(client, {
        selfMute: client.selfMute || false,
        selfVideo: enable,
      });
      await sleep(200);
    }
  }
}

async function toggleCameraSpecific(enable) {
  await selectGroup();

  const clients = getClients();

  const availableClients = Array.from(clients.values()).filter(
    (c) => !c.invalidToken && c.isConnected
  );

  if (!availableClients.length) {
    return log("Nenhum token conectado para alterar câmera.", "warn");
  }

  const { selectedIndex } = await inquirer.prompt([
    {
      type: "list",
      name: "selectedIndex",
      message: enable
        ? "Escolha o token para ligar a câmera:"
        : "Escolha o token para desligar a câmera:",
      choices: availableClients.map((c) => ({
        name: `${c.index} - ${c.user?.username || "(Desconhecido)"}`,
        value: c.index,
      })),
    },
  ]);

  const selectedClient = availableClients.find(
    (c) => c.index === selectedIndex
  );

  if (selectedClient) {
    selectedClient.selfVideo = enable;
    await sendVoiceStateUpdate(selectedClient, {
      selfMute: selectedClient.selfMute || false,
      selfVideo: enable,
    });
    log(
      `Token ${selectedClient.index} (${
        selectedClient.user?.username
      }) câmera ${enable ? "ligada" : "desligada"}.`,
      "success"
    );
  } else {
    log("Token não encontrado.", "error");
  }
}

async function changeVoiceChannelAll() {
  await selectGroup();
  const clients = getClients(getCurrentGroup());

  const availableClients = Array.from(clients.values()).filter(
    (c) => !c.invalidToken && c.isConnected
  );

  if (!availableClients.length) {
    return log("Nenhum token conectado para alterar canal de voz.", "warn");
  }

  const { method } = await inquirer.prompt([
    {
      type: "list",
      name: "method",
      message: "Como deseja selecionar o canal?",
      choices: [
        { name: "Escolher da lista do CONFIG", value: "list" },
        { name: "Digitar ID manualmente", value: "manual" },
      ],
    },
  ]);

  let channelId;
  if (method === "list") {
    const channels = Object.entries(CONFIG.VOICE_CHANNEL_ID).map(
      ([grp, ch]) => ({
        name: `${grp} - ${ch}`,
        value: ch,
      })
    );
    ({ channelId } = await inquirer.prompt([
      {
        type: "list",
        name: "channelId",
        message: "Escolha o novo canal de voz:",
        choices: channels,
      },
    ]));
  } else {
    ({ channelId } = await inquirer.prompt([
      {
        type: "input",
        name: "channelId",
        message: "Digite o ID do canal de voz:",
        validate: (input) => (input.length > 0 ? true : "Digite um ID válido"),
      },
    ]));
  }

  for (const client of availableClients) {
    client.joinVoice(channelId); // ✅ agora atualiza currentChannelId
    await sleep(150);
  }

  log(
    `Todos os tokens conectados mudaram para o canal ${channelId}.`,
    "success"
  );
}

async function changeVoiceChannelSpecific() {
  await selectGroup();
  const clients = getClients(getCurrentGroup());

  const availableClients = Array.from(clients.values()).filter(
    (c) => !c.invalidToken && c.isConnected
  );

  if (!availableClients.length) {
    return log("Nenhum token conectado para alterar canal de voz.", "warn");
  }

  const { selectedIndex } = await inquirer.prompt([
    {
      type: "list",
      name: "selectedIndex",
      message: "Escolha o token para alterar canal de voz:",
      choices: availableClients.map((c) => ({
        name: `${c.index} - ${c.user?.username || "(Desconhecido)"}`,
        value: c.index,
      })),
    },
  ]);

  const { method } = await inquirer.prompt([
    {
      type: "list",
      name: "method",
      message: "Como deseja selecionar o canal?",
      choices: [
        { name: "Escolher da lista do CONFIG", value: "list" },
        { name: "Digitar ID manualmente", value: "manual" },
      ],
    },
  ]);

  let channelId;
  if (method === "list") {
    const channels = Object.entries(CONFIG.VOICE_CHANNEL_ID).map(
      ([grp, ch]) => ({
        name: `${grp} - ${ch}`,
        value: ch,
      })
    );
    ({ channelId } = await inquirer.prompt([
      {
        type: "list",
        name: "channelId",
        message: "Escolha o novo canal de voz:",
        choices: channels,
      },
    ]));
  } else {
    ({ channelId } = await inquirer.prompt([
      {
        type: "input",
        name: "channelId",
        message: "Digite o ID do canal de voz:",
        validate: (input) => (input.length > 0 ? true : "Digite um ID válido"),
      },
    ]));
  }

  const selectedClient = availableClients.find(
    (c) => c.index === selectedIndex
  );

  if (selectedClient) {
    selectedClient.joinVoice(channelId); // ✅ agora atualiza currentChannelId
    log(
      `Token ${selectedClient.index} (${selectedClient.user?.username}) mudou para canal ${channelId}.`,
      "success"
    );
  }
}

export {
  changeRichPresence,
  connectTokens,
  disconnectTokens,
  showStatus,
  reloadTokensFromFile,
  disconnectSpecificToken,
  muteUnmuteAll,
  muteUnmuteSpecific,
  toggleCameraAll,
  toggleCameraSpecific,
  changeVoiceChannelSpecific,
  changeVoiceChannelAll,
  reconnectAllTokens,
};
