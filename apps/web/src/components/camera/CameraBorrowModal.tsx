import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  CameraOff,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  X,
  Play,
  Square,
  Sparkles,
  Layers,
  ArrowRight,
  Plus,
  Trash2,
  Check,
  ShieldCheck,
} from 'lucide-react';
import {
  detectFrameBase64,
  detectFrameFile,
  checkVisionHealth,
  type VisionDetection,
  type VisionDetectResponse,
} from '../../services/vision.service';
import { YOLO11_85_CLASSES } from '../../services/vision-classes';
import { useModalDismiss } from '../../hooks/useModalDismiss';

export interface BorrowCatalogItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  totalAvailable: number;
  available?: number;
  category?: { name: string };
}

export interface CameraBorrowModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogItems: BorrowCatalogItem[];
  onApplyBorrowItems: (
    items: Array<{ itemId: string; quantity: number }>,
    liveProof?: { dataUrl: string; timestamp: string }
  ) => void;
}

export interface StagedBorrowItem {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  maxAvailable: number;
  matchedFromAi?: string;
  confidence?: number;
}

export const UBTECH_FRIENDLY_NAMES: Record<string, string> = {};
YOLO11_85_CLASSES.forEach((c) => {
  UBTECH_FRIENDLY_NAMES[c.className] = c.friendlyNameVi;
});

// Known code aliases for matching classes to catalog
export const UBTECH_CODE_ALIASES: Record<string, string[]> = {
  'Large_curved_panel -White-': ['PNL-LRG-CRV-WHT', 'PNL-LRG-WHT', 'PNL-CRV-WHT'],
  Main_1: ['MAIN-01', 'MAIN-1', 'MAIN1'],
  Main_2: ['MAIN-02', 'MAIN-2', 'MAIN2'],
  Switch_main_1: ['SW-MAIN-01', 'SW-MAIN-1', 'SW-M1'],
  Switch_main_2: ['SW-MAIN-02', 'SW-MAIN-2', 'SW-M2'],
  Switch_wire_main_1: ['CAB-SW-M1', 'SW-WIRE-1', 'CAB-SW1', 'WIRE-SW-M1'],
  Switch_wire_main_2: ['CAB-SW-M2', 'SW-WIRE-2', 'CAB-SW2', 'WIRE-SW-M2'],
  IR_sensor: ['SEN-IR', 'IR-SENSOR', 'IR01'],
  Ultrasonic_sensor: ['SR04-ULTRASONIC', 'SEN-ULTRA', 'HC-SR04', 'SEN-ULTRASONIC'],
  Temp_hum_sensor: ['DHT22-AM2302', 'SEN-DHT', 'DHT22', 'SEN-TEMP-HUM'],
  Light_sensor: ['SEN-LIGHT', 'LIGHT-01'],
  Sound_sensor: ['SEN-SOUND', 'SOUND-01'],
  Touch_sensor: ['SEN-TOUCH', 'TOUCH-01'],
  LED_lamp: ['LED-5MM-RGB', 'ACT-LED', 'LED-01', 'LED-RGB'],
  Servo: ['SERVO-SG90', 'ACT-SERVO', 'SRV-01', 'SG90'],
  Motor: ['MOT-01', 'ACT-MOTOR', 'MOTOR-01', 'DC-MOTOR'],
  Bluetooth_speaker: ['SPK-BT-01', 'ACT-SPK-BT', 'SPEAKER-BT'],
  'Servo_wire -Blue-': ['CAB-SRV-BLU', 'SRV-WIRE-BLU', 'WIRE-SRV-BLU'],
  Servo_wire_Gray: ['CAB-SRV-GRY', 'SRV-WIRE-GRY', 'WIRE-SRV-GRY'],
  'Servo_wire_-Short-': ['CAB-SRV-SHT', 'SRV-WIRE-SHT', 'WIRE-SRV-SHT'],
  Baseboard: ['KIT-BASE-01', 'BASEBOARD-01'],
  Base_brick: ['BRK-BASE', 'BASE-BRICK'],
  Turning_brick: ['BRK-TURN', 'WHL-TURN-BRICK'],
  Joint_brick: ['BRK-JNT', 'JNT-BRICK-STD'],
  '3x3_Joint_brick': ['BRK-3X3-JNT', 'JNT-3X3-BRICK'],
  Red_plug: ['PLUG-RED', 'PLUG-R'],
  Blue_short_plug: ['PLUG-BLU', 'PLUG-B'],
  Yellow_long_plug: ['PLUG-YEL', 'PLUG-Y'],
  Wheel_hub_Tire: ['WHEEL-TIRE', 'WHEEL-01'],
  Poly_directional_wheel: ['WHEEL-OMNI', 'OMNI-WHEEL'],
  'Poly-directinal_wheel': ['WHEEL-OMNI', 'OMNI-WHEEL'],
};

export const CameraBorrowModal: React.FC<CameraBorrowModalProps> = ({
  isOpen,
  onClose,
  catalogItems,
  onApplyBorrowItems,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isInFlightRef = useRef<boolean>(false);
  const intervalRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraPermissionDenied, setCameraPermissionDenied] = useState<boolean>(false);
  const [permissionErrorMsg, setPermissionErrorMsg] = useState<string>('');
  const [isRecognizing, setIsRecognizing] = useState<boolean>(false);
  const [isServiceOnline, setIsServiceOnline] = useState<boolean | null>(null);

  const [rawDetections, setRawDetections] = useState<VisionDetection[]>([]);
  const [inferenceTime, setInferenceTime] = useState<number | null>(null);
  const [stagedItems, setStagedItems] = useState<Record<string, StagedBorrowItem>>({});
  const [liveCapturedPhoto, setLiveCapturedPhoto] = useState<{
    dataUrl: string;
    timestamp: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'info' | 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<'camera' | 'list'>('camera');

  // Helper to normalize strings for robust fuzzy matching
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

  // Find corresponding catalog item by AI detected class or suggested code
  const findMatchingCatalogItem = useCallback(
    (className: string, suggestedCode?: string | null): BorrowCatalogItem | null => {
      // 1. Direct suggested code match
      if (suggestedCode) {
        const exact = catalogItems.find(
          (c) => c.code.toUpperCase() === suggestedCode.toUpperCase()
        );
        if (exact) return exact;
      }

      // 2. Code aliases lookup
      const aliases = UBTECH_CODE_ALIASES[className] || [];
      for (const alias of aliases) {
        const found = catalogItems.find(
          (c) => c.code.toUpperCase() === alias.toUpperCase()
        );
        if (found) return found;
      }

      // 3. Normalized code or name matching
      const normClass = normalize(className);
      for (const item of catalogItems) {
        const normCode = normalize(item.code);
        const normName = normalize(item.name);
        if (normCode === normClass || normName.includes(normClass) || normClass.includes(normCode)) {
          return item;
        }
      }

      return null;
    },
    [catalogItems]
  );

  // Clean up camera stream and tracks
  const stopCameraStream = useCallback(() => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsRecognizing(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // Initialize camera stream
  const startCameraStream = useCallback(async () => {
    stopCameraStream();
    setCameraPermissionDenied(false);
    setPermissionErrorMsg('');
    setLiveCapturedPhoto(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Trình duyệt không hỗ trợ truy cập Camera (getUserMedia).');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setStatusNotice({
        type: 'info',
        text: 'Camera đã bật. Bấm "Bắt đầu nhận diện" để AI quét linh kiện cần mượn.',
      });
    } catch (err: any) {
      console.warn('Camera access denied:', err);
      setCameraActive(false);
      setCameraPermissionDenied(true);
      setPermissionErrorMsg(err.message || 'Không thể truy cập camera. Vui lòng cấp quyền.');
      setStatusNotice({
        type: 'warning',
        text: 'Không thể mở camera. Vui lòng kiểm tra quyền camera trong trình duyệt.',
      });
    }
  }, [facingMode, stopCameraStream]);

  // Check health on open
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    checkVisionHealth()
      .then((res) => {
        if (isMounted) setIsServiceOnline(res?.status === 'ok');
      })
      .catch(() => {
        if (isMounted) {
          setIsServiceOnline(false);
          setStatusNotice({
            type: 'warning',
            text: 'Dịch vụ AI Vision (cổng 5055) chưa sẵn sàng.',
          });
        }
      });

    startCameraStream();

    return () => {
      isMounted = false;
      stopCameraStream();
    };
  }, [isOpen, startCameraStream, stopCameraStream]);

  // Draw overlay bounding boxes
  const drawOverlay = useCallback(
    (detections: VisionDetection[]) => {
      const canvas = canvasRef.current;
      const targetEl = liveCapturedPhoto ? imageRef.current : videoRef.current;
      if (!canvas || !targetEl) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const canvasRect = canvas.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();

      if (canvasRect.width === 0 || canvasRect.height === 0 || targetRect.width === 0 || targetRect.height === 0) return;

      canvas.width = Math.round(canvasRect.width);
      canvas.height = Math.round(canvasRect.height);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let naturalWidth = 640;
      let naturalHeight = 480;

      if (liveCapturedPhoto && imageRef.current) {
        naturalWidth = imageRef.current.naturalWidth || 640;
        naturalHeight = imageRef.current.naturalHeight || 480;
      } else if (videoRef.current) {
        naturalWidth = videoRef.current.videoWidth || 640;
        naturalHeight = videoRef.current.videoHeight || 480;
      }

      const originX = targetRect.left - canvasRect.left;
      const originY = targetRect.top - canvasRect.top;

      // Calculate aspect ratio & letterbox/pillarbox offsets for object-contain
      const videoAspect = naturalWidth / naturalHeight;
      const targetAspect = targetRect.width / targetRect.height;

      let renderedW = targetRect.width;
      let renderedH = targetRect.height;
      let innerOffsetX = 0;
      let innerOffsetY = 0;

      if (videoAspect > targetAspect) {
        renderedW = targetRect.width;
        renderedH = targetRect.width / videoAspect;
        innerOffsetY = (targetRect.height - renderedH) / 2;
      } else {
        renderedH = targetRect.height;
        renderedW = targetRect.height * videoAspect;
        innerOffsetX = (targetRect.width - renderedW) / 2;
      }

      const finalOffsetX = originX + innerOffsetX;
      const finalOffsetY = originY + innerOffsetY;

      const scaleX = renderedW / naturalWidth;
      const scaleY = renderedH / naturalHeight;
      const isDense = detections.length > 6;
      const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];

      for (const det of detections) {
        const { x1, y1, x2, y2 } = det.boundingBox;
        const rx = Math.round(finalOffsetX + x1 * scaleX);
        const ry = Math.round(finalOffsetY + y1 * scaleY);
        const rw = Math.round((x2 - x1) * scaleX);
        const rh = Math.round((y2 - y1) * scaleY);

        if (rw <= 2 || rh <= 2) continue;

        const matchedItem = findMatchingCatalogItem(det.className, det.suggestedItemCode);
        const strokeColor = matchedItem ? '#10B981' : '#F59E0B';
        const fillColor = matchedItem ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.05)';

        // 1. Soft tint
        ctx.fillStyle = fillColor;
        ctx.fillRect(rx, ry, rw, rh);

        // 2. Clean rounded bounding box
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.5;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(rx, ry, rw, rh, 4);
          ctx.stroke();
        } else {
          ctx.strokeRect(rx, ry, rw, rh);
        }

        // 3. High-tech corner accents
        const cl = Math.max(4, Math.min(8, Math.floor(Math.min(rw, rh) / 3)));
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(rx, ry + cl); ctx.lineTo(rx, ry); ctx.lineTo(rx + cl, ry);
        ctx.moveTo(rx + rw - cl, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + cl);
        ctx.moveTo(rx, ry + rh - cl); ctx.lineTo(rx, ry + rh); ctx.lineTo(rx + cl, ry + rh);
        ctx.moveTo(rx + rw - cl, ry + rh); ctx.lineTo(rx + rw, ry + rh); ctx.lineTo(rx + rw, ry + rh - cl);
        ctx.stroke();

        // 4. Sleek glassmorphism pill badge with collision avoidance
        const friendlyName =
          UBTECH_FRIENDLY_NAMES[det.className] ||
          matchedItem?.name ||
          det.className.replace(/_/g, ' ');
        const maxLen = isDense ? 14 : 20;
        const cleanName = friendlyName.length > maxLen ? friendlyName.slice(0, maxLen - 1) + '…' : friendlyName;
        const confPct = Math.round(det.confidence * 100);
        const labelText = isDense ? cleanName : `${cleanName} ${confPct}%`;

        ctx.font = isDense
          ? '600 9px system-ui, -apple-system, sans-serif'
          : '600 10px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        const textMetrics = ctx.measureText(labelText);
        const pillW = Math.round(textMetrics.width + (isDense ? 14 : 18));
        const pillH = isDense ? 15 : 17;

        let pillX = Math.max(finalOffsetX + 2, Math.min(rx, finalOffsetX + renderedW - pillW - 2));
        let pillY = ry >= pillH + 2 ? ry - (pillH + 2) : Math.min(finalOffsetY + renderedH - pillH - 2, ry + rh + 2);

        // Check collision against already placed badges
        const isOverlap = placedLabels.some(
          (pl) =>
            Math.abs(pl.x - pillX) < (pl.w + pillW) * 0.45 &&
            Math.abs(pl.y - pillY) < (pl.h + pillH) * 0.7
        );

        if (isOverlap) {
          const altY = Math.min(finalOffsetY + renderedH - pillH - 2, ry + rh + 2);
          const altOverlap = placedLabels.some(
            (pl) =>
              Math.abs(pl.x - pillX) < (pl.w + pillW) * 0.45 &&
              Math.abs(pl.y - altY) < (pl.h + pillH) * 0.7
          );
          if (!altOverlap) {
            pillY = altY;
          } else if (isDense) {
            continue; // Suppress messy overlapping badges in dense frames
          }
        }

        placedLabels.push({ x: pillX, y: pillY, w: pillW, h: pillH });

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 3.5);
          ctx.fill();
        } else {
          ctx.fillRect(pillX, pillY, pillW, pillH);
        }

        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.arc(pillX + 5.5, pillY + pillH / 2, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(labelText, pillX + (isDense ? 11 : 13), pillY + (isDense ? 11 : 12));
      }
    },
    [findMatchingCatalogItem, liveCapturedPhoto]
  );

  // Process detections and stage matched items
  const processDetections = useCallback(
    (detections: VisionDetection[]) => {
      setRawDetections(detections);
      drawOverlay(detections);

      // Aggregate counts by matched catalog item
      const countsMap = new Map<
        string,
        { item: BorrowCatalogItem; count: number; className: string; confidence: number }
      >();

      for (const det of detections) {
        const item = findMatchingCatalogItem(det.className, det.suggestedItemCode);
        if (item) {
          const existing = countsMap.get(item.id);
          if (existing) {
            existing.count += 1;
            existing.confidence = Math.max(existing.confidence, det.confidence);
          } else {
            countsMap.set(item.id, {
              item,
              count: 1,
              className: det.className,
              confidence: det.confidence,
            });
          }
        }
      }

      setStagedItems((prev) => {
        const updated = { ...prev };
        for (const [itemId, info] of countsMap.entries()) {
          const rawAvail = typeof info.item.totalAvailable === 'number'
            ? info.item.totalAvailable
            : typeof (info.item as any).available === 'number'
            ? (info.item as any).available
            : 999;
          const maxAvail = Math.max(0, rawAvail);
          const currentQty = updated[itemId]?.quantity || 0;
          const targetQty = Math.max(currentQty, info.count);
          const finalQty = maxAvail > 0 ? Math.min(targetQty, maxAvail) : Math.max(1, targetQty);

          updated[itemId] = {
            itemId: info.item.id,
            itemCode: info.item.code,
            itemName: info.item.name,
            unit: info.item.unit,
            quantity: finalQty,
            maxAvailable: maxAvail,
            matchedFromAi: info.className,
            confidence: info.confidence,
          };
        }
        return updated;
      });
    },
    [drawOverlay, findMatchingCatalogItem]
  );

  // Capture single frame for detection
  const captureAndDetect = useCallback(async () => {
    if (isInFlightRef.current) return;
    if (!videoRef.current || videoRef.current.readyState < 2) return;

    const video = videoRef.current;
    const offscreen = document.createElement('canvas');
    offscreen.width = video.videoWidth || 640;
    offscreen.height = video.videoHeight || 480;

    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);

    const b64 = offscreen.toDataURL('image/jpeg', 0.8);

    isInFlightRef.current = true;
    try {
      const contextItems = catalogItems.map((c) => ({ code: c.code, name: c.name }));
      const res: VisionDetectResponse = await detectFrameBase64(b64, contextItems);
      if (res.success && res.detections) {
        setInferenceTime(res.inferenceTimeMs || null);
        processDetections(res.detections);

        const total = res.detections.length;
        if (total > 0) {
          setStatusNotice({
            type: 'success',
            text: `Nhận diện ${total} đối tượng linh kiện trong ${res.inferenceTimeMs}ms.`,
          });
        } else {
          setStatusNotice({
            type: 'info',
            text: `Đang quét: Chưa thấy linh kiện rõ ràng trong khung hình (${res.inferenceTimeMs}ms).`,
          });
        }
      }
    } catch (err: any) {
      console.warn('Inference error:', err);
    } finally {
      isInFlightRef.current = false;
    }
  }, [processDetections]);

  // Handle continuous recognition toggle
  const toggleRecognition = useCallback(() => {
    if (isRecognizing) {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setIsRecognizing(false);
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      setStatusNotice({ type: 'info', text: 'Đã tạm dừng nhận diện camera.' });
    } else {
      setIsRecognizing(true);
      captureAndDetect();
      intervalRef.current = window.setInterval(captureAndDetect, 1000);
      setStatusNotice({
        type: 'info',
        text: 'Đang liên tục quét và nhận diện linh kiện qua camera...',
      });
    }
  }, [captureAndDetect, isRecognizing]);

  // LIVE CAPTURE PHOTO WITH WATERMARK (Enforces strict real-time capture)
  const captureLivePhoto = useCallback(() => {
    if (!videoRef.current || videoRef.current.readyState < 2) {
      setStatusNotice({
        type: 'warning',
        text: 'Camera chưa sẵn sàng để chụp ảnh. Vui lòng đợi trong giây lát.',
      });
      return;
    }

    const video = videoRef.current;
    const rawW = video.videoWidth || 1280;
    const rawH = video.videoHeight || 720;
    // Scale down high-resolution smartphone frames to max 800px to avoid multi-megabyte payloads
    const maxDim = 800;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const targetW = Math.round(rawW * scale);
    const targetH = Math.round(rawH * scale);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw live video frame scaled
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Draw Anti-Fraud Real-Time Watermark
    const now = new Date();
    const dateStr = now.toLocaleDateString('vi-VN');
    const timeStr = now.toLocaleTimeString('vi-VN');
    const fullStamp = `${dateStr} ${timeStr}`;

    // Bottom Watermark banner
    const bannerH = 36;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(0, canvas.height - bannerH, canvas.width, bannerH);

    ctx.fillStyle = '#10B981'; // Emerald
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('🔒 XÁC THỰC MƯỢN - LIVE CAMERA', 12, canvas.height - 13);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '11px monospace';
    const stampText = `🕒 ${fullStamp} | ACM-LIVE-${Date.now().toString(36).toUpperCase()}`;
    const textW = ctx.measureText(stampText).width;
    ctx.fillText(stampText, canvas.width - textW - 12, canvas.height - 13);

    // Compress to efficient JPEG (~35KB instead of 2MB)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    setLiveCapturedPhoto({ dataUrl, timestamp: fullStamp });

    // Run inference on captured frame
    isInFlightRef.current = true;
    setStatusNotice({
      type: 'info',
      text: `Đang phân tích ảnh chụp bàn giao lúc ${timeStr}...`,
    });

    detectFrameBase64(dataUrl)
      .then((res) => {
        if (res.success && res.detections) {
          setInferenceTime(res.inferenceTimeMs || null);
          processDetections(res.detections);
          setStatusNotice({
            type: 'success',
            text: `✅ Chụp ảnh thành công lúc ${timeStr}! Phát hiện ${res.detections.length} linh kiện trong ảnh bàn giao.`,
          });
          setMobileTab('list');
        }
      })
      .catch((err) => {
        setStatusNotice({
          type: 'warning',
          text: `Đã chụp ảnh lúc ${timeStr}. Bạn có thể dùng ảnh này làm bằng chứng bàn giao.`,
        });
      })
      .finally(() => {
        isInFlightRef.current = false;
      });
  }, [processDetections]);

  // STRICT ANTI-FRAUD FILE HANDLER (Rejects old photos from yesterday)
  const handleStrictFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check if file is older than today or from yesterday
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const fileTime = file.lastModified || 0;

    if (fileTime > 0 && fileTime < todayStart) {
      setStatusNotice({
        type: 'error',
        text: '❌ TỪ CHỐI ẢNH CŨ: Hệ thống không chấp nhận ảnh của ngày hôm qua hoặc cũ hơn. Vui lòng bật camera và chụp ảnh trực tiếp tại thời điểm hiện tại!',
      });
      return;
    }

    stopCameraStream();

    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result as string;
      const fullStamp = `${now.toLocaleDateString('vi-VN')} ${now.toLocaleTimeString('vi-VN')}`;
      setLiveCapturedPhoto({ dataUrl, timestamp: fullStamp });

      isInFlightRef.current = true;
      setStatusNotice({ type: 'info', text: 'Đang phân tích ảnh linh kiện mới chụp...' });

      try {
        const contextItems = catalogItems.map((c) => ({ code: c.code, name: c.name }));
        const res = await detectFrameFile(file, contextItems);
        if (res.success && res.detections) {
          setInferenceTime(res.inferenceTimeMs || null);
          processDetections(res.detections);
          setStatusNotice({
            type: 'success',
            text: `Nhận diện ảnh thành công: Phát hiện ${res.detections.length} linh kiện.`,
          });
        } else {
          setStatusNotice({
            type: 'warning',
            text: 'Không phát hiện linh kiện nào trong ảnh.',
          });
        }
      } catch (err: any) {
        setStatusNotice({
          type: 'error',
          text: `Lỗi nhận diện ảnh: ${err.message || 'Lỗi kết nối AI.'}`,
        });
      } finally {
        isInFlightRef.current = false;
      }
    };
    reader.readAsDataURL(file);
  };

  // Adjust staged quantity
  const handleQuantityChange = (itemId: string, qty: number) => {
    setStagedItems((prev) => {
      const current = prev[itemId];
      if (!current) return prev;
      const validQty = Math.max(1, Math.min(qty, current.maxAvailable));
      return {
        ...prev,
        [itemId]: { ...current, quantity: validQty },
      };
    });
  };

  // Remove staged item
  const handleRemoveStaged = (itemId: string) => {
    setStagedItems((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  // Confirm and apply to borrow form
  const handleConfirmApply = () => {
    const list = Object.values(stagedItems);
    if (list.length === 0) {
      setStatusNotice({
        type: 'warning',
        text: 'Chưa có linh kiện nào được chọn để thêm vào phiếu mượn.',
      });
      return;
    }

    const payload = list.map((item) => ({
      itemId: item.itemId,
      quantity: item.quantity,
    }));

    stopCameraStream();
    onApplyBorrowItems(payload, liveCapturedPhoto || undefined);
    onClose();
  };

  const handleModalClose = () => {
    stopCameraStream();
    onClose();
  };

  const backdropDismiss = useModalDismiss(isOpen, handleModalClose);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      {...backdropDismiss}
      className="fixed inset-0 z-[70] flex items-center justify-center p-0 sm:p-3 md:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in"
    >
      <div className="relative w-full max-w-5xl bg-white sm:rounded-2xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-5 sm:py-3.5 border-b border-slate-200 bg-gradient-to-r from-blue-50 via-indigo-50 to-emerald-50 shrink-0">
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Camera className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center flex-wrap gap-1.5">
                <span>Quét Camera AI nhận diện linh kiện mượn</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <ShieldCheck className="h-3 w-3 mr-1 text-emerald-600" />
                  Live Anti-Fraud
                </span>
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 break-words">
                Nhận diện trực tiếp qua Camera thời gian thực. Nghiêm cấm sử dụng ảnh cũ từ ngày hôm qua.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleModalClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-white rounded-lg transition-colors shrink-0 ml-2"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Status notice */}
        {statusNotice && (
          <div
            className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
              statusNotice.type === 'error'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : statusNotice.type === 'warning'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : statusNotice.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-blue-50 text-blue-800 border-blue-200'
            }`}
          >
            <div className="flex items-center space-x-2">
              {statusNotice.type === 'error' ? (
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              ) : statusNotice.type === 'warning' ? (
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              ) : statusNotice.type === 'success' ? (
                <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
              )}
              <span className="font-medium">{statusNotice.text}</span>
            </div>
            {inferenceTime !== null && (
              <span className="text-[11px] font-mono text-slate-500">AI: {inferenceTime}ms</span>
            )}
          </div>
        )}

        {/* Mobile Tab Navigation Bar (< md) */}
        <div className="md:hidden flex items-center bg-slate-100 p-1.5 border-b border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('camera')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center space-x-1.5 ${
              mobileTab === 'camera'
                ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>{liveCapturedPhoto ? 'Ảnh đã chụp (Live)' : 'Camera Quét'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('list')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center space-x-1.5 ${
              mobileTab === 'list'
                ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Linh kiện đã chọn ({Object.keys(stagedItems).length})</span>
            {Object.keys(stagedItems).length > 0 && (
              <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800">
                {Object.keys(stagedItems).length}
              </span>
            )}
          </button>
        </div>

        {/* Main Body: Grid 2 Columns on desktop, Tab-switched on mobile */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
          {/* Left Column: Camera Feed & Controls (7 cols) */}
          <div
            className={`md:col-span-7 bg-slate-900 flex flex-col justify-start p-2.5 sm:p-3 relative overflow-y-auto shrink-0 md:shrink space-y-2.5 ${
              mobileTab === 'camera' ? 'flex flex-1' : 'hidden md:flex'
            }`}
          >
            <div className="relative w-full aspect-[4/3] sm:aspect-video md:aspect-auto md:flex-1 md:min-h-[280px] bg-black rounded-xl overflow-hidden flex items-center justify-center border border-slate-700 shadow-inner">
              {liveCapturedPhoto ? (
                <div className="relative w-full h-full flex items-center justify-center bg-black">
                  <img
                    ref={imageRef}
                    src={liveCapturedPhoto.dataUrl}
                    alt="Captured Proof"
                    className="max-h-full max-w-full object-contain"
                    onLoad={() => rawDetections.length > 0 && drawOverlay(rawDetections)}
                  />
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0 pointer-events-none w-full h-full"
                  />
                  <div className="absolute top-2 left-2 bg-emerald-600/90 text-white text-[11px] font-bold px-2 py-1 rounded shadow-md flex items-center space-x-1 z-10">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>ĐÃ CHỤP ẢNH HIỆN TẠI: {liveCapturedPhoto.timestamp}</span>
                  </div>
                </div>
              ) : cameraPermissionDenied ? (
                <div className="p-6 text-center text-slate-300 space-y-3">
                  <CameraOff className="h-10 w-10 text-rose-500 mx-auto" />
                  <p className="text-sm font-semibold text-rose-400">Không thể truy cập Camera</p>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto">
                    {permissionErrorMsg || 'Vui lòng cấp quyền truy cập Camera trong trình duyệt để quét linh kiện.'}
                  </p>
                  <button
                    type="button"
                    onClick={startCameraStream}
                    className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1" />
                    <span>Thử lại</span>
                  </button>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-contain"
                  />
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0 pointer-events-none w-full h-full"
                  />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 text-white text-xs">
                      Đang khởi động camera...
                    </div>
                  )}
                  {cameraActive && isRecognizing && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center space-x-1.5 rounded-full bg-emerald-600/90 backdrop-blur-md px-2.5 py-1 text-[10px] font-bold text-white shadow-md">
                          <span className="h-2 w-2 rounded-full bg-white animate-ping" />
                          <span>AI ĐANG QUÉT (YOLO11)</span>
                        </span>
                      </div>
                      <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-blue-400 to-transparent shadow-[0_0_10px_#60a5fa] opacity-80" />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Camera Toolbar Buttons */}
            <div className="flex flex-col w-full rounded-xl bg-slate-800/95 border border-slate-700/80 p-2 sm:p-2.5 text-xs text-slate-300 shadow-md space-y-2 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  {cameraActive && !liveCapturedPhoto && (
                    <button
                      type="button"
                      onClick={toggleRecognition}
                      className={`flex-1 sm:flex-initial inline-flex items-center justify-center space-x-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md active:scale-95 transition ${
                        isRecognizing
                          ? 'bg-rose-600 hover:bg-rose-500 animate-pulse shadow-rose-900/50'
                          : 'bg-blue-600 hover:bg-blue-500 shadow-blue-900/50'
                      }`}
                    >
                      {isRecognizing ? (
                        <>
                          <Square className="h-4 w-4 fill-current shrink-0" />
                          <span>Dừng nhận diện</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current shrink-0" />
                          <span>Bắt đầu nhận diện</span>
                        </>
                      )}
                    </button>
                  )}

                  {/* Primary Button: CHỤP ẢNH HIỆN TẠI */}
                  {cameraActive && !liveCapturedPhoto && (
                    <button
                      type="button"
                      onClick={captureLivePhoto}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-emerald-900/40 hover:bg-emerald-500 active:scale-95 transition"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      <span>Chụp ảnh hiện tại (Live)</span>
                    </button>
                  )}

                  {liveCapturedPhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setLiveCapturedPhoto(null);
                        setMobileTab('camera');
                        startCameraStream();
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-amber-500 active:scale-95 transition"
                    >
                      <RefreshCw className="h-4 w-4 shrink-0" />
                      <span>Chụp lại</span>
                    </button>
                  )}

                  {cameraActive && !liveCapturedPhoto && (
                    <button
                      type="button"
                      onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                      title="Đổi camera trước / sau"
                      className="shrink-0 inline-flex items-center justify-center space-x-1 rounded-xl bg-slate-700/90 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-600 active:scale-95 border border-slate-600 transition"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                      <span>Đổi Camera</span>
                    </button>
                  )}
                </div>

                {/* Hidden file input for test fixtures / automated mocks only (No upload UI visible to user) */}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleStrictFileUpload}
                  className="hidden"
                  style={{ display: 'none' }}
                  tabIndex={-1}
                  aria-hidden="true"
                />
              </div>

              <div className="flex items-center space-x-1.5 text-[11px] text-slate-400 pt-1.5 border-t border-slate-700/60">
                <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Chỉ chấp nhận ảnh chụp thời gian thực tại chỗ. Ảnh cũ từ ngày hôm qua sẽ bị từ chối tự động.</span>
              </div>
            </div>

            {/* Quick jump to list on mobile */}
            {Object.keys(stagedItems).length > 0 && (
              <button
                type="button"
                onClick={() => setMobileTab('list')}
                className="md:hidden w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-blue-900/50 active:scale-95 transition"
              >
                <span className="flex items-center space-x-2">
                  <Check className="h-4 w-4 text-emerald-300 stroke-[3]" />
                  <span>Đã phát hiện {Object.keys(stagedItems).length} loại linh kiện</span>
                </span>
                <span className="flex items-center space-x-1 text-blue-100 font-semibold">
                  <span>Xem danh sách ({Object.keys(stagedItems).length})</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}
          </div>

          {/* Right Column: Detected & Staged Borrow Items (5 cols on desktop, full height when mobileTab === 'list') */}
          <div
            className={`md:col-span-5 bg-white border-t md:border-t-0 md:border-l border-slate-200 p-3 sm:p-4 flex flex-col min-h-0 overflow-hidden ${
              mobileTab === 'list' ? 'flex flex-1' : 'hidden md:flex'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 shrink-0">
              <div className="flex items-center space-x-2">
                <Layers className="h-4 w-4 text-blue-600" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Linh kiện nhận diện ({Object.keys(stagedItems).length})
                </h4>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] text-slate-500 font-medium">
                  {rawDetections.length} đối tượng AI
                </span>
                <button
                  type="button"
                  onClick={() => setMobileTab('camera')}
                  className="md:hidden inline-flex items-center space-x-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded border border-blue-200 transition"
                >
                  <Camera className="h-3 w-3" />
                  <span>Xem ảnh quét</span>
                </button>
              </div>
            </div>

            {/* Staged Items List - FULL HEIGHT SCROLL */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pt-2.5 pr-1 min-h-0">
              {Object.keys(stagedItems).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                  <Sparkles className="h-8 w-8 text-slate-300 mx-auto" />
                  <p>Đặt linh kiện trước Camera và bấm "Bắt đầu nhận diện" hoặc "Chụp ảnh hiện tại".</p>
                  <p className="text-[10px] text-slate-400">
                    Hỗ trợ bo mạch Main 1, Main 2, Công tắc, Cảm biến IR, Cáp servo, Động cơ...
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {Object.values(stagedItems).map((item) => (
                    <div
                      key={item.itemId}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-800">
                        <span className="truncate max-w-[200px]" title={item.itemName}>
                          [{item.itemCode}] {item.itemName}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveStaged(item.itemId)}
                          className="text-slate-400 hover:text-rose-500 p-0.5"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          Tồn khả dụng:{' '}
                          <strong className={item.maxAvailable <= 0 ? 'text-rose-600' : 'text-slate-800'}>
                            {item.maxAvailable}
                          </strong>{' '}
                          {item.unit}
                          {item.maxAvailable <= 0 && (
                            <span className="ml-1 text-[10px] text-rose-600 font-bold">(Hết hàng)</span>
                          )}
                        </span>
                        {item.matchedFromAi && (
                          <span className="text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded font-mono">
                            AI: {item.matchedFromAi} ({Math.round((item.confidence || 0) * 100)}%)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                        <label className="text-[11px] text-slate-600 font-medium">Số lượng mượn:</label>
                        <div className="flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(item.itemId, Math.max(1, item.quantity - 1))}
                            disabled={item.quantity <= 1}
                            className="h-8 w-8 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center font-bold text-sm cursor-pointer select-none active:scale-95 transition"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={item.maxAvailable}
                            value={item.quantity}
                            onChange={(e) =>
                              handleQuantityChange(item.itemId, parseInt(e.target.value, 10) || 1)
                            }
                            className="w-16 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-xs text-center font-bold focus:border-blue-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(item.itemId, Math.min(item.maxAvailable, item.quantity + 1))}
                            disabled={item.quantity >= item.maxAvailable}
                            className="h-8 w-8 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center font-bold text-sm cursor-pointer select-none active:scale-95 transition"
                          >
                            +
                          </button>
                          <span className="text-slate-500 text-[11px] pl-1">{item.unit}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Unified Bottom Action Bar - 100% Solid & Flush */}
        <div
          className="shrink-0 bg-white border-t border-slate-200 px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] z-30"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="hidden sm:flex items-center space-x-2 text-xs text-slate-600">
              <span className="inline-flex items-center space-x-1.5 font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[2.5]" />
                <span>{Object.keys(stagedItems).length} linh kiện đã chọn</span>
              </span>
              <span className="text-[11px] text-slate-400">
                ({rawDetections.length} đối tượng AI phát hiện)
              </span>
            </div>

            <div className="flex items-center space-x-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleModalClose}
                className="w-1/3 sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold active:scale-95 transition cursor-pointer text-center"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmApply}
                disabled={Object.keys(stagedItems).length === 0}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-blue-500/25 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 active:scale-95 transition cursor-pointer"
              >
                <Check className="h-4 w-4 shrink-0 stroke-[2.5]" />
                <span className="truncate">Áp dụng vào phiếu mượn ({Object.keys(stagedItems).length})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

