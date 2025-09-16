// index.js
import chalk from "chalk";
import inquirer from "inquirer";
import figlet from "figlet";
import gradient from "gradient-string";
import { setCurrentGroup } from "./Models/clientManager.js";
import mainMenu from "./main.js";

async function showWelcome() {
  console.clear();

  // Título em ASCII com gradiente cristal
  console.log(
    gradient.cristal(
      figlet.textSync("PL - Panel", {
        font: "Standard",
        horizontalLayout: "default",
        verticalLayout: "default",
      })
    )
  );

  // Mensagem de boas-vindas
  console.log(
    chalk.cyanBright(
      "\n💠 Gerencie múltiplos bots do Discord de forma interativa."
    )
  );
  console.log(chalk.gray("─────────────────────────────────────────────\n"));
}

async function chooseGroup() {
  const { group } = await inquirer.prompt([
    {
      type: "list",
      name: "group",
      message: chalk.cyan("📂 Selecione o grupo de tokens para iniciar:"),
      choices: ["337", "556"],
    },
  ]);

  setCurrentGroup(group);
  console.log(chalk.green(`\n✅ Grupo selecionado: ${group}\n`));
}

async function start() {
  await showWelcome();
  await chooseGroup();
  await mainMenu();
}

start();
