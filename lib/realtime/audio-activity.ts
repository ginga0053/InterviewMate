export interface AudioActivityOptions {
  /** 音が出ている / 止まった が切り替わったときに呼ばれる。 */
  onChange: (active: boolean) => void;
  /** 発話とみなす音量のしきい値（RMS, 0〜1）。 */
  threshold?: number;
  /** 無音がこの時間続いたら「止まった」とみなす。単語の切れ目でちらつかせないための猶予。 */
  hangoverMs?: number;
}

const DEFAULT_THRESHOLD = 0.012;
const DEFAULT_HANGOVER_MS = 320;

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * 音声ストリームの音量を監視し、実際に音が出ているかを通知する。
 *
 * Realtime API の `response.done` は「生成完了」であって「再生完了」ではないため、
 * AIが話しているかの表示にはこちらを使う。
 *
 * @returns 監視を止める関数。初期化に失敗した場合は何もしない関数を返す。
 */
export function monitorAudioActivity(
  stream: MediaStream,
  options: AudioActivityOptions,
): () => void {
  const {
    onChange,
    threshold = DEFAULT_THRESHOLD,
    hangoverMs = DEFAULT_HANGOVER_MS,
  } = options;

  const AudioContextCtor = getAudioContextConstructor();
  if (!AudioContextCtor) return () => {};

  let context: AudioContext;
  try {
    context = new AudioContextCtor();
  } catch {
    // 監視できなくても面接自体は続けられる
    return () => {};
  }

  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.2;

  // Chrome ではリモートストリームを出力へつながないと解析結果が無音になることがある。
  // 音量0のゲイン経由でつなぎ、二重再生を避けつつ解析を有効にする。
  const silentGain = context.createGain();
  silentGain.gain.value = 0;

  source.connect(analyser);
  analyser.connect(silentGain);
  silentGain.connect(context.destination);

  void context.resume().catch(() => {
    /* 自動再生制限で失敗しても、UI操作後に再開されることがある */
  });

  const samples = new Uint8Array(analyser.fftSize);
  let active = false;
  let lastLoudAt = 0;
  let frame = 0;
  let stopped = false;

  const tick = () => {
    if (stopped) return;
    analyser.getByteTimeDomainData(samples);

    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const value = (samples[i] - 128) / 128;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / samples.length);

    const now = performance.now();
    if (rms > threshold) lastLoudAt = now;

    const next = lastLoudAt !== 0 && now - lastLoudAt < hangoverMs;
    if (next !== active) {
      active = next;
      onChange(active);
    }

    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);

  return () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    if (active) onChange(false);
    try {
      source.disconnect();
      analyser.disconnect();
      silentGain.disconnect();
    } catch {
      // 切断済みでも問題ない
    }
    void context.close().catch(() => {});
  };
}
