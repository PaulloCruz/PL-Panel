import { WebSocket } from "ws";
import { CONFIG } from "../config/config.js";
import { getRandomDevice, log, sleep } from "../utils/helpers.js";
import { getClients, getInvalidTokensSet } from "../Models/clientManager.js";

export class DiscordVoiceJoiner {
  constructor(token, index, group) {
    this.token = token;
    this.index = index;
    this.group = group;

    this.selfMute = false;
    this.selfVideo = false;

    this.socket = null;
    this.sessionId = null;
    this.user = null;

    this.heartbeatInterval = null;
    this.reconnectTimer = null;
    this.voiceVerifyIntervalId = null;
    this.connectionCheckIntervalId = null;

    this.lastHeartbeatAck = true;
    this.isReady = false;
    this.isConnected = false;
    this.invalidToken = false;
    this.manuallyDisconnected = false;

    this.sendQueue = [];
    this.isSending = false;

    // Novos campos
    this.connectedAt = null;
    this.lastPing = null;
    this._lastHeartbeatSentAt = null;

    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.sendQueue = [];
    this.isSending = false;

    // Canal dinâmico - começa com o canal padrão do CONFIG
    this.currentChannelId = CONFIG.VOICE_CHANNEL_ID[this.group] || null;

    this.connect();
    this.startPeriodicChecks();
  }

  connect() {
    if (this.manuallyDisconnected || this.invalidToken) return;

    this.socket = new WebSocket(CONFIG.DISCORD_GATEWAY_URL);

    this.socket.on("open", () => {
      log(
        `Token ${this.index} - WebSocket aberto. Enviando IDENTIFY...`,
        "info"
      );

      const device = getRandomDevice();
      this.send({
        op: 2,
        d: {
          token: this.token,
          capabilities: 253,
          properties: {
            os: device.os || "Windows",
            browser: device.browser,
            device: device.device,
            system_locale: "pt-BR",
            browser_user_agent: device.user_agent,
            browser_version: device.version,
            os_version: "10",
            referrer: "",
            referring_domain: "",
            referrer_current: "",
            referring_domain_current: "",
            release_channel: "stable",
            client_build_number: device.build_number,
            client_event_source: null,
          },
          presence: { status: "online", since: 0, activities: [], afk: false },
          compress: false,
          client_state: {
            guild_versions: {},
            highest_last_message_id: "0",
            read_state_version: 0,
            user_guild_settings_version: -1,
            user_settings_version: -1,
            private_channels_version: "0",
            api_code_version: 0,
          },
        },
      });

      while (
        this.sendQueue.length &&
        this.socket.readyState === WebSocket.OPEN
      ) {
        const msg = this.sendQueue.shift();
        try {
          this.socket.send(msg);
        } catch (err) {
          this.sendQueue.unshift(msg);
          break;
        }
      }
    });

    this.socket.on("message", (data) => {
      try {
        const raw = typeof data === "string" ? data : data.toString();
        const packet = JSON.parse(raw);
        this.handleMessage(packet);
      } catch (err) {
        log(
          `Falha ao parsear mensagem do gateway (token ${this.index}): ${err.message}`,
          "warn"
        );
      }
    });

    this.socket.on("close", (code, reason) => {
      log(
        `Token ${this.index} - WebSocket fechado. Código: ${code}, Motivo: ${reason}`,
        "warn"
      );
      this.isReady = false;
      this.isConnected = false;
      this.connectedAt = null;

      if (this.heartbeatInterval) {
        clearInterval(this.heartbeatInterval);
        this.heartbeatInterval = null;
      }

      if ([4004, 4013, 4014].includes(code)) {
        this.invalidToken = true;
        getInvalidTokensSet(this.group).add(this.token);
        this.clearTimers();
        log(
          `Token ${this.index} marcado como inválido (código ${code}).`,
          "error"
        );
      } else if (!this.manuallyDisconnected && !this.invalidToken) {
        this.reconnect();
      }
    });

    this.socket.on("error", (err) => {
      log(`Erro no WebSocket (token ${this.index}): ${err.message}`, "error");
      if (!this.manuallyDisconnected && !this.invalidToken) {
        this.reconnect();
      }
    });
  }

  reconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.manuallyDisconnected || this.invalidToken) return;

    const delay = CONFIG.RECONNECT_DELAY_MS ?? 5000;
    log(`Tentando reconectar token ${this.index} em ${delay}ms...`, "warn");
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  handleMessage(packet) {
    const { op, t, d } = packet;

    if (op === 10) {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      const heartbeatInterval = d.heartbeat_interval;
      this.heartbeatInterval = setInterval(() => {
        if (!this.lastHeartbeatAck) {
          log(
            `Token ${this.index} não respondeu ao heartbeat, reconectando...`,
            "warn"
          );
          this.socket.terminate();
          return;
        }
        this.lastHeartbeatAck = false;
        this._lastHeartbeatSentAt = Date.now();
        this.send({ op: 1, d: null });
      }, heartbeatInterval);
    }

    if (op === 11) {
      this.lastHeartbeatAck = true;
      if (this._lastHeartbeatSentAt) {
        this.lastPing = Date.now() - this._lastHeartbeatSentAt;
      }
    }

    if (t === "READY") {
      this.sessionId = d.session_id;
      this.user = d.user;
      this.isReady = true;

      log(
        `Token ${this.index} - READY recebido: ${this.user.username}`,
        "success"
      );

      const groupClients = getClients(this.group);
      groupClients.set(this.token, this);

      this.joinVoice(this.currentChannelId);
    }

    if (t === "VOICE_STATE_UPDATE" && this.user && d.user_id === this.user.id) {
      if (d.channel_id === this.currentChannelId) {
        if (!this.isConnected) {
          this.isConnected = true;
          this.connectedAt = Date.now();
          log(`Token ${this.index} entrou na call.`, "success");
        }
      } else {
        if (this.isConnected) {
          this.isConnected = false;
          this.connectedAt = null;
          log(`Token ${this.index} saiu da call.`, "warn");
        }
      }
    }

    if (op === 9) {
      log(`Token ${this.index} inválido, removendo...`, "error");
      this.invalidToken = true;
      getInvalidTokensSet(this.group).add(this.token);
      this.clearTimers();
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.close(4004, "Invalid Token");
      }
    }
  }

  send(data) {
    const payload = typeof data === "string" ? data : JSON.stringify(data);
    this.sendQueue.push(payload);
    if (!this.isSending) this._processSendQueue();
  }

  async _processSendQueue() {
    this.isSending = true;
    while (this.sendQueue.length) {
      const payload = this.sendQueue[0];
      if (this.socket?.readyState === WebSocket.OPEN) {
        try {
          this.socket.send(payload);
          this.sendQueue.shift();
        } catch (err) {
          log(
            `Erro ao enviar mensagem (token ${this.index}): ${err.message}`,
            "warn"
          );
          await sleep(500);
        }
      } else {
        await sleep(200);
      }
      await sleep(25);
    }
    this.isSending = false;
  }

  joinVoice(channelId) {
    if (this.manuallyDisconnected || this.invalidToken) return;

    // Se não passar canal, usa o atual, se ainda for null, pega do CONFIG
    this.currentChannelId =
      channelId || this.currentChannelId || CONFIG.VOICE_CHANNEL_ID[this.group];

    this.send({
      op: 4,
      d: {
        guild_id: CONFIG.GUILD_ID[this.group],
        channel_id: this.currentChannelId,
        self_mute: this.selfMute,
        self_deaf: false,
        self_video: this.selfVideo,
      },
    });

    if (this.voiceVerifyIntervalId) clearInterval(this.voiceVerifyIntervalId);
    this.voiceVerifyIntervalId = setInterval(() => {
      if (
        !this.isConnected &&
        !this.invalidToken &&
        !this.manuallyDisconnected
      ) {
        this.send({
          op: 4,
          d: {
            guild_id: CONFIG.GUILD_ID[this.group],
            channel_id: this.currentChannelId,
            self_mute: this.selfMute,
            self_deaf: false,
            self_video: this.selfVideo,
          },
        });
      }
    }, 10000);
  }

  startPeriodicChecks() {
    if (this.manuallyDisconnected || this.invalidToken) return;

    if (this.connectionCheckIntervalId)
      clearInterval(this.connectionCheckIntervalId);

    this.connectionCheckIntervalId = setInterval(() => {
      if (
        !this.isConnected &&
        !this.invalidToken &&
        !this.manuallyDisconnected
      ) {
        this.reconnect();
      }
    }, CONFIG.HEARTBEAT_INTERVAL_MS || 30000);
  }

  clearTimers() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.voiceVerifyIntervalId) clearInterval(this.voiceVerifyIntervalId);
    if (this.connectionCheckIntervalId)
      clearInterval(this.connectionCheckIntervalId);

    this.heartbeatInterval = null;
    this.reconnectTimer = null;
    this.voiceVerifyIntervalId = null;
    this.connectionCheckIntervalId = null;
  }

  resetSession() {
    this.sessionId = null;
  }

  async disconnect() {
    this.manuallyDisconnected = true;

    try {
      this.send({
        op: 4,
        d: {
          guild_id: CONFIG.GUILD_ID[this.group],
          channel_id: null,
          self_mute: false,
          self_deaf: false,
          self_video: false,
        },
      });
    } catch (err) {
      log(
        `Erro ao enviar saída de voz (token ${this.index}): ${err.message}`,
        "error"
      );
    }

    this.clearTimers();

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.close(1000, "Manual disconnect");
    }

    this.isReady = false;
    this.isConnected = false;
    this.user = null;
    this.connectedAt = null;
    this.resetSession();
    this.sendQueue = [];
    this.isSending = false;

    log(`Token ${this.index} desconectado manualmente.`, "info");
  }
}
