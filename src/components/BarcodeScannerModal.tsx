import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { Camera, CameraOff, Keyboard, Search, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export function BarcodeScannerModal({
  open,
  title = 'สแกนบาร์โค้ด / QR Code',
  onDetected,
  onClose,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);

  const [cameraState, setCameraState] = useState<'requesting' | 'active' | 'denied' | 'unavailable'>('requesting');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraState('requesting');
    setErrorMessage('');

    const startScanner = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraState('unavailable');
          setErrorMessage('เบราว์เซอร์หรืออุปกรณ์นี้ไม่รองรับการเปิดกล้อง กรุณากรอกรหัสสินค้าด้วยตนเอง');
          return;
        }

        // Request camera permission explicitly first
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        stream.getTracks().forEach((t) => t.stop());

        if (cancelled || !videoRef.current) return;

        const reader = new BrowserMultiFormatReader();
        setCameraState('active');

        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (result && !cancelled) {
              const code = result.getText().trim();
              if (code) {
                controls.stop();
                onDetected(code);
                onClose();
              }
            }
          }
        );
        controlsRef.current = controls;
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied') || msg.includes('NotAllowedError')) {
          setCameraState('denied');
          setErrorMessage('ไม่ได้รับอนุญาตให้ใช้งานกล้อง กรุณาอนุญาตสิทธิ์กล้องในเบราว์เซอร์หรือกรอกรหัสด้วยตนเอง');
        } else {
          setCameraState('unavailable');
          setErrorMessage('ไม่พบกล้องหรือกล้องถูกใช้งานอยู่ กรุณากรอกรหัสบาร์โค้ด / QR Code ด้านล่าง');
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
      }
    };
  }, [open, onDetected, onClose]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetected(trimmed);
    setManualCode('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-blue-900" />
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded"
            aria-label="ปิดหน้าต่างสแกน"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative bg-slate-900 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
              muted
              playsInline
            />

            {cameraState === 'active' && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-56 h-36 border-2 border-emerald-400 rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
              </div>
            )}

            {cameraState === 'requesting' && (
              <div className="text-center text-slate-200 p-6">
                <Camera className="w-8 h-8 mx-auto mb-2 opacity-80" />
                <p className="text-sm font-medium">กำลังขอสิทธิ์และเปิดกล้อง...</p>
              </div>
            )}

            {(cameraState === 'denied' || cameraState === 'unavailable') && (
              <div className="text-center text-slate-200 p-6 max-w-sm">
                <CameraOff className="w-9 h-9 mx-auto mb-2.5 text-amber-400" />
                <p className="text-sm font-semibold mb-1">ไม่สามารถใช้งานกล้องได้</p>
                <p className="text-xs text-slate-300 leading-relaxed">{errorMessage}</p>
              </div>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Keyboard className="w-3.5 h-3.5 text-slate-500" />
              กรอกรหัสสินค้า / บาร์โค้ด / QR Code ด้วยตนเอง
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="เช่น RAW-001 หรือ 8851234567890"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 transition-colors whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                ค้นหา
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
