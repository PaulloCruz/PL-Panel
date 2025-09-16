// main.js
import inquirer from "inquirer";
import chalk from "chalk";
import figlet from "figlet";
import gradient from "gradient-string";

import {
  changeRichPresence,
  connectTokens,
  disconnectTokens,
  disconnectSpecificToken,
  showStatus,
  reloadTokensFromFile,
  muteUnmuteAll,
  muteUnmuteSpecific,
  toggleCameraAll,
  toggleCameraSpecific,
  changeVoiceChannelAll,
  changeVoiceChannelSpecific,
  reconnectAllTokens,
} from "./controllers/painelController.js";

import { setCurrentGroup, getCurrentGroup } from "./Models/clientManager.js";

// Cabeçalho padrão para todos os menus
function showMenuHeader(title) {
  console.clear();
  console.log(
    gradient.cristal(
      figlet.textSync(title, {
        font: "Standard",
        horizontalLayout: "default",
        verticalLayout: "default",
      })
    )
  );
  console.log(chalk.gray(`📂 Grupo atual: ${getCurrentGroup()}`));
  console.log(chalk.gray("─────────────────────────────────────────────\n"));
}

// Ações de toggle
async function handleToggle(action) {
  switch (action) {
    case "Mutar todos os tokens":
      await muteUnmuteAll(true);
      break;
    case "Desmutar todos os tokens":
      await muteUnmuteAll(false);
      break;
    case "Mutar token específico":
      await muteUnmuteSpecific(true);
      break;
    case "Desmutar token específico":
      await muteUnmuteSpecific(false);
      break;
    case "Ligar câmera todos os tokens":
      await toggleCameraAll(true);
      break;
    case "Desligar câmera todos os tokens":
      await toggleCameraAll(false);
      break;
    case "Ligar câmera token específico":
      await toggleCameraSpecific(true);
      break;
    case "Desligar câmera token específico":
      await toggleCameraSpecific(false);
      break;
    default:
      console.log(chalk.red("Ação desconhecida."));
  }
}

// Seleção de grupo
async function selectGroupMenu() {
  showMenuHeader("Selecionar Grupo");

  const { group } = await inquirer.prompt({
    type: "list",
    name: "group",
    message: chalk.cyan("📂 Escolha o grupo de tokens:"),
    choices: ["337", "556"],
  });

  setCurrentGroup(group);
  console.log(chalk.green(`✅ Grupo alterado para: ${group}`));
}

// Submenu de desconexão
async function disconnectMenu() {
  showMenuHeader("Desconectar Tokens");

  const { action } = await inquirer.prompt({
    type: "list",
    name: "action",
    message: chalk.cyan(`🔌 Escolha uma opção:`),
    choices: [
      "🔌 Desconectar TODOS os tokens",
      "🔍 Desconectar token ESPECÍFICO",
      "🔙 Voltar",
    ],
  });

  if (action === "🔌 Desconectar TODOS os tokens") {
    await disconnectTokens();
    console.log(
      chalk.green("Todos os tokens foram desconectados com sucesso.")
    );
  } else if (action === "🔍 Desconectar token ESPECÍFICO") {
    await disconnectSpecificToken();
    console.log(chalk.green("Token específico desconectado com sucesso."));
  }
}

async function changeVoiceChannel() {
  const { scope } = await inquirer.prompt([
    {
      type: "list",
      name: "scope",
      message: "Deseja alterar o canal de voz para:",
      choices: [
        { name: "Todos os tokens conectados", value: "all" },
        { name: "Um token específico", value: "specific" },
      ],
    },
  ]);

  if (scope === "all") {
    await changeVoiceChannelAll();
  } else {
    await changeVoiceChannelSpecific();
  }
}

// Gerenciamento de tokens
async function tokenManagementMenu() {
  showMenuHeader("Gerenciar Tokens");

  const { action } = await inquirer.prompt({
    type: "list",
    name: "action",
    message: chalk.cyan("🛠️ Escolha uma ação:"),
    choices: [
      "🔌 Conectar tokens ao canal de voz",
      "❌ Desconectar tokens",
      "♻️ Reconectar todos os tokens",
      "🔄 Atualizar lista de tokens do arquivo",
      "📊 Mostrar status das conexões",
      "📥 Alterar canal de voz",
      "🎭 Alterar Rich Presence",
      "🔙 Voltar",
    ],
  });

  try {
    switch (action) {
      case "🔌 Conectar tokens ao canal de voz":
        await connectTokens();
        break;
      case "❌ Desconectar tokens":
        await disconnectMenu();
        break;
      case "♻️ Reconectar todos os tokens":
        await reconnectAllTokens();
        break;
      case "🔄 Atualizar lista de tokens do arquivo":
        await reloadTokensFromFile();
        console.log(chalk.green("Lista de tokens atualizada com sucesso."));
        break;
      case "📊 Mostrar status das conexões":
        await showStatus();
        break;
      case "📥 Alterar canal de voz":
        await changeVoiceChannel();
        break;
      case "🎭 Alterar Rich Presence":
        await changeRichPresence();
        break;
      case "🔙 Voltar":
        return;
    }
  } catch (err) {
    console.log(chalk.red(`Erro: ${err.message}`));
    if (process.env.DEBUG) console.error(err.stack);
  }
}

// Controle de áudio
async function audioControlMenu() {
  showMenuHeader("Controle de Áudio");

  const { action } = await inquirer.prompt({
    type: "list",
    name: "action",
    message: chalk.cyan("🎙️ Escolha uma ação:"),
    choices: [
      "🔇 Mutar todos os tokens",
      "🔊 Desmutar todos os tokens",
      "🎤 Mutar token específico",
      "🎙️ Desmutar token específico",
      "🔙 Voltar",
    ],
  });

  if (action === "🔙 Voltar") return;
  await handleToggle(action.replace(/^[^ ]+ /, ""));
}

// Controle de câmera
async function cameraControlMenu() {
  showMenuHeader("Controle de Câmera");

  const { action } = await inquirer.prompt({
    type: "list",
    name: "action",
    message: chalk.cyan("📷 Escolha uma ação:"),
    choices: [
      "📷 Ligar câmera todos os tokens",
      "📴 Desligar câmera todos os tokens",
      "🎥 Ligar câmera token específico",
      "📹 Desligar câmera token específico",
      "🔙 Voltar",
    ],
  });

  if (action === "🔙 Voltar") return;
  await handleToggle(action.replace(/^[^ ]+ /, ""));
}

// Menu principal
async function mainMenu() {
  while (true) {
    showMenuHeader("PL - Panel");

    try {
      const { mainAction } = await inquirer.prompt({
        type: "list",
        name: "mainAction",
        message: chalk.cyan("📌 Menu Principal:"),
        choices: [
          "👥 Selecionar grupo de tokens",
          "🛠️ Gerenciamento de tokens",
          "🎙️ Controle de áudio",
          "📷 Controle de câmera",
          "❌ Sair",
        ],
      });

      switch (mainAction) {
        case "👥 Selecionar grupo de tokens":
          await selectGroupMenu();
          break;
        case "🛠️ Gerenciamento de tokens":
          await tokenManagementMenu();
          break;
        case "🎙️ Controle de áudio":
          await audioControlMenu();
          break;
        case "📷 Controle de câmera":
          await cameraControlMenu();
          break;
        case "❌ Sair":
          console.log(chalk.blue("Encerrando painel..."));
          return;
      }
    } catch (err) {
      console.log(chalk.red(`Erro inesperado: ${err.message}`));
      if (process.env.DEBUG) console.error(err.stack);
    }
  }
}

export default mainMenu;
