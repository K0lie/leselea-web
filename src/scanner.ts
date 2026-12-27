import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Serve the decoder from our own site instead of the library's default CDN.
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith(".wasm") ? wasmUrl : prefix + path,
  },
});

const SCAN_PAUSE_MS = 120;
const MAX_FRAME_SIDE = 1280;

/** Reads EAN-13 barcodes from the rear camera until stopped. */
export class Scanner {
  private stream: MediaStream | null = null;
  private run = 0;
  private readonly canvas = document.createElement("canvas");

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onCode: (ean: string) => void,
    private readonly onError: (error: unknown) => void,
  ) {}

  async start(): Promise<void> {
    this.stop();
    const run = this.run;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    // Stopped while the permission prompt was open.
    if (run !== this.run) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    void this.loop(run);
  }

  stop(): void {
    this.run++;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private async loop(run: number): Promise<void> {
    try {
      while (run === this.run) {
        const frame = this.grabFrame();
        if (frame) {
          const [hit] = await readBarcodes(frame, {
            formats: ["EAN13"],
            // Also finds codes when iOS delivers the picture rotated.
            tryRotate: true,
            tryHarder: true,
            maxNumberOfSymbols: 1,
          });
          if (run === this.run && hit?.isValid) this.onCode(hit.text);
        }
        await new Promise((resolve) => setTimeout(resolve, SCAN_PAUSE_MS));
      }
    } catch (error) {
      if (run !== this.run) return;
      this.stop();
      this.onError(error);
    }
  }

  private grabFrame(): ImageData | null {
    const { videoWidth, videoHeight } = this.video;
    if (!videoWidth || !videoHeight) return null;
    const scale = Math.min(1, MAX_FRAME_SIDE / Math.max(videoWidth, videoHeight));
    this.canvas.width = Math.round(videoWidth * scale);
    this.canvas.height = Math.round(videoHeight * scale);
    const context = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is not available");
    context.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
    return context.getImageData(0, 0, this.canvas.width, this.canvas.height);
  }
}
