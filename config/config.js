export const CONFIG = {
  // Gateway
  DISCORD_GATEWAY_URL: "wss://gateway.discord.gg/?v=10&encoding=json",

  // Guildas e canais por grupo
  GUILD_ID: {
    337: "1336123345443360779",
    556: "1336123345443360779",
  },
  VOICE_CHANNEL_ID: {
    337: "1416800700452704266",
    556: "1417204688620880002",
  },

  // Arquivos de tokens por grupo
  TOKENS_FILE: {
    337: "./tokens_337.txt",
    556: "./tokens_556.txt",
  },

  // Limites / intervals
  MAX_VOICE_CHANNEL_CONNECTIONS: 25,
  RECONNECT_DELAY_MS: 5000,
  HEARTBEAT_INTERVAL_MS: 41000,
  AUTH_TIMEOUT_MS: 10000,
  VOICE_RETRY_LIMIT: 5,

  // Rate limits globais
  IDENTIFY_COOLDOWN_MS: 6000, // 6s entre IDENTIFYs (ajustável)
  MESSAGE_QUEUE_DELAY_MS: 25, // delay padrão entre envios na fila

  // Logging
  LOG_TO_FILE: true,
  LOG_FILE_PATH: "./system.log",
  LOG_LEVEL: "info", // debug | info | warn | error
};
