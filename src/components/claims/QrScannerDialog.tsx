import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { extractHandoverCode } from '../../types/handover';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import styles from './QrScanner.module.css';

type QrScannerDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Called once with the handover code found in the QR image. */
  onCode: (code: string) => void;
};

type ScanState = { kind: 'starting' } | { kind: 'scanning' } | { kind: 'error'; message: string };

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow the camera for this site in your browser settings, or type the code instead.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Type the code instead.';
  if (name === 'NotReadableError') return 'The camera is being used by another app. Close it and try again.';
  return 'The camera could not be started. Type the code instead.';
}

/** Reads a student's handover QR code with the device camera. Nothing is recorded or uploaded. */
export function QrScannerDialog({ open, onClose, onCode }: QrScannerDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Scan a QR code"
      description="Hold the student's handover QR code in front of the camera."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <ScanView active={open} onCode={onCode} />
    </Dialog>
  );
}

function ScanView({ active, onCode }: { active: boolean; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<ScanState>({ kind: 'starting' });
  const [wrongCode, setWrongCode] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onCodeRef = useRef(onCode);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!active) return undefined;

    let stopped = false;
    let stream: MediaStream | null = null;
    let frame = 0;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    function stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        setState({ kind: 'error', message: 'This browser cannot use the camera here. Type the code instead.' });
        return;
      }
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = media;
        await video.play();
        setState({ kind: 'scanning' });

        const { default: jsQR } = await import('jsqr');
        let lastCheck = 0;

        const tick = (time: number) => {
          if (stopped) return;
          frame = requestAnimationFrame(tick);
          // About eight looks per second is plenty and keeps phones cool.
          if (time - lastCheck < 120 || video.readyState < 2 || !context) return;
          lastCheck = time;

          const scale = Math.min(1, 640 / video.videoWidth);
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          if (!found?.data) return;

          const code = extractHandoverCode(found.data);
          if (code) {
            stop();
            onCodeRef.current(code);
          } else {
            setWrongCode(true);
          }
        };
        frame = requestAnimationFrame(tick);
      } catch (error) {
        if (!stopped) setState({ kind: 'error', message: cameraProblem(error) });
      }
    }

    void start();
    return stop;
  }, [active, attempt]);

  return (
    <div className={styles.wrap}>
      {state.kind === 'error' ? (
        <>
          <FormNotice tone="error">{state.message}</FormNotice>
          <Button
            variant="secondary"
            leadingIcon={Camera}
            onClick={() => {
              setState({ kind: 'starting' });
              setAttempt((n) => n + 1);
            }}
          >
            Try the camera again
          </Button>
        </>
      ) : (
        <>
          <div className={styles.frame}>
            <video ref={videoRef} className={styles.video} muted playsInline aria-label="Camera preview" />
            <span className={styles.guide} aria-hidden="true" />
          </div>
          <p className={styles.status} role="status">
            {state.kind === 'starting' ? 'Starting the camera...' : 'Looking for a QR code...'}
          </p>
          {wrongCode ? <FormNotice tone="warning">That QR code is not a CUAgain handover code. Ask the student to open their handover code.</FormNotice> : null}
        </>
      )}
    </div>
  );
}
