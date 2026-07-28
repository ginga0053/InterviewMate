import type { RealtimeServerEvent } from "./events";

const OPENAI_CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const DEFAULT_TOKEN_ENDPOINT = "/api/realtime/token";

export interface RealtimeSessionHandlers {
  /** データチャネルが開き、イベント送受信が可能になった。 */
  onOpen?: () => void;
  /** Realtime APIからのサーバーイベント。 */
  onServerEvent?: (event: RealtimeServerEvent) => void;
  /** 接続やAPIのエラー。表示用の日本語メッセージが渡る。 */
  onError?: (message: string) => void;
  /** AIの音声トラック。<audio> の srcObject に設定する。 */
  onRemoteStream?: (stream: MediaStream) => void;
  /** 接続が閉じた（明示的な close を除く）。 */
  onClose?: () => void;
}

export interface RealtimeSessionOptions extends RealtimeSessionHandlers {
  tokenEndpoint?: string;
}

interface TokenResponse {
  value: string;
  expiresAt?: number;
  model?: string;
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      if (typeof parsed.error === "string") return parsed.error;
    } catch {
      // JSONでなければそのまま本文を使う
    }
    return text.slice(0, 300);
  } catch {
    return `HTTP ${response.status}`;
  }
}

/**
 * ブラウザから OpenAI Realtime API へ WebRTC で接続するセッション。
 * React などのUIフレームワークに依存しない。
 */
export class RealtimeSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private closed = false;
  private readonly options: RealtimeSessionOptions;

  constructor(options: RealtimeSessionOptions) {
    this.options = options;
  }

  get isOpen(): boolean {
    return this.dc?.readyState === "open";
  }

  /** マイクの音声トラックを渡して接続する。データチャネルが開くと onOpen が呼ばれる。 */
  async connect(micStream: MediaStream): Promise<void> {
    if (this.pc) throw new Error("すでに接続処理が開始されています。");
    this.closed = false;

    const token = await this.fetchToken();
    if (this.closed) return;

    const pc = new RTCPeerConnection();
    this.pc = pc;

    pc.addEventListener("track", (event) => {
      const [stream] = event.streams;
      if (stream) this.options.onRemoteStream?.(stream);
    });

    pc.addEventListener("connectionstatechange", () => {
      if (this.closed) return;
      if (pc.connectionState === "failed") {
        this.options.onError?.("接続が切断されました。ネットワーク状態を確認してください。");
      } else if (pc.connectionState === "disconnected") {
        this.options.onClose?.();
      }
    });

    for (const track of micStream.getAudioTracks()) {
      pc.addTrack(track, micStream);
    }

    const dc = pc.createDataChannel("oai-events");
    this.dc = dc;
    dc.addEventListener("open", () => {
      if (!this.closed) this.options.onOpen?.();
    });
    dc.addEventListener("message", (event) => {
      if (this.closed) return;
      const parsed = this.parseEvent(event.data);
      if (parsed) this.options.onServerEvent?.(parsed);
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const sdpResponse = await fetch(OPENAI_CALLS_URL, {
      method: "POST",
      body: offer.sdp,
      headers: {
        Authorization: `Bearer ${token.value}`,
        "Content-Type": "application/sdp",
      },
    });

    if (!sdpResponse.ok) {
      const detail = await readErrorDetail(sdpResponse);
      throw new Error(`OpenAIへの接続に失敗しました: ${detail}`);
    }

    const answerSdp = await sdpResponse.text();
    if (this.closed) return;
    await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
  }

  /** 指定した指示でAIに発話させる（音声のみ）。 */
  speak(instructions: string): void {
    this.send({
      type: "response.create",
      response: {
        instructions,
        output_modalities: ["audio"],
      },
    });
  }

  /** 進行中のAI発話を中断する。 */
  cancelResponse(): void {
    this.send({ type: "response.cancel" });
  }

  /**
   * マイクの送信を止める / 再開する。
   * 接続は維持したまま、応募者の音声だけを送らない状態にできる。
   */
  setMicrophoneEnabled(enabled: boolean): void {
    this.pc?.getSenders().forEach((sender) => {
      if (sender.track?.kind === "audio") sender.track.enabled = enabled;
    });
  }

  send(event: Record<string, unknown>): void {
    if (this.dc?.readyState !== "open") return;
    this.dc.send(JSON.stringify(event));
  }

  close(): void {
    this.closed = true;
    try {
      this.dc?.close();
    } catch {
      // 切断済みでも問題ない
    }
    try {
      this.pc?.getSenders().forEach((sender) => sender.track?.stop());
      this.pc?.close();
    } catch {
      // 切断済みでも問題ない
    }
    this.dc = null;
    this.pc = null;
  }

  private parseEvent(data: unknown): RealtimeServerEvent | null {
    if (typeof data !== "string") return null;
    try {
      const parsed: unknown = JSON.parse(data);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        typeof (parsed as { type?: unknown }).type === "string"
      ) {
        return parsed as RealtimeServerEvent;
      }
    } catch {
      // 解釈できないメッセージは無視する
    }
    return null;
  }

  private async fetchToken(): Promise<TokenResponse> {
    const endpoint = this.options.tokenEndpoint ?? DEFAULT_TOKEN_ENDPOINT;
    let response: Response;
    try {
      response = await fetch(endpoint, { method: "POST" });
    } catch {
      throw new Error("接続用トークンの取得に失敗しました: サーバーに接続できません。");
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw new Error(`接続用トークンの取得に失敗しました: ${detail}`);
    }
    const token = (await response.json()) as TokenResponse;
    if (!token?.value) {
      throw new Error("接続用トークンの取得に失敗しました: トークンが空です。");
    }
    return token;
  }
}
